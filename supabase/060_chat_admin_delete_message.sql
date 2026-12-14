-- 060: administrator może usunąć każdą wiadomość czatu (2026-12-14, prośba Mike'a).
-- Zwykły użytkownik nadal usuwa tylko własne wiadomości.
-- Usunięcie jak dotąd: wiadomość zostaje w bazie z deleted_at (w czacie widać „Wiadomość usunięta”).

create or replace function public.soft_delete_chat_message(p_message_id uuid)
returns table (
  id uuid,
  conversation_id uuid,
  sender_user_id uuid,
  recipient_user_id uuid,
  message text,
  created_at timestamptz,
  deleted_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  current_is_admin boolean;
begin
  if current_user_id is null then
    raise exception 'Uzytkownik nie jest zalogowany.'
      using errcode = '28000';
  end if;

  select exists (
    select 1
    from public.profiles profile
    where profile.id = current_user_id
      and profile.is_active = true
      and profile.role = 'admin'
  ) into current_is_admin;

  return query
  update public.chat_messages chat_message
  set deleted_at = coalesce(chat_message.deleted_at, now())
  where chat_message.id = p_message_id
    and (chat_message.sender_user_id = current_user_id or current_is_admin)
  returning
    chat_message.id,
    chat_message.conversation_id,
    chat_message.sender_user_id,
    chat_message.recipient_user_id,
    chat_message.message,
    chat_message.created_at,
    chat_message.deleted_at;

  if not found then
    raise exception 'Wiadomosc nie istnieje albo nie nalezy do uzytkownika.'
      using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.soft_delete_chat_message(uuid) from public;
grant execute on function public.soft_delete_chat_message(uuid) to authenticated;
