-- ─────────────────────────────────────────────────────────────
-- FixNear KH — accounts, chat, voice messages, voice/video calls
-- Run once in Supabase Dashboard → SQL Editor, AFTER 0001_init.sql.
-- Safe to re-run. Does not change technicians, reviews or jobs.
--
-- Same rule as 0001: the browser never writes to tables directly. Every
-- write goes through a SECURITY DEFINER function that checks auth.uid().
--
-- Realtime topics (all private):
--   user:<uid>      database → that user only (messages, reads, call status)
--   call:<call id>  WebRTC signaling between the two people on an active call
--   presence:<uid>  that user's online status, readable by their contacts
-- ─────────────────────────────────────────────────────────────

-- ---------- Accounts ----------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 80),
  avatar_url    text,
  -- Set only by link_technician_account(); never by the user.
  technician_id text unique references public.technicians(id) on delete set null,
  created_at    timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(nullif(left(trim(new.raw_user_meta_data ->> 'display_name'), 80), ''), 'FixNear user'))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Accounts that existed before this migration.
insert into public.profiles (id, display_name)
select id, coalesce(nullif(left(trim(raw_user_meta_data ->> 'display_name'), 80), ''), 'FixNear user') from auth.users
on conflict (id) do nothing;

-- Admin only (SQL Editor):  select public.link_technician_account('someone@example.com', 't1');
create or replace function public.link_technician_account(p_email text, p_technician_id text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then raise exception 'No account with that email'; end if;
  update public.profiles set technician_id = null where technician_id = p_technician_id and id <> v_uid;
  update public.profiles set technician_id = p_technician_id where id = v_uid;
  return 'Linked ' || p_email || ' to technician ' || p_technician_id;
end;
$$;

-- ---------- Conversations (one per customer + technician) ----------
create table if not exists public.conversations (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references public.profiles(id) on delete cascade,
  technician_id    text not null references public.technicians(id) on delete cascade,
  -- Null until the first message or call, so opening a chat doesn't notify anyone.
  last_activity_at timestamptz,
  created_at       timestamptz not null default now(),
  unique (customer_id, technician_id)
);
create index if not exists conversations_technician_idx on public.conversations(technician_id, last_activity_at desc);

-- ---------- Messages ----------
create table if not exists public.messages (
  id              uuid primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  message_type    text not null check (message_type in ('text','image','video','location','voice')),
  body            text check (char_length(body) between 1 and 4000),
  storage_path    text unique,
  mime_type       text,
  file_size       bigint,
  duration_ms     integer check (duration_ms between 1 and 305000),
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  constraint messages_shape check (
    case message_type
      when 'text'     then body is not null and storage_path is null
      when 'location' then lat is not null and lng is not null and storage_path is null
      when 'voice'    then storage_path is not null and duration_ms is not null
      else storage_path is not null
    end
  )
);
create index if not exists messages_conversation_idx on public.messages(conversation_id, created_at desc);
create index if not exists messages_unread_idx on public.messages(conversation_id) where read_at is null;

-- ---------- Calls ----------
create table if not exists public.call_sessions (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  caller_id       uuid not null references public.profiles(id) on delete cascade,
  receiver_id     uuid not null references public.profiles(id) on delete cascade,
  call_type       text not null check (call_type in ('voice','video')),
  status          text not null default 'initiated'
    check (status in ('initiated','ringing','accepted','rejected','missed','cancelled','ended','failed')),
  started_at      timestamptz not null default now(),
  answered_at     timestamptz,
  ended_at        timestamptz,
  duration        integer check (duration >= 0), -- seconds
  heartbeat_at    timestamptz not null default now(), -- lets a crashed call expire
  seen_at         timestamptz, -- receiver has seen this missed call
  created_at      timestamptz not null default now(),
  check (caller_id <> receiver_id)
);
create index if not exists call_sessions_caller_idx on public.call_sessions(caller_id, created_at desc);
create index if not exists call_sessions_receiver_idx on public.call_sessions(receiver_id, created_at desc);
create index if not exists call_sessions_active_idx on public.call_sessions(status) where status in ('initiated','ringing','accepted');

-- ---------- Authorization helpers ----------
-- Takes text so Storage and Realtime policies can pass untrusted path parts.
create or replace function public.is_conversation_participant(p_conversation_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id::text = p_conversation_id
      and (c.customer_id = (select auth.uid())
        or c.technician_id = (select technician_id from public.profiles where id = (select auth.uid())))
  );
$$;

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
    else false
  end;
$$;

-- ---------- Row Level Security: participants read, nobody writes directly ----------
alter table public.profiles      enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
alter table public.call_sessions enable row level security;

revoke all on public.profiles, public.conversations, public.messages, public.call_sessions from anon, authenticated;
grant select on public.profiles, public.conversations, public.messages, public.call_sessions to authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "participants read conversations" on public.conversations;
create policy "participants read conversations" on public.conversations for select to authenticated
  using (public.is_conversation_participant(id::text));
drop policy if exists "participants read messages" on public.messages;
create policy "participants read messages" on public.messages for select to authenticated
  using (public.is_conversation_participant(conversation_id::text));
drop policy if exists "participants read calls" on public.call_sessions;
create policy "participants read calls" on public.call_sessions for select to authenticated
  using ((select auth.uid()) in (caller_id, receiver_id));

-- ---------- Realtime authorization ----------
drop policy if exists "fixnear read topics" on realtime.messages;
create policy "fixnear read topics" on realtime.messages for select to authenticated
  using (extension in ('broadcast','presence') and public.can_access_topic((select realtime.topic()), false));
drop policy if exists "fixnear write topics" on realtime.messages;
create policy "fixnear write topics" on realtime.messages for insert to authenticated
  with check (extension in ('broadcast','presence') and public.can_access_topic((select realtime.topic()), true));

-- ---------- Storage: two private buckets ----------
-- Object path: <conversation id>/<sender id>/<message id>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('voice-messages', 'voice-messages', false, 10485760,
    array['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/aac']),
  ('chat-media', 'chat-media', false, 26214400,
    array['image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif',
          'video/mp4','video/webm','video/quicktime','video/3gpp'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat files: participants read" on storage.objects;
create policy "chat files: participants read" on storage.objects for select to authenticated
  using (bucket_id in ('voice-messages','chat-media')
    and public.is_conversation_participant((storage.foldername(name))[1]));
drop policy if exists "chat files: participants upload" on storage.objects;
create policy "chat files: participants upload" on storage.objects for insert to authenticated
  with check (bucket_id in ('voice-messages','chat-media')
    and public.is_conversation_participant((storage.foldername(name))[1])
    and (storage.foldername(name))[2] = (select auth.uid())::text);

-- ---------- Internal helpers (not callable from the browser) ----------
create or replace function public.notify_user(p_user uuid, p_event text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is not null then
    perform realtime.send(p_payload, p_event, 'user:' || p_user::text, true);
  end if;
end;
$$;

-- The other person in a conversation, or null when the technician has no account yet.
create or replace function public.conversation_peer(p_conversation_id uuid, p_user uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select case when c.customer_id = p_user then tech.id else c.customer_id end
  from public.conversations c
  left join public.profiles tech on tech.technician_id = c.technician_id
  where c.id = p_conversation_id;
$$;

create or replace function public.person_json(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', coalesce(t.name, p.display_name), 'avatar_url', coalesce(t.photo_url, p.avatar_url))
  from public.profiles p left join public.technicians t on t.id = p.technician_id
  where p.id = p_user;
$$;

create or replace function public.call_json(c public.call_sessions)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(c) || jsonb_build_object('caller', public.person_json(c.caller_id), 'receiver', public.person_json(c.receiver_id));
$$;

create or replace function public.on_call_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return null; end if;
  perform public.notify_user(new.receiver_id, 'call', public.call_json(new));
  perform public.notify_user(new.caller_id, 'call', public.call_json(new));
  return null;
end;
$$;
drop trigger if exists call_sessions_notify on public.call_sessions;
create trigger call_sessions_notify after insert or update on public.call_sessions
  for each row execute function public.on_call_changed();

-- Closes calls left open by a crash, a dead battery or a lost network.
create or replace function public.expire_stale_calls(p_user uuid)
returns void language sql security definer set search_path = '' as $$
  update public.call_sessions set
    status   = case when status = 'accepted' then 'ended' else 'missed' end,
    ended_at = case when status = 'accepted' then heartbeat_at else now() end,
    duration = case when status = 'accepted' then greatest(0, extract(epoch from heartbeat_at - answered_at))::int end
  where p_user in (caller_id, receiver_id)
    and ((status in ('initiated','ringing') and started_at < now() - interval '60 seconds')
      or (status = 'accepted' and heartbeat_at < now() - interval '60 seconds'));
$$;

-- ---------- Chat functions ----------
-- Customer opens a chat with a technician.
create or replace function public.start_conversation(p_technician_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = v_uid and technician_id = p_technician_id) then
    raise exception 'You cannot message yourself' using errcode = '22023';
  end if;
  if not exists (select 1 from public.technicians where id = p_technician_id) then
    raise exception 'Technician not found' using errcode = 'P0002';
  end if;
  insert into public.conversations (customer_id, technician_id) values (v_uid, p_technician_id)
  on conflict (customer_id, technician_id) do nothing;
  select id into v_id from public.conversations where customer_id = v_uid and technician_id = p_technician_id;
  return v_id;
end;
$$;

-- Conversation list. p_include keeps a just-opened, still empty chat visible.
create or replace function public.my_conversations(p_include uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (select id, technician_id from public.profiles where id = auth.uid())
  select coalesce(jsonb_agg(x.item order by x.at desc), '[]'::jsonb) from (
    select coalesce(c.last_activity_at, c.created_at) as at, jsonb_build_object(
      'id', c.id,
      'peer_user_id', case when c.customer_id = me.id then tech.id else c.customer_id end,
      'peer_role', case when c.customer_id = me.id then 'technician' else 'customer' end,
      'peer_name', case when c.customer_id = me.id then t.name else cust.display_name end,
      'peer_avatar', case when c.customer_id = me.id then coalesce(t.photo_url, tech.avatar_url) else cust.avatar_url end,
      'technician_id', c.technician_id,
      'verified', t.verified,
      'work_status', t.work_status,
      'unread', (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id <> me.id and m.read_at is null),
      'last_message', (select to_jsonb(m) from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1)
    ) as item
    from me
    join public.conversations c on c.customer_id = me.id or c.technician_id = me.technician_id
    join public.technicians t on t.id = c.technician_id
    join public.profiles cust on cust.id = c.customer_id
    left join public.profiles tech on tech.technician_id = c.technician_id
    where c.last_activity_at is not null or c.id = p_include
    order by 1 desc limit 200
  ) x;
$$;

-- p_id is generated by the sender, so a retry never creates a second message.
create or replace function public.send_message(
  p_id              uuid,
  p_conversation_id uuid,
  p_type            text,
  p_body            text default null,
  p_storage_path    text default null,
  p_duration_ms     integer default null,
  p_lat             double precision default null,
  p_lng             double precision default null
) returns public.messages
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_msg  public.messages;
  v_meta jsonb;
begin
  if v_uid is null or not public.is_conversation_participant(p_conversation_id::text) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_msg from public.messages where id = p_id;
  if found then
    if v_msg.sender_id <> v_uid or v_msg.conversation_id <> p_conversation_id then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    return v_msg;
  end if;

  if p_type in ('voice','image','video') then
    -- Size and type come from Storage, not from the sender.
    if p_storage_path is null or p_storage_path not like p_conversation_id || '/' || v_uid || '/' || p_id || '.%' then
      raise exception 'Invalid file path' using errcode = '22023';
    end if;
    select metadata into v_meta from storage.objects
    where bucket_id = case when p_type = 'voice' then 'voice-messages' else 'chat-media' end and name = p_storage_path;
    if not found then raise exception 'File was not uploaded' using errcode = 'P0002'; end if;
    if p_type <> 'voice' and (v_meta ->> 'mimetype') not like p_type || '/%' then
      raise exception 'File type does not match' using errcode = '22023';
    end if;
  end if;

  insert into public.messages (id, conversation_id, sender_id, message_type, body, storage_path, mime_type, file_size, duration_ms, lat, lng)
  values (p_id, p_conversation_id, v_uid, p_type,
          case when p_type = 'text' then nullif(trim(p_body), '') end,
          case when v_meta is not null then p_storage_path end,
          v_meta ->> 'mimetype', (v_meta ->> 'size')::bigint,
          case when p_type = 'voice' then p_duration_ms end,
          case when p_type = 'location' then p_lat end, case when p_type = 'location' then p_lng end)
  on conflict (id) do nothing
  returning * into v_msg;
  if v_msg.id is null then -- a parallel retry won
    select * into v_msg from public.messages where id = p_id and sender_id = v_uid;
    return v_msg;
  end if;

  update public.conversations set last_activity_at = now() where id = p_conversation_id;
  -- Ids only: Realtime payloads are size-limited; the client fetches the row under RLS.
  perform public.notify_user(public.conversation_peer(p_conversation_id, v_uid), 'message',
    jsonb_build_object('id', v_msg.id, 'conversation_id', p_conversation_id));
  -- The sender's other tabs and devices.
  perform public.notify_user(v_uid, 'message', jsonb_build_object('id', v_msg.id, 'conversation_id', p_conversation_id));
  return v_msg;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_conversation_participant(p_conversation_id::text) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.messages set read_at = now()
  where conversation_id = p_conversation_id and sender_id <> v_uid and read_at is null;
  if found then
    perform public.notify_user(public.conversation_peer(p_conversation_id, v_uid), 'read',
      jsonb_build_object('conversation_id', p_conversation_id, 'reader_id', v_uid, 'read_at', now()));
    perform public.notify_user(v_uid, 'read',
      jsonb_build_object('conversation_id', p_conversation_id, 'reader_id', v_uid, 'read_at', now()));
  end if;
end;
$$;

-- ---------- Call functions ----------
create or replace function public.start_call(p_conversation_id uuid, p_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_peer uuid;
  v_busy boolean;
  v_call public.call_sessions;
begin
  if v_uid is null or not public.is_conversation_participant(p_conversation_id::text) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  v_peer := public.conversation_peer(p_conversation_id, v_uid);
  if v_peer is null then raise exception 'peer_unavailable' using errcode = 'P0001'; end if;

  -- Lock both people in a fixed order: two calls at the same moment can't both succeed.
  perform pg_advisory_xact_lock(hashtextextended(least(v_uid, v_peer)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(greatest(v_uid, v_peer)::text, 0));
  perform public.expire_stale_calls(v_uid);
  perform public.expire_stale_calls(v_peer);

  if exists (select 1 from public.call_sessions where v_uid in (caller_id, receiver_id) and status in ('initiated','ringing','accepted')) then
    raise exception 'already_in_call' using errcode = 'P0001';
  end if;
  if (select count(*) from public.call_sessions where caller_id = v_uid and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'too_many_calls' using errcode = 'P0001';
  end if;

  -- Busy: recorded straight away as a missed call for the other person.
  v_busy := exists (select 1 from public.call_sessions where v_peer in (caller_id, receiver_id) and status in ('initiated','ringing','accepted'));
  insert into public.call_sessions (conversation_id, caller_id, receiver_id, call_type, status, ended_at)
  values (p_conversation_id, v_uid, v_peer, p_type, case when v_busy then 'missed' else 'initiated' end, case when v_busy then now() end)
  returning * into v_call;
  update public.conversations set last_activity_at = now() where id = p_conversation_id;
  return public.call_json(v_call);
end;
$$;

-- Actions: ring, accept (receiver) · hangup, timeout, fail (either side).
-- Repeating an action on a finished call returns it unchanged.
create or replace function public.update_call(p_call_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_call    public.call_sessions;
  v_pending boolean;
  v_to      text;
begin
  select * into v_call from public.call_sessions where id = p_call_id for update;
  if not found or v_uid is null or v_uid not in (v_call.caller_id, v_call.receiver_id) then
    raise exception 'Call not found' using errcode = 'P0002';
  end if;
  v_pending := v_call.status in ('initiated','ringing');

  case p_action
    when 'ring' then
      if v_call.status = 'initiated' and v_uid = v_call.receiver_id then v_to := 'ringing'; end if;
    when 'accept' then
      if not v_pending or v_uid <> v_call.receiver_id or v_call.started_at < now() - interval '60 seconds' then
        raise exception 'call_not_available' using errcode = 'P0001';
      end if;
      v_to := 'accepted';
    when 'hangup' then
      if v_pending then v_to := case when v_uid = v_call.caller_id then 'cancelled' else 'rejected' end;
      elsif v_call.status = 'accepted' then v_to := 'ended'; end if;
    when 'timeout' then
      if v_pending and v_call.started_at < now() - interval '40 seconds' then v_to := 'missed'; end if;
    when 'fail' then
      if v_call.status = 'accepted' or (v_pending and v_uid = v_call.caller_id) then v_to := 'failed'; end if;
    else raise exception 'Unknown action' using errcode = '22023';
  end case;

  if v_to is not null then
    update public.call_sessions set
      status       = v_to,
      answered_at  = case when v_to = 'accepted' then now() else answered_at end,
      heartbeat_at = now(),
      ended_at     = case when v_to in ('ringing','accepted') then null else now() end,
      duration     = case when v_to = 'ended' then greatest(0, extract(epoch from now() - answered_at))::int end
    where id = p_call_id returning * into v_call;
  end if;
  return public.call_json(v_call);
end;
$$;

-- Keeps an answered call alive and returns its current state, in case an event was missed.
create or replace function public.call_heartbeat(p_call_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_call public.call_sessions;
begin
  update public.call_sessions set heartbeat_at = now()
  where id = p_call_id and auth.uid() in (caller_id, receiver_id) and status = 'accepted';
  select * into v_call from public.call_sessions where id = p_call_id and auth.uid() in (caller_id, receiver_id);
  if not found then return null; end if;
  return public.call_json(v_call);
end;
$$;

-- Own history, newest first.
create or replace function public.my_calls(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public.expire_stale_calls(auth.uid());
  return (
    select coalesce(jsonb_agg(public.call_json(c) order by c.created_at desc), '[]'::jsonb)
    from (select * from public.call_sessions where auth.uid() in (caller_id, receiver_id)
          order by created_at desc limit least(greatest(p_limit, 1), 100)) c
  );
end;
$$;

-- Unread messages, unseen missed calls, and a call ringing right now (after a page load).
create or replace function public.my_inbox_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  perform public.expire_stale_calls(v_uid);
  return jsonb_build_object(
    'unread', (
      select count(*) from public.conversations c
      join public.messages m on m.conversation_id = c.id and m.read_at is null and m.sender_id <> v_uid
      where c.customer_id = v_uid or c.technician_id = (select technician_id from public.profiles where id = v_uid)),
    'missed', (select count(*) from public.call_sessions where receiver_id = v_uid and seen_at is null and status in ('missed','cancelled')),
    'incoming', (select public.call_json(s) from public.call_sessions s
      where s.receiver_id = v_uid and s.status in ('initiated','ringing') order by s.created_at desc limit 1));
end;
$$;

create or replace function public.mark_calls_seen()
returns void language sql security definer set search_path = '' as $$
  update public.call_sessions set seen_at = now()
  where receiver_id = auth.uid() and seen_at is null and status in ('missed','cancelled');
$$;

-- ---------- Function permissions ----------
-- Supabase grants new functions to anon and authenticated by default: take that back first.
revoke all on function
  public.handle_new_user(), public.link_technician_account(text, text), public.notify_user(uuid, text, jsonb),
  public.conversation_peer(uuid, uuid), public.person_json(uuid), public.call_json(public.call_sessions),
  public.on_call_changed(), public.expire_stale_calls(uuid),
  public.is_conversation_participant(text), public.can_access_topic(text, boolean),
  public.start_conversation(text), public.my_conversations(uuid),
  public.send_message(uuid, uuid, text, text, text, integer, double precision, double precision),
  public.mark_conversation_read(uuid), public.start_call(uuid, text), public.update_call(uuid, text),
  public.call_heartbeat(uuid), public.my_calls(integer), public.my_inbox_status(), public.mark_calls_seen()
from public, anon, authenticated;

grant execute on function
  public.is_conversation_participant(text), public.can_access_topic(text, boolean),
  public.start_conversation(text), public.my_conversations(uuid),
  public.send_message(uuid, uuid, text, text, text, integer, double precision, double precision),
  public.mark_conversation_read(uuid), public.start_call(uuid, text), public.update_call(uuid, text),
  public.call_heartbeat(uuid), public.my_calls(integer), public.my_inbox_status(), public.mark_calls_seen()
to authenticated;

notify pgrst, 'reload schema';
