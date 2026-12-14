-- 054: Asystent AI (serwer MCP „fixer-mcp”) — historia zmian i pamięć przypomnień.
-- Tylko DODAJE dwie nowe tabele (bez zmian istniejących danych). Bezpieczne do ponownego uruchomienia.
--
-- ai_activity_log    — każda zmiana zrobiona przez asystenta (stan przed i po). Zapisuje tylko funkcja
--                      fixer-mcp (klucz serwisowy); w programie administrator może ją tylko czytać.
-- ai_assistant_state — pamięć funkcji (numer czatu Telegram, wysłane przypomnienia). Niewidoczna w programie.

create table if not exists public.ai_activity_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor text not null default 'Asystent AI',
  tool text not null,
  table_name text not null,
  record_id uuid,
  action text not null check (action in ('insert', 'update')),
  summary text not null default '',
  before_data jsonb,
  after_data jsonb
);

create index if not exists idx_ai_activity_log_created on public.ai_activity_log (created_at desc);

create table if not exists public.ai_assistant_state (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ai_activity_log enable row level security;
alter table public.ai_assistant_state enable row level security;

drop policy if exists ai_activity_log_select_admin on public.ai_activity_log;
create policy ai_activity_log_select_admin on public.ai_activity_log
  for select to authenticated
  using (public.fixer_is_admin());

-- Brak zasad insert/update/delete dla zalogowanych: z programu historii nie da się zmienić ani usunąć.
revoke all on public.ai_activity_log from anon, authenticated;
grant select on public.ai_activity_log to authenticated;
revoke all on public.ai_assistant_state from anon, authenticated;
grant all on public.ai_activity_log, public.ai_assistant_state to service_role;

notify pgrst, 'reload schema';
