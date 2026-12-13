-- ─────────────────────────────────────────────────────────────
-- FixNear KH — typing indicators
-- Run in Supabase Dashboard → SQL Editor after 0002. Safe to re-run.
--
-- Adds the private Realtime topic chat:<conversation id>. Only the two people
-- in the conversation can join it; their browsers broadcast "typing" events
-- ({ user_id, kind: 'text' | 'voice' | null }) on it. Nothing is written to
-- any table.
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
    -- Typing indicators: both people in the conversation listen and send. Never stored.
    when 'chat' then public.is_conversation_participant(split_part(p_topic, ':', 2))
    else false
  end;
$$;

commit;
