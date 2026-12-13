-- ─────────────────────────────────────────────────────────────
-- FixNear KH — admins can follow customer ↔ technician chats
-- Run in Supabase Dashboard → SQL Editor after 0002, 0008 and 0019. Safe to re-run.
--
-- • New permission  chats.monitor  (Super Admin and Customer Support).
-- • admin_chat_conversations()       every conversation with counts and the last message.
-- • admin_chat_thread(id, log)       one conversation's messages and calls, read-only.
--     With p_log = true it writes "chat.viewed" to admin_audit_log, so there is
--     a record of who read which private conversation and when.
-- • Storage: admins with chats.monitor may read chat photos, videos and voice
--   messages (the admin app makes short-lived signed URLs).
--
-- Admins can only read. Nothing here lets an admin send, edit or delete.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Permission ----------
create or replace function public.role_can(p_role text, p_permission text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_role
    when 'super_admin'        then true
    when 'verification_staff' then p_permission in ('dashboard.view','technicians.manage','verification.review')
    when 'customer_support'   then p_permission in ('dashboard.view','customers.manage','technicians.manage','jobs.manage','chats.monitor')
    when 'operations_staff'   then p_permission in ('dashboard.view','analytics.view','technicians.manage','jobs.manage','categories.manage','verification.requirements')
    when 'finance_staff'      then p_permission in ('dashboard.view','analytics.view','finance.view','finance.settle')
    when 'marketing_staff'    then p_permission in ('dashboard.view','analytics.view','marketing.manage')
    else false
  end;
$$;

-- ---------- 2. Conversation list ----------
-- Drop first: 0031 adds columns, and "create or replace" can't change a return type.
drop function if exists public.admin_chat_conversations();
create function public.admin_chat_conversations()
returns table (
  id                uuid,
  customer_id       uuid,
  customer_name     text,
  customer_avatar   text,
  technician_id     text,
  technician_name   text,
  technician_avatar text,
  created_at        timestamptz,
  last_activity_at  timestamptz,
  message_count     bigint,
  media_count       bigint,
  unread_count      bigint,
  call_count        bigint,
  missed_calls      bigint,
  last_type         text,
  last_body         text,
  last_sender       text,
  last_at           timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_can('chats.monitor') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return query
  select
    c.id,
    c.customer_id,
    cp.display_name,
    cp.avatar_url,
    c.technician_id,
    t.name,
    t.photo_url,
    c.created_at,
    c.last_activity_at,
    coalesce(m.total, 0),
    coalesce(m.media, 0),
    coalesce(m.unread, 0),
    coalesce(k.total, 0),
    coalesce(k.missed, 0),
    lm.message_type,
    lm.body,
    case when lm.sender_id is null then null when lm.sender_id = c.customer_id then 'customer' else 'technician' end,
    lm.created_at
  from public.conversations c
  join public.profiles cp on cp.id = c.customer_id
  join public.technicians t on t.id = c.technician_id
  left join lateral (
    select count(*) as total,
           count(*) filter (where x.message_type in ('image','video','voice')) as media,
           count(*) filter (where x.read_at is null) as unread
    from public.messages x where x.conversation_id = c.id
  ) m on true
  left join lateral (
    select count(*) as total,
           count(*) filter (where s.status in ('missed','rejected','cancelled','failed')) as missed
    from public.call_sessions s where s.conversation_id = c.id
  ) k on true
  left join lateral (
    select x.message_type, x.body, x.sender_id, x.created_at
    from public.messages x where x.conversation_id = c.id
    order by x.created_at desc limit 1
  ) lm on true
  -- Opening a chat without writing anything leaves last_activity_at null: nothing to follow.
  where c.last_activity_at is not null
  order by c.last_activity_at desc;
end;
$$;

-- ---------- 3. One conversation ----------
-- Newest p_limit messages (oldest first) and every call, as JSON.
create or replace function public.admin_chat_thread(p_conversation_id uuid, p_log boolean default false, p_limit integer default 500)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations;
  v_customer text;
  v_technician text;
begin
  if not public.admin_can('chats.monitor') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select * into v_conv from public.conversations where id = p_conversation_id;
  if not found then return null; end if;

  select display_name into v_customer from public.profiles where id = v_conv.customer_id;
  select name into v_technician from public.technicians where id = v_conv.technician_id;

  if p_log then
    perform public.write_admin_audit('chat.viewed', v_customer || ' ↔ ' || v_technician,
      jsonb_build_object('conversation_id', v_conv.id, 'customer_id', v_conv.customer_id, 'technician_id', v_conv.technician_id));
  end if;

  return jsonb_build_object(
    'id', v_conv.id,
    'customer_id', v_conv.customer_id,
    'customer_name', v_customer,
    'technician_id', v_conv.technician_id,
    'technician_name', v_technician,
    'created_at', v_conv.created_at,
    'messages', coalesce((
      select jsonb_agg(to_jsonb(r) order by r.created_at)
      from (
        select x.id, x.sender_id,
               case when x.sender_id = v_conv.customer_id then 'customer' else 'technician' end as sender_role,
               x.message_type, x.body, x.storage_path, x.mime_type, x.file_size, x.duration_ms,
               x.lat, x.lng, x.created_at, x.read_at,
               (to_jsonb(x) ->> 'reply_to_id')::uuid as reply_to_id  -- column exists only after 0019
        from public.messages x
        where x.conversation_id = v_conv.id
        order by x.created_at desc
        limit greatest(1, least(coalesce(p_limit, 500), 2000))
      ) r
    ), '[]'::jsonb),
    'calls', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'caller_role', case when s.caller_id = v_conv.customer_id then 'customer' else 'technician' end,
        'call_type', s.call_type, 'status', s.status,
        'started_at', s.started_at, 'answered_at', s.answered_at, 'ended_at', s.ended_at, 'duration', s.duration
      ) order by s.started_at)
      from public.call_sessions s where s.conversation_id = v_conv.id
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_chat_conversations() from public, anon, authenticated;
revoke all on function public.admin_chat_thread(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.admin_chat_conversations() to authenticated;
grant execute on function public.admin_chat_thread(uuid, boolean, integer) to authenticated;

-- ---------- 4. Chat files ----------
drop policy if exists "chat files: admins read" on storage.objects;
create policy "chat files: admins read" on storage.objects for select to authenticated
  using (bucket_id in ('voice-messages','chat-media') and public.admin_can('chats.monitor'));

commit;

notify pgrst, 'reload schema';
