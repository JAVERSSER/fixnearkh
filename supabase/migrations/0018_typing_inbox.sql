-- ─────────────────────────────────────────────────────────────
-- FixNear KH — typing indicators in the conversation list
-- Run in Supabase Dashboard → SQL Editor after 0002 (and 0017, if you ran it).
-- Safe to re-run.
--
-- Replaces 0017's per-conversation topic chat:<id> with one inbox per user,
-- typing:<user id>, so a client hears typing in all its conversations on a
-- single channel. Events: { conversation_id, user_id, kind: 'text' | 'voice' | null }.
-- Senders broadcast by REST without joining, so they can't read anyone's inbox.
-- Nothing is written to any table.
-- ─────────────────────────────────────────────────────────────

begin;

create or replace function public.can_access_topic(p_topic text, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case split_part(p_topic, ':', 1)
    -- Nobody writes here from a browser, so call invitations can't be forged.
    when 'user' then not p_write and split_part(p_topic, ':', 2) = (select auth.uid())::text
    when 'call' then exists (
      select 1 from public.call_sessions s
      where s.id::text = split_part(p_topic, ':', 2)
        and (select auth.uid()) in (s.caller_id, s.receiver_id)
        and s.status in ('initiated','ringing','accepted'))
    when 'presence' then split_part(p_topic, ':', 2) = (select auth.uid())::text
      or (not p_write and exists (
        select 1 from public.conversations c
        join public.profiles tech on tech.technician_id = c.technician_id
        where (c.customer_id = (select auth.uid()) and tech.id::text = split_part(p_topic, ':', 2))
           or (tech.id = (select auth.uid()) and c.customer_id::text = split_part(p_topic, ':', 2))))
    -- Typing inbox typing:<user id>: only its owner listens; anyone who shares a
    -- conversation with them may send (by REST, without joining). Never stored.
    when 'typing' then case
      when p_write then exists (
        select 1 from public.conversations c
        join public.profiles tech on tech.technician_id = c.technician_id
        where (c.customer_id = (select auth.uid()) and tech.id::text = split_part(p_topic, ':', 2))
           or (tech.id = (select auth.uid()) and c.customer_id::text = split_part(p_topic, ':', 2)))
      else split_part(p_topic, ':', 2) = (select auth.uid())::text
    end
    else false
  end;
$$;

commit;
