-- FIXER WEB — Etap 1: bezpieczna, pełna kopia zapasowa.
-- Migracja do ręcznego uruchomienia w Supabase (najpierw baza testowa fixer-test).
-- Nie usuwa ani nie zmienia żadnych danych biznesowych.
--
-- Co robi:
-- 1. export_fixer_backup(): pełna kopia WSZYSTKICH tabel Fixera (także notatki, czat,
--    użytkownicy, uprawnienia, ustawienia i wzory umów z app_settings). Tylko admin.
-- 2. restore_fixer_backup(p_tables): bezpieczne przywracanie. NIE kasuje bazy.
--    Najpierw zapisuje automatyczną kopię obecnego stanu (fixer_backup_snapshots),
--    potem dopisuje brakujące wiersze i przywraca wiersze z kopii (po id).
--    Wiersze dodane po zrobieniu kopii zostają. Wszystko albo nic (jedna transakcja).
--    Tylko admin.
-- 3. list/get_fixer_backup_snapshot: lista i pobranie automatycznych kopii. Tylko admin.

create table if not exists public.fixer_backup_snapshots (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid,
  reason text not null default '',
  data jsonb not null
);

alter table public.fixer_backup_snapshots enable row level security;
-- Brak polityk: tabela dostępna wyłącznie przez funkcje poniżej.
revoke all on table public.fixer_backup_snapshots from anon, authenticated;

create or replace function public.fixer_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active = true and p.role = 'admin'
  );
$$;

-- Kolejność: najpierw tabele "rodziców", potem zależne (ważne przy przywracaniu).
create or replace function public.fixer_backup_tables()
returns text[]
language sql
immutable
as $$
  select array[
    'profiles', 'user_permissions', 'user_table_preferences', 'app_settings',
    'clients', 'client_types', 'equipment', 'equipment_dictionaries',
    'service_dictionaries', 'organizer_categories',
    'projects', 'project_task_sections',
    'rentals', 'rental_items',
    'service_orders', 'service_order_progress', 'service_order_attachments',
    'organizer_tasks', 'organizer_task_comments', 'calendar_events',
    'project_tasks', 'project_task_comments',
    'notes',
    'chat_conversations', 'chat_conversation_members', 'chat_messages', 'chat_read_state'
  ]::text[];
$$;

create or replace function public._fixer_collect_backup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t text;
  rows jsonb;
  result jsonb := '{}'::jsonb;
begin
  foreach t in array public.fixer_backup_tables() loop
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x', t) into rows;
    result := result || jsonb_build_object(t, rows);
  end loop;
  return result;
end;
$$;

revoke all on function public._fixer_collect_backup() from public, anon, authenticated;

create or replace function public.export_fixer_backup()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.fixer_is_admin() then
    raise exception 'Kopię zapasową może zrobić tylko administrator.' using errcode = '42501';
  end if;
  return public._fixer_collect_backup();
end;
$$;

create or replace function public.list_fixer_backup_snapshots()
returns table (id uuid, created_at timestamptz, created_by_name text, reason text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.fixer_is_admin() then
    raise exception 'Tylko administrator ma dostęp do kopii automatycznych.' using errcode = '42501';
  end if;
  return query
    select s.id, s.created_at, coalesce(nullif(p.full_name, ''), p.email, ''), s.reason
    from public.fixer_backup_snapshots s
    left join public.profiles p on p.id = s.created_by
    order by s.created_at desc;
end;
$$;

create or replace function public.get_fixer_backup_snapshot(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  snapshot jsonb;
begin
  if not public.fixer_is_admin() then
    raise exception 'Tylko administrator ma dostęp do kopii automatycznych.' using errcode = '42501';
  end if;
  select jsonb_build_object('created_at', s.created_at, 'tables', s.data)
    into snapshot
    from public.fixer_backup_snapshots s where s.id = p_id;
  if snapshot is null then
    raise exception 'Nie znaleziono kopii automatycznej.' using errcode = 'P0002';
  end if;
  return snapshot;
end;
$$;

-- Stara wersja kasowała całą bazę przed wgraniem kopii i mógł ją uruchomić każdy zalogowany.
drop function if exists public.restore_fixer_backup(jsonb);

create or replace function public.restore_fixer_backup(p_tables jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Słowniki, uprawnienia i preferencje: istniejące wiersze zostają bez zmian
  -- (unikamy konfliktów z unikalnymi nazwami), brakujące są dopisywane.
  keep_existing text[] := array[
    'profiles', 'user_permissions', 'user_table_preferences', 'chat_read_state',
    'client_types', 'equipment_dictionaries', 'service_dictionaries', 'organizer_categories'
  ];
  t text;
  rows jsonb;
  cols text[];
  pk_cols text[];
  update_cols text[];
  col_list text;
  conflict_sql text;
  affected bigint;
  skipped bigint;
  summary jsonb := '{}'::jsonb;
  snapshot_id uuid;
begin
  if not public.fixer_is_admin() then
    raise exception 'Przywracać kopię może tylko administrator.' using errcode = '42501';
  end if;

  if p_tables is null or jsonb_typeof(p_tables) <> 'object' then
    raise exception 'Plik kopii ma nieprawidłowy format.' using errcode = '22023';
  end if;

  -- 1. Automatyczna kopia obecnego stanu (zostaje 10 ostatnich).
  insert into public.fixer_backup_snapshots (created_by, reason, data)
  values (auth.uid(), 'Przed przywróceniem kopii', public._fixer_collect_backup())
  returning id into snapshot_id;

  delete from public.fixer_backup_snapshots
  where id in (
    select s.id from public.fixer_backup_snapshots s
    order by s.created_at desc offset 10
  );

  -- Wyzwalacz czatu wpisuje jako nadawcę osobę zalogowaną; przy przywracaniu
  -- musi zostać prawdziwy nadawca z kopii.
  if to_regclass('public.chat_messages') is not null then
    if exists (select 1 from pg_trigger where tgname = 'chat_messages_force_sender' and tgrelid = 'public.chat_messages'::regclass) then
      alter table public.chat_messages disable trigger chat_messages_force_sender;
    end if;
  end if;

  -- 2. Przywracanie tabela po tabeli (bez kasowania).
  foreach t in array public.fixer_backup_tables() loop
    if not (p_tables ? t) or to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    rows := p_tables -> t;
    if jsonb_typeof(rows) <> 'array' then
      raise exception 'Tabela % w kopii ma nieprawidłowy format.', t using errcode = '22023';
    end if;

    -- Wiersze powiązane z użytkownikami, których nie ma w tej bazie, są pomijane
    -- (np. przy wgrywaniu kopii z produkcji do bazy testowej).
    skipped := 0;
    if t = 'profiles' then
      select count(*) filter (where not ok), coalesce(jsonb_agg(e) filter (where ok), '[]'::jsonb) into skipped, rows
      from (select e, exists (select 1 from auth.users u where u.id::text = e->>'id') ok from jsonb_array_elements(rows) e) x;
    elsif t = 'user_table_preferences' then
      select count(*) filter (where not ok), coalesce(jsonb_agg(e) filter (where ok), '[]'::jsonb) into skipped, rows
      from (select e, exists (select 1 from auth.users u where u.id::text = e->>'user_id') ok from jsonb_array_elements(rows) e) x;
    elsif t in ('user_permissions', 'chat_conversation_members', 'chat_read_state') then
      select count(*) filter (where not ok), coalesce(jsonb_agg(e) filter (where ok), '[]'::jsonb) into skipped, rows
      from (select e, exists (select 1 from public.profiles p where p.id::text = e->>'user_id') ok from jsonb_array_elements(rows) e) x;
    elsif t = 'chat_conversations' then
      select count(*) filter (where not ok), coalesce(jsonb_agg(e) filter (where ok), '[]'::jsonb) into skipped, rows
      from (select e, exists (select 1 from public.profiles p where p.id::text = e->>'created_by') ok from jsonb_array_elements(rows) e) x;
    elsif t = 'chat_messages' then
      select count(*) filter (where not ok), coalesce(jsonb_agg(e) filter (where ok), '[]'::jsonb) into skipped, rows
      from (
        select e,
          exists (select 1 from public.profiles p where p.id::text = e->>'sender_user_id')
          and (e->>'recipient_user_id' is null or exists (select 1 from public.profiles p where p.id::text = e->>'recipient_user_id'))
          and (e->>'conversation_id' is null or exists (select 1 from public.chat_conversations c where c.id::text = e->>'conversation_id'))
          as ok
        from jsonb_array_elements(rows) e
      ) x;
    elsif t = 'project_task_comments' then
      -- Autor, którego już nie ma: komentarz zostaje, tylko bez powiązania z kontem.
      select coalesce(jsonb_agg(
        case when e->>'author_user_id' is not null
              and not exists (select 1 from public.profiles p where p.id::text = e->>'author_user_id')
             then jsonb_set(e, '{author_user_id}', 'null'::jsonb) else e end
      ), '[]'::jsonb) into rows
      from jsonb_array_elements(rows) e;
    end if;

    if jsonb_array_length(rows) = 0 then
      summary := summary || jsonb_build_object(t, jsonb_build_object('restored', 0, 'skipped', skipped));
      continue;
    end if;

    -- Tylko kolumny, które są i w tabeli, i w kopii (starsze kopie mają mniej kolumn).
    select array_agg(c.column_name::text order by c.ordinal_position) into cols
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = t
      and c.is_generated = 'NEVER'
      and c.column_name in (select distinct jsonb_object_keys(e) from jsonb_array_elements(rows) e);

    if cols is null then
      continue;
    end if;

    select array_agg(a.attname::text) into pk_cols
    from pg_index i
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = format('public.%I', t)::regclass and i.indisprimary;

    select array_agg(c) into update_cols from unnest(cols) c where not (c = any(pk_cols));
    select string_agg(format('%I', c), ', ') into col_list from unnest(cols) c;

    if t = any(keep_existing) or update_cols is null or not (pk_cols <@ cols) then
      conflict_sql := 'on conflict do nothing';
    else
      select format('on conflict (%s) do update set %s',
        (select string_agg(format('%I', c), ', ') from unnest(pk_cols) c),
        (select string_agg(format('%1$I = excluded.%1$I', c), ', ') from unnest(update_cols) c))
      into conflict_sql;
    end if;

    begin
      execute format(
        'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_recordset(null::public.%1$I, $1) %3$s',
        t, col_list, conflict_sql
      ) using rows;
    exception
      when unique_violation then
        raise exception 'Nie można przywrócić tabeli %: w bazie jest już inny wpis o tym samym numerze/nazwie (%). Dane w bazie nie zostały zmienione.', t, sqlerrm using errcode = '23505';
      when foreign_key_violation then
        raise exception 'Nie można przywrócić tabeli %: brakuje powiązanego wpisu (%). Dane w bazie nie zostały zmienione.', t, sqlerrm using errcode = '23503';
    end;
    get diagnostics affected = row_count;
    summary := summary || jsonb_build_object(t, jsonb_build_object('restored', affected, 'skipped', skipped));
  end loop;

  if to_regclass('public.chat_messages') is not null then
    if exists (select 1 from pg_trigger where tgname = 'chat_messages_force_sender' and tgrelid = 'public.chat_messages'::regclass) then
      alter table public.chat_messages enable trigger chat_messages_force_sender;
    end if;
  end if;

  return jsonb_build_object('snapshot_id', snapshot_id, 'tables', summary);
end;
$$;

revoke all on function public.export_fixer_backup() from public, anon;
revoke all on function public.restore_fixer_backup(jsonb) from public, anon;
revoke all on function public.list_fixer_backup_snapshots() from public, anon;
revoke all on function public.get_fixer_backup_snapshot(uuid) from public, anon;
grant execute on function public.fixer_is_admin() to authenticated;
grant execute on function public.export_fixer_backup() to authenticated;
grant execute on function public.restore_fixer_backup(jsonb) to authenticated;
grant execute on function public.list_fixer_backup_snapshots() to authenticated;
grant execute on function public.get_fixer_backup_snapshot(uuid) to authenticated;

notify pgrst, 'reload schema';
