-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians see the profile of a customer they chat with
-- Run in Supabase Dashboard → SQL Editor after 0001–0009. Safe to re-run.
--
-- profiles stays private (RLS: own row only). customer_profile() lets the
-- signed-in technician read the public part of a customer's account (name,
-- photo, when they joined) only when the two already have a conversation.
-- Also returns when the chat started and how many messages and calls it
-- has. Never the email. Technicians are public already (technicians table).
-- ─────────────────────────────────────────────────────────────

create or replace function public.customer_profile(p_customer_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tech text;
  v_conv public.conversations;
  v_prof public.profiles;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;

  select technician_id into v_tech from public.profiles where id = auth.uid();
  if v_tech is null then
    raise exception 'This account is not linked to a technician profile.' using errcode = '42501';
  end if;

  select * into v_conv from public.conversations where customer_id = p_customer_id and technician_id = v_tech;
  if not found then return null; end if; -- no chat with this customer: nothing to show

  select * into v_prof from public.profiles where id = p_customer_id;

  return jsonb_build_object(
    'id', v_prof.id,
    'name', v_prof.display_name,
    'avatar_url', v_prof.avatar_url,
    'member_since', v_prof.created_at,
    'conversation_id', v_conv.id,
    'chat_started', v_conv.created_at,
    'last_activity', v_conv.last_activity_at,
    'message_count', (select count(*) from public.messages m where m.conversation_id = v_conv.id),
    'call_count', (select count(*) from public.call_sessions s where s.conversation_id = v_conv.id)
  );
end;
$$;

-- Supabase grants new functions to anon by default: take that back.
revoke all on function public.customer_profile(uuid) from public, anon;
grant execute on function public.customer_profile(uuid) to authenticated;
