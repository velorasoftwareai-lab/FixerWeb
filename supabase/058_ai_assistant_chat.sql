-- FIXER WEB — 058: asystent AI pisze na czacie Fixera (wymaga 054 i 057).
--
-- Asystent (funkcja fixer-mcp) ma własne konto „Fixer” (nieaktywne: nie da się na nie zalogować,
-- nie ma go na listach osób) i prywatną rozmowę z jedną osobą (klucz chat_recipient_user_id
-- w ai_assistant_state). Konto i rozmowę zakłada sama funkcja przy pierwszym wysłaniu.
--
-- 1. Funkcja ai_chat_report_recipient(): komu asystent wysyła poranny raport na czacie.
-- 2. Wiadomość wysłana przez serwer (klucz service_role) zachowuje nadawcę (konto asystenta).
--    Zwykły użytkownik nadal nie może podszyć się pod kogoś innego.
-- 3. Osoby w tej samej rozmowie widzą swoje profile, także nieaktywne (konto asystenta).
-- 4. push_tick: kto dostaje raport od asystenta na czacie, nie dostaje już powiadomienia
--    „Plan na dziś” o 8:00 (żeby się nie dublowało).

-- 1 -----------------------------------------------------------------------------------
create or replace function public.ai_chat_report_recipient()
returns uuid language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.ai_assistant_state s where s.key = 'chat_reports_enabled' and s.value = 'false'::jsonb) then null
    else (select nullif(s.value #>> '{}', '')::uuid from public.ai_assistant_state s where s.key = 'chat_recipient_user_id')
  end;
$$;
revoke all on function public.ai_chat_report_recipient() from public, anon, authenticated;

-- 2 -----------------------------------------------------------------------------------
create or replace function public.set_chat_message_sender()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null or coalesce(auth.role(), '') <> 'service_role' or new.sender_user_id is null then
    new.sender_user_id = auth.uid();
  end if;
  new.message = btrim(new.message);
  return new;
end;
$$;

-- 3 -----------------------------------------------------------------------------------
drop policy if exists profiles_select_chat_partners on public.profiles;
create policy profiles_select_chat_partners on public.profiles
  for select to authenticated
  using (
    public.has_permission('chat.view')
    and exists (
      select 1
      from public.chat_conversation_members mine
      join public.chat_conversation_members other on other.conversation_id = mine.conversation_id
      where mine.user_id = (select auth.uid())
        and other.user_id = profiles.id
    )
  );

-- 4 -----------------------------------------------------------------------------------
-- Dopisuje warunek w pętli porannego podsumowania funkcji push_tick (z 057), bez zmiany reszty.
do $$
declare
  def text := pg_get_functiondef('public.push_tick()'::regprocedure);
  needle text := 'and exists (select 1 from public.push_subscriptions s where s.user_id = p.id)';
begin
  if position('ai_chat_report_recipient' in def) > 0 then
    return;
  end if;
  if position(needle in def) = 0 then
    raise exception 'push_tick: nie znaleziono miejsca do zmiany';
  end if;
  execute replace(def, needle, needle || E'\n        and p.id is distinct from public.ai_chat_report_recipient()');
end;
$$;
