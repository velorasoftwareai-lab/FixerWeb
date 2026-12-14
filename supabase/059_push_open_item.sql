-- FIXER WEB — 059: dotknięcie powiadomienia otwiera właściwą pozycję (wymaga 057, 058).
-- Zmienia tylko adresy w powiadomieniach. Nie zmienia ani nie kasuje danych. Bezpieczne do ponownego uruchomienia.
--
-- 1. Czat: adres rozmowy i wiadomości: #/czat/<rozmowa>~<wiadomość>
--    (rozmowa = conversation:<id>, user:<nadawca> dla starych wiadomości prywatnych, all = Ogólny).
--    Przypomnienie od asystenta z podlinkowanym zadaniem ([[fixer:task:<id>|…]]) otwiera to zadanie.
-- 2. Wydarzenie za godzinę: adres tego wydarzenia: #/kalendarz/wydarzenie-<id>.
-- Przypisanie zadania, wzmianka @ i serwis gotowy do odbioru już mają adresy pozycji (057).

-- 1 -----------------------------------------------------------------------------------
create or replace function public.push_chat_link(message_id uuid, conversation uuid, recipient uuid, sender uuid, content text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  assistant uuid;
  task_ref text;
begin
  begin
    select nullif(s.value #>> '{}', '')::uuid into assistant
    from public.ai_assistant_state s where s.key = 'assistant_user_id';
  exception when others then
    assistant := null; -- baza bez asystenta (054)
  end;
  if assistant is not null and sender = assistant then
    task_ref := substring(coalesce(content, '') from '\[\[fixer:task:([^|\]]+)\|');
    if task_ref is not null and position('~' in task_ref) > 0 then
      return '/#/zadania/projekt-' || split_part(task_ref, '~', 1) || '~' || split_part(task_ref, '~', 2);
    elsif task_ref is not null then
      return '/#/zadania/zadanie-' || task_ref;
    end if;
  end if;
  if conversation is not null then
    return '/#/czat/conversation:' || conversation || '~' || message_id;
  end if;
  if recipient is not null then
    return '/#/czat/user:' || sender || '~' || message_id;
  end if;
  return '/#/czat/all~' || message_id;
exception when others then
  return '/#/czat';
end;
$$;
revoke execute on function public.push_chat_link(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;

do $$
declare
  def text := pg_get_functiondef('public.push_on_chat_message()'::regprocedure);
  needle text := '''/#/czat'', null)';
begin
  if position('push_chat_link' in def) > 0 then
    return;
  end if;
  if position(needle in def) = 0 then
    raise exception 'push_on_chat_message: nie znaleziono miejsca do zmiany';
  end if;
  execute replace(def, needle, 'public.push_chat_link(new.id, new.conversation_id, new.recipient_user_id, new.sender_user_id, new.message), null)');
end;
$$;

-- 2 -----------------------------------------------------------------------------------
do $$
declare
  def text := pg_get_functiondef('public.push_tick()'::regprocedure);
  needle text := '''/#/kalendarz'', ''calendar-'' || event.id)';
begin
  if position('/#/kalendarz/wydarzenie-' in def) > 0 then
    return;
  end if;
  if position(needle in def) = 0 then
    raise exception 'push_tick: nie znaleziono miejsca do zmiany';
  end if;
  execute replace(def, needle, '''/#/kalendarz/wydarzenie-'' || event.id, ''calendar-'' || event.id)');
end;
$$;
