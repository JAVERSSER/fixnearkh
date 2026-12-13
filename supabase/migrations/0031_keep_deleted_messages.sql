-- ─────────────────────────────────────────────────────────────
-- FixNear KH — keep deleted chat messages for admins
-- Run in Supabase Dashboard → SQL Editor after 0029. Safe to re-run.
-- Works with or without 0019 (message replies): reply_to_id is read only if it exists.
--
-- Customers and technicians still delete a message "for both people": it
-- disappears from their chat exactly as before. Behind the scenes:
--
-- • public.deleted_messages  a copy of every deleted message, made by a
--     trigger on public.messages. No one but admins with chats.monitor can
--     read it (through admin_chat_thread); nobody can change it.
-- • Files (photos, videos, voice) of deleted messages are kept in Storage.
--     Senders can no longer remove chat files, and the two people in the
--     chat can no longer open a deleted message's file.
-- • admin_chat_conversations() / admin_chat_thread() include deleted
--     messages, marked with deleted_at.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Archive ----------
-- No foreign keys: the copy must survive the conversation or account being removed.
create table if not exists public.deleted_messages (
  id              uuid primary key,
  conversation_id uuid not null,
  sender_id       uuid not null,
  message_type    text not null,
  body            text,
  storage_path    text,
  mime_type       text,
  file_size       bigint,
  duration_ms     integer,
  lat             double precision,
  lng             double precision,
  reply_to_id     uuid,
  created_at      timestamptz not null,
  read_at         timestamptz,
  deleted_at      timestamptz not null default now(),
  -- Who deleted it: the sender, or null when it went with the conversation/account.
  deleted_by      uuid
);
create index if not exists deleted_messages_conversation_idx on public.deleted_messages (conversation_id, created_at);
create index if not exists deleted_messages_storage_path_idx on public.deleted_messages (storage_path) where storage_path is not null;

alter table public.deleted_messages enable row level security;
revoke all on public.deleted_messages from public, anon, authenticated;

create or replace function public.archive_deleted_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.deleted_messages (id, conversation_id, sender_id, message_type, body, storage_path, mime_type, file_size,
                                       duration_ms, lat, lng, reply_to_id, created_at, read_at, deleted_by)
  values (old.id, old.conversation_id, old.sender_id, old.message_type, old.body, old.storage_path, old.mime_type, old.file_size,
          old.duration_ms, old.lat, old.lng, (to_jsonb(old) ->> 'reply_to_id')::uuid, old.created_at, old.read_at, auth.uid())
  on conflict (id) do nothing;
  return old;
end;
$$;
revoke all on function public.archive_deleted_message() from public, anon, authenticated;

drop trigger if exists messages_archive_on_delete on public.messages;
create trigger messages_archive_on_delete after delete on public.messages
  for each row execute function public.archive_deleted_message();

-- ---------- 2. Keep the files ----------
drop policy if exists "chat files: sender deletes" on storage.objects;

-- deleted_messages is closed to users, so the policy asks through this function.
create or replace function public.is_deleted_chat_file(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deleted_messages where storage_path = p_path);
$$;
revoke all on function public.is_deleted_chat_file(text) from public, anon;
grant execute on function public.is_deleted_chat_file(text) to authenticated;

drop policy if exists "chat files: participants read" on storage.objects;
create policy "chat files: participants read" on storage.objects for select to authenticated
  using (bucket_id in ('voice-messages','chat-media')
    and public.is_conversation_participant((storage.foldername(name))[1])
    and not public.is_deleted_chat_file(name));

-- ---------- 3. Admin views, now with deleted messages ----------
-- The returned columns change, so the old function goes first.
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
  deleted_count     bigint,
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
    c.id, c.customer_id, cp.display_name, cp.avatar_url, c.technician_id, t.name, t.photo_url, c.created_at, c.last_activity_at,
    coalesce(m.total, 0) + coalesce(d.total, 0),
    coalesce(m.media, 0) + coalesce(d.media, 0),
    coalesce(m.unread, 0),
    coalesce(d.total, 0),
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
           count(*) filter (where x.message_type in ('image','video','voice')) as media
    from public.deleted_messages x where x.conversation_id = c.id
  ) d on true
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
  where c.last_activity_at is not null
  order by c.last_activity_at desc;
end;
$$;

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
        select a.*,
               case when a.sender_id = v_conv.customer_id then 'customer' else 'technician' end as sender_role
        from (
          select x.id, x.sender_id, x.message_type, x.body, x.storage_path, x.mime_type, x.file_size, x.duration_ms,
                 x.lat, x.lng, x.created_at, x.read_at, (to_jsonb(x) ->> 'reply_to_id')::uuid as reply_to_id, null::timestamptz as deleted_at
          from public.messages x where x.conversation_id = v_conv.id
          union all
          select d.id, d.sender_id, d.message_type, d.body, d.storage_path, d.mime_type, d.file_size, d.duration_ms,
                 d.lat, d.lng, d.created_at, d.read_at, d.reply_to_id, d.deleted_at
          from public.deleted_messages d where d.conversation_id = v_conv.id
        ) a
        order by a.created_at desc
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

commit;

notify pgrst, 'reload schema';
