-- 057: Powiadomienia na telefonie (push), także przy zamkniętym programie.
-- Tylko DODAJE nowe tabele, funkcje i wyzwalacze. Nie zmienia ani nie kasuje istniejących danych.
-- Bezpieczne do ponownego uruchomienia.
--
-- Jak to działa (wzór: Velora):
--   * Osoba włącza powiadomienia na urządzeniu (Ustawienia → Powiadomienia). Urządzenie zapisuje się
--     w push_subscriptions, a wybrane rodzaje w push_preferences (domyślnie wszystkie włączone).
--   * Wyzwalacze (czat, przypisanie zadania, wzmianka @, serwis gotowy do odbioru) i zegar co minutę
--     (wydarzenie za godzinę, poranne podsumowanie o 8:00 w dni robocze) wpisują powiadomienia
--     do kolejki push_outbox — tylko dla osób, które mają włączone urządzenie i dany rodzaj.
--   * Funkcja Supabase „push-send” odbiera kolejkę i wysyła powiadomienia na urządzenia.
--
-- Po uruchomieniu wpisz adres funkcji w push_config (osobno na produkcji i na teście), np.:
--   insert into public.push_config (id, function_url)
--   values (true, 'https://<ref>.supabase.co/functions/v1/push-send')
--   on conflict (id) do update set function_url = excluded.function_url;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- 1. Urządzenia ---------------------------------------------------------------

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 1000),
  p256dh text not null check (char_length(p256dh) between 10 and 200),
  auth text not null check (char_length(auth) between 10 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;

-- Klucze, którymi ten Fixer przedstawia się telefonom (tworzy je funkcja push-send przy pierwszym użyciu).
create table if not exists public.push_server_keys (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
alter table public.push_server_keys enable row level security;
revoke all on public.push_server_keys from anon, authenticated;

-- Adres funkcji push-send (inny na produkcji i na teście).
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  function_url text
);
alter table public.push_config enable row level security;
revoke all on public.push_config from anon, authenticated;

-- 2. Wybór rodzajów (każda osoba osobno) -----------------------------------------

create table if not exists public.push_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  chat boolean not null default true,            -- nowa wiadomość na czacie
  assigned boolean not null default true,        -- przypisano Ci zadanie
  mention boolean not null default true,         -- ktoś oznaczył Cię @ w komentarzu
  service_ready boolean not null default true,   -- serwis gotowy do odbioru
  calendar boolean not null default true,        -- wydarzenie za godzinę
  summary boolean not null default true,         -- poranne podsumowanie (8:00, pn–pt)
  summary_overdue boolean not null default true, -- w podsumowaniu także rzeczy po terminie
  updated_at timestamptz not null default now()
);
alter table public.push_preferences enable row level security;
grant select, insert, update on public.push_preferences to authenticated;
drop policy if exists push_preferences_own_select on public.push_preferences;
create policy push_preferences_own_select on public.push_preferences
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists push_preferences_own_insert on public.push_preferences;
create policy push_preferences_own_insert on public.push_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists push_preferences_own_update on public.push_preferences;
create policy push_preferences_own_update on public.push_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 3. Kolejka i pamięć wysłanych ------------------------------------------------------

create table if not exists public.push_outbox (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  url text not null default '/',
  tag text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz
);
create index if not exists push_outbox_pending_idx on public.push_outbox (created_at) where claimed_at is null;
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from anon, authenticated;

-- Klucze zdarzeń już zapowiedzianych (wydarzenie za godzinę, podsumowanie dnia), żeby nie powtarzać.
create table if not exists public.push_sent_keys (
  key text primary key,
  created_at timestamptz not null default now()
);
alter table public.push_sent_keys enable row level security;
revoke all on public.push_sent_keys from anon, authenticated;

-- 4. Urządzenie: zapis, usunięcie, sprawdzenie (zalogowana osoba) ----------------------

create or replace function public.push_subscribe(new_endpoint text, new_p256dh text, new_auth text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Brak uprawnień.' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (auth.uid(), new_endpoint, new_p256dh, new_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

create or replace function public.push_unsubscribe(old_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions
  where endpoint = old_endpoint and user_id = (select auth.uid());
$$;

create or replace function public.push_is_subscribed(check_endpoint text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.push_subscriptions
    where endpoint = check_endpoint and user_id = (select auth.uid())
  );
$$;

revoke execute on function public.push_subscribe(text, text, text) from public, anon;
revoke execute on function public.push_unsubscribe(text) from public, anon;
revoke execute on function public.push_is_subscribed(text) from public, anon;
grant execute on function public.push_subscribe(text, text, text) to authenticated;
grant execute on function public.push_unsubscribe(text) to authenticated;
grant execute on function public.push_is_subscribed(text) to authenticated;

-- 5. Pomocnicze ---------------------------------------------------------------------

-- Czy osoba chce dostać dany rodzaj (ma włączone urządzenie i nie wyłączyła rodzaju)?
create or replace function public.push_wants(target_user uuid, push_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select target_user is not null
    and exists (select 1 from public.push_subscriptions s where s.user_id = target_user)
    and exists (select 1 from public.profiles p where p.id = target_user and coalesce(p.is_active, true))
    and coalesce((
      select (to_jsonb(pref) ->> push_kind)::boolean
      from public.push_preferences pref where pref.user_id = target_user
    ), true);
$$;

-- Wpisuje powiadomienie do kolejki, jeśli osoba go chce.
create or replace function public.push_enqueue(target_user uuid, push_kind text, push_title text, push_body text, push_url text, push_tag text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.push_wants(target_user, push_kind) then
    return false;
  end if;
  insert into public.push_outbox (user_id, kind, title, body, url, tag)
  values (target_user, push_kind, left(coalesce(push_title, 'Fixer'), 120), left(coalesce(push_body, ''), 240), coalesce(push_url, '/'), push_tag);
  return true;
end;
$$;

-- Budzi funkcję push-send (asynchronicznie; błąd nigdy nie psuje zapisu w programie).
create or replace function public.push_nudge()
returns void language plpgsql security definer set search_path = '' as $$
declare
  target text;
begin
  select function_url into target from public.push_config where id;
  if target is null or target = '' then
    return;
  end if;
  perform net.http_post(
    url := target,
    body := '{}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb
  );
exception when others then
  null;
end;
$$;

create or replace function public.push_display_name(target_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    nullif(btrim(p.full_name), ''),
    nullif(btrim(p.username), ''),
    nullif(split_part(coalesce(p.email, ''), '@', 1), ''),
    'Ktoś'
  )
  from public.profiles p where p.id = target_user;
$$;

-- Czy tekst zawiera „@Imię Nazwisko”, „@Imię”, „@login” albo „@początek maila” tej osoby
-- (to samo co w programie: textMentionsMember).
create or replace function public.push_text_mentions(content text, target_user uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  lower_text text := lower(coalesce(content, ''));
  token text;
  position_at integer;
  next_char text;
  rest text;
begin
  if position('@' in lower_text) = 0 then
    return false;
  end if;
  for token in
    select distinct t from (
      select lower(btrim(p.full_name)) as t from public.profiles p where p.id = target_user
      union all select lower(split_part(btrim(p.full_name), ' ', 1)) from public.profiles p where p.id = target_user
      union all select lower(btrim(p.username)) from public.profiles p where p.id = target_user
      union all select lower(split_part(coalesce(p.email, ''), '@', 1)) from public.profiles p where p.id = target_user
    ) tokens where t is not null and char_length(t) >= 2
  loop
    rest := lower_text;
    loop
      position_at := position(('@' || token) in rest);
      exit when position_at = 0;
      next_char := substr(rest, position_at + char_length(token) + 1, 1);
      if next_char = '' or next_char !~ '^[[:alnum:]_]$' then
        return true;
      end if;
      rest := substr(rest, position_at + 1);
    end loop;
  end loop;
  return false;
end;
$$;

-- Krótki podgląd wiadomości czatu: bez cytatu („> …”) i bez znaczników podlinkowanych rekordów.
create or replace function public.push_chat_preview(content text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(btrim(regexp_replace(
    regexp_replace(
      regexp_replace(coalesce(content, ''), '^(> [^\n]*\n?)+', ''),
      '\[\[fixer:[a-z]+:[^|\]]*\|([^|\]]*)\|[^\]]*\]\]', '🔗 \1', 'g'),
    '\s+', ' ', 'g')), ''), 'Nowa wiadomość');
$$;

-- 6. Wyzwalacze: zdarzenia „od razu” ---------------------------------------------------

-- Czat: nowa wiadomość → do odbiorców (bez nadawcy).
create or replace function public.push_on_chat_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  conversation_kind text;
  conversation_title text;
  sender_name text := public.push_display_name(new.sender_user_id);
  title_text text;
  body_text text := public.push_chat_preview(new.message);
  recipient uuid;
  queued boolean := false;
begin
  if new.deleted_at is not null then
    return new;
  end if;

  if new.conversation_id is not null then
    select c.conversation_type, nullif(btrim(c.title), '') into conversation_kind, conversation_title
    from public.chat_conversations c where c.id = new.conversation_id;
  end if;

  if new.conversation_id is not null and coalesce(conversation_kind, '') <> 'public_thread' then
    title_text := sender_name;
  elsif new.conversation_id is null and new.recipient_user_id is not null then
    title_text := sender_name;
  else
    title_text := sender_name || ' · ' || coalesce(conversation_title, 'Czat ogólny');
  end if;

  for recipient in
    select distinct r from (
      -- rozmowa prywatna (kanał z członkami)
      select m.user_id as r
      from public.chat_conversation_members m
      where new.conversation_id is not null
        and coalesce(conversation_kind, '') <> 'public_thread'
        and m.conversation_id = new.conversation_id
        and m.deleted_at is null
      union all
      -- stara wiadomość prywatna (bezpośrednio do osoby)
      select new.recipient_user_id
      where new.conversation_id is null and new.recipient_user_id is not null
      union all
      -- czat ogólny i kanały publiczne: wszyscy aktywni
      select p.id
      from public.profiles p
      where coalesce(p.is_active, true)
        and ((new.conversation_id is null and new.recipient_user_id is null)
          or (new.conversation_id is not null and conversation_kind = 'public_thread'))
    ) recipients
    where r is not null and r is distinct from new.sender_user_id
  loop
    queued := public.push_enqueue(recipient, 'chat', title_text, body_text, '/#/czat', null) or queued;
  end loop;

  if queued then
    perform public.push_nudge();
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists push_chat_message_insert on public.chat_messages;
create trigger push_chat_message_insert
  after insert on public.chat_messages
  for each row execute function public.push_on_chat_message();

-- Przypisanie zadania (zadania i zadania projektów) → do nowej osoby odpowiedzialnej.
create or replace function public.push_on_task_assigned()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  new_assignee uuid := nullif(to_jsonb(new) ->> 'assignee_id', '')::uuid;
  old_assignee uuid := case when tg_op = 'UPDATE' then nullif(to_jsonb(old) ->> 'assignee_id', '')::uuid end;
  link text;
  body_text text;
begin
  if new_assignee is null or new_assignee is not distinct from old_assignee then
    return new;
  end if;
  if new_assignee = auth.uid() then
    return new; -- sam sobie przypisał
  end if;
  if tg_table_name = 'project_tasks' then
    link := '/#/zadania/projekt-' || (to_jsonb(new) ->> 'project_id') || '~' || new.id;
  else
    link := '/#/zadania/zadanie-' || new.id;
  end if;
  body_text := coalesce(nullif(btrim(new.title), ''), 'Zadanie');
  if new.due_date is not null then
    body_text := body_text || ' · termin ' || to_char(new.due_date, 'DD.MM');
  end if;
  if public.push_enqueue(new_assignee, 'assigned', 'Przypisano Ci zadanie', body_text, link, 'task-' || new.id) then
    perform public.push_nudge();
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists push_organizer_task_assigned on public.organizer_tasks;
create trigger push_organizer_task_assigned
  after insert or update on public.organizer_tasks
  for each row execute function public.push_on_task_assigned();

drop trigger if exists push_project_task_assigned on public.project_tasks;
create trigger push_project_task_assigned
  after insert or update on public.project_tasks
  for each row execute function public.push_on_task_assigned();

-- Wzmianka @ w komentarzu → do oznaczonej osoby (nie do autora).
create or replace function public.push_on_task_comment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  author_id uuid := nullif(to_jsonb(new) ->> 'author_user_id', '')::uuid;
  author_name text := coalesce(nullif(btrim(new.author), ''), public.push_display_name(author_id), 'Komentarz');
  task_title text;
  link text;
  member record;
  queued boolean := false;
begin
  if position('@' in coalesce(new.body, '')) = 0 then
    return new;
  end if;
  if tg_table_name = 'project_task_comments' then
    select t.title, '/#/zadania/projekt-' || t.project_id || '~' || t.id into task_title, link
    from public.project_tasks t where t.id = new.task_id;
  else
    select t.title, '/#/zadania/zadanie-' || t.id into task_title, link
    from public.organizer_tasks t where t.id = new.task_id;
  end if;
  if link is null then
    return new;
  end if;
  for member in
    select p.id from public.profiles p where coalesce(p.is_active, true)
  loop
    continue when member.id = auth.uid() or member.id = author_id;
    continue when author_id is null and lower(author_name) = lower(public.push_display_name(member.id));
    if public.push_text_mentions(new.body, member.id) then
      queued := public.push_enqueue(member.id, 'mention', 'Wzmianka: ' || author_name,
        coalesce(nullif(btrim(task_title), ''), 'Zadanie') || ': ' || regexp_replace(btrim(new.body), '\s+', ' ', 'g'),
        link, 'comment-' || new.id) or queued;
    end if;
  end loop;
  if queued then
    perform public.push_nudge();
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists push_project_task_comment on public.project_task_comments;
create trigger push_project_task_comment
  after insert on public.project_task_comments
  for each row execute function public.push_on_task_comment();

drop trigger if exists push_organizer_task_comment on public.organizer_task_comments;
create trigger push_organizer_task_comment
  after insert on public.organizer_task_comments
  for each row execute function public.push_on_task_comment();

-- Serwis zmienia status na „Gotowe do odbioru” → do wszystkich (bez osoby, która to zmieniła).
create or replace function public.push_on_service_ready()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  member record;
  queued boolean := false;
  body_text text;
begin
  if new.status is distinct from 'Gotowe do odbioru' or old.status is not distinct from new.status then
    return new;
  end if;
  body_text := concat_ws(' · ',
    nullif(btrim(new.service_number), ''),
    nullif(btrim(coalesce(new.customer_device_name, '')), ''),
    (select nullif(btrim(c.name), '') from public.clients c where c.id = new.client_id));
  for member in select p.id from public.profiles p where coalesce(p.is_active, true) loop
    continue when member.id = auth.uid();
    queued := public.push_enqueue(member.id, 'service_ready', 'Serwis gotowy do odbioru',
      coalesce(nullif(body_text, ''), 'Zlecenie serwisowe'), '/#/serwis/' || new.id, 'service-' || new.id) or queued;
  end loop;
  if queued then
    perform public.push_nudge();
  end if;
  return new;
exception when others then
  return new;
end;
$$;

drop trigger if exists push_service_ready on public.service_orders;
create trigger push_service_ready
  after update on public.service_orders
  for each row execute function public.push_on_service_ready();

-- 7. Zegar (co minutę): wydarzenie za godzinę i poranne podsumowanie -------------------------

create or replace function public.push_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare
  local_now timestamp := now() at time zone 'Europe/Warsaw';
  today date := (now() at time zone 'Europe/Warsaw')::date;
  event record;
  member record;
  queued boolean := false;
  rentals_today integer;
  service_today integer;
  rentals_overdue integer;
  service_overdue integer;
  tasks_today integer;
  tasks_overdue integer;
  events_today integer;
  body_text text;
  overdue_text text;
  wants_overdue boolean;
begin
  -- Wydarzenie z kalendarza: godzinę przed (tylko zwykłe wydarzenia z godziną; nie urlop, blokada itp.).
  for event in
    select e.id, e.title, e.location, e.start_at,
      nullif(to_jsonb(e) ->> 'person_id', '')::uuid as person_id
    from public.calendar_events e
    where not coalesce(e.all_day, false)
      and coalesce(to_jsonb(e) ->> 'kind', 'event') = 'event'
      and e.start_at > now()
      and e.start_at <= now() + interval '60 minutes'
  loop
    continue when exists (select 1 from public.push_sent_keys k where k.key = 'calendar:' || event.id || ':' || event.start_at);
    insert into public.push_sent_keys (key) values ('calendar:' || event.id || ':' || event.start_at) on conflict do nothing;
    for member in
      select p.id from public.profiles p
      where coalesce(p.is_active, true) and (event.person_id is null or p.id = event.person_id)
    loop
      queued := public.push_enqueue(member.id, 'calendar',
        'Wydarzenie o ' || to_char(event.start_at at time zone 'Europe/Warsaw', 'HH24:MI'),
        concat_ws(' · ', coalesce(nullif(btrim(event.title), ''), 'Wydarzenie'), nullif(btrim(event.location), '')),
        '/#/kalendarz', 'calendar-' || event.id) or queued;
    end loop;
  end loop;

  -- Poranne podsumowanie: 8:00–8:59 czasu polskiego, poniedziałek–piątek, raz dziennie na osobę.
  if extract(isodow from local_now) between 1 and 5 and extract(hour from local_now) = 8 then
    select count(*) into rentals_today from public.rentals r
      where coalesce(r.status, '') <> 'returned' and r.planned_return_date = today;
    select count(*) into rentals_overdue from public.rentals r
      where coalesce(r.status, '') <> 'returned' and r.planned_return_date < today;
    select count(*) into service_today from public.service_orders s
      where btrim(coalesce(s.status, '')) not in ('Wydane', 'Anulowane') and s.planned_date = today;
    select count(*) into service_overdue from public.service_orders s
      where btrim(coalesce(s.status, '')) not in ('Wydane', 'Anulowane') and s.planned_date < today;

    for member in
      select p.id from public.profiles p
      where coalesce(p.is_active, true)
        and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
    loop
      continue when exists (select 1 from public.push_sent_keys k where k.key = 'summary:' || today || ':' || member.id);
      insert into public.push_sent_keys (key) values ('summary:' || today || ':' || member.id) on conflict do nothing;

      -- Zadania: przypisane tej osobie albo nieprzypisane; bez zakończonych i anulowanych.
      select count(*) filter (where t.due_date = today), count(*) filter (where t.due_date < today)
      into tasks_today, tasks_overdue
      from (
        select o.due_date, o.status, nullif(to_jsonb(o) ->> 'assignee_id', '')::uuid as assignee
        from public.organizer_tasks o where not coalesce(o.archived, false)
        union all
        select pt.due_date, pt.status, nullif(to_jsonb(pt) ->> 'assignee_id', '')::uuid
        from public.project_tasks pt where not coalesce(pt.archived, false)
      ) t
      where t.due_date <= today
        and (t.assignee is null or t.assignee = member.id)
        and lower(btrim(coalesce(t.status, ''))) not similar to '%(zakończ|zakoncz|anulow|wykonan|zamkni|zrobion|gotow)%';

      select count(*) into events_today from public.calendar_events e
      where coalesce(to_jsonb(e) ->> 'kind', 'event') = 'event'
        and (e.start_at at time zone 'Europe/Warsaw')::date = today
        and (nullif(to_jsonb(e) ->> 'person_id', '') is null or (to_jsonb(e) ->> 'person_id')::uuid = member.id);

      body_text := concat_ws(' · ',
        case when rentals_today > 0 then 'Zwroty: ' || rentals_today end,
        case when service_today > 0 then 'Serwis: ' || service_today end,
        case when tasks_today > 0 then 'Zadania: ' || tasks_today end,
        case when events_today > 0 then 'Wydarzenia: ' || events_today end);
      if body_text = '' or body_text is null then
        body_text := 'Na dziś nic nie zaplanowano.';
      end if;

      select coalesce(pref.summary_overdue, true) into wants_overdue
      from (select 1) one left join public.push_preferences pref on pref.user_id = member.id;
      if wants_overdue and (rentals_overdue + service_overdue + tasks_overdue) > 0 then
        overdue_text := concat_ws(', ',
          case when rentals_overdue > 0 then 'wypożyczenia ' || rentals_overdue end,
          case when service_overdue > 0 then 'serwis ' || service_overdue end,
          case when tasks_overdue > 0 then 'zadania ' || tasks_overdue end);
        body_text := body_text || E'\nPo terminie: ' || overdue_text;
      end if;

      queued := public.push_enqueue(member.id, 'summary', 'Plan na dziś', body_text, '/#/pulpit', 'summary') or queued;
    end loop;
  end if;

  -- Sprzątanie: stara kolejka i stare klucze.
  delete from public.push_outbox where created_at < now() - interval '7 days';
  delete from public.push_sent_keys where created_at < now() - interval '30 days';

  if queued or exists (select 1 from public.push_outbox o where o.claimed_at is null and o.created_at > now() - interval '1 day') then
    perform public.push_nudge();
  end if;
end;
$$;

-- 8. Dla funkcji push-send (tylko klucz serwisowy) ----------------------------------------

-- Odbiera oczekujące powiadomienia (każde tylko raz) razem z urządzeniami odbiorców.
create or replace function public.push_claim_outbox()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  with claimed as (
    update public.push_outbox o
    set claimed_at = now()
    where o.claimed_at is null and o.created_at > now() - interval '1 day'
    returning o.id, o.user_id, o.title, o.body, o.url, o.tag
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'title', c.title,
    'body', c.body,
    'url', c.url,
    'tag', c.tag,
    'recipients', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from public.push_subscriptions s where s.user_id = c.user_id
    ), '[]'::jsonb)
  ) order by c.id), '[]'::jsonb)
  into result
  from claimed c;
  return result;
end;
$$;

-- Usuwa urządzenia, które już nie przyjmują powiadomień.
create or replace function public.push_forget(ids uuid[])
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where id = any (ids);
$$;

revoke execute on function public.push_wants(uuid, text) from public, anon, authenticated;
revoke execute on function public.push_enqueue(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.push_nudge() from public, anon, authenticated;
revoke execute on function public.push_display_name(uuid) from public, anon, authenticated;
revoke execute on function public.push_text_mentions(text, uuid) from public, anon, authenticated;
revoke execute on function public.push_tick() from public, anon, authenticated;
revoke execute on function public.push_claim_outbox() from public, anon, authenticated;
revoke execute on function public.push_forget(uuid[]) from public, anon, authenticated;
grant execute on function public.push_claim_outbox() to service_role;
grant execute on function public.push_forget(uuid[]) to service_role;

-- 9. Zegar: co minutę ------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from cron.job where jobname = 'fixer-push-tick') then
    perform cron.unschedule('fixer-push-tick');
  end if;
  perform cron.schedule('fixer-push-tick', '* * * * *', 'select public.push_tick()');
end;
$$;

notify pgrst, 'reload schema';
