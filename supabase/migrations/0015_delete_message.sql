-- ─────────────────────────────────────────────────────────────
-- FixNear KH — delete your own chat messages
-- Run in Supabase Dashboard → SQL Editor after 0002. Safe to re-run.
--
-- The sender can delete a message for both people in the chat. The row goes
-- through delete_message(); the photo, video or voice file is removed by the
-- sender's browser with the Storage API (Supabase doesn't allow deleting
-- Storage objects from SQL), which the new policy below allows.
-- ─────────────────────────────────────────────────────────────

begin;

-- Returns the deleted message's file path (or null), so the client can remove the file.
create or replace function public.delete_message(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_msg public.messages;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  delete from public.messages where id = p_id and sender_id = v_uid returning * into v_msg;
  if not found then
    -- Already gone (another tab or a retry) is fine; someone else's message is not.
    if exists (select 1 from public.messages where id = p_id) then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    return null;
  end if;

  perform public.notify_user(public.conversation_peer(v_msg.conversation_id, v_uid), 'message_deleted',
    jsonb_build_object('id', v_msg.id, 'conversation_id', v_msg.conversation_id));
  perform public.notify_user(v_uid, 'message_deleted',
    jsonb_build_object('id', v_msg.id, 'conversation_id', v_msg.conversation_id));
  return v_msg.storage_path;
end;
$$;

revoke all on function public.delete_message(uuid) from public, anon, authenticated;
grant execute on function public.delete_message(uuid) to authenticated;

-- Senders may remove their own chat files: <conversation id>/<sender id>/<message id>.<ext>
drop policy if exists "chat files: sender deletes" on storage.objects;
create policy "chat files: sender deletes" on storage.objects for delete to authenticated
  using (bucket_id in ('voice-messages','chat-media')
    and (storage.foldername(name))[2] = (select auth.uid())::text);

commit;

notify pgrst, 'reload schema';
