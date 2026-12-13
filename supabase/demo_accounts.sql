-- ─────────────────────────────────────────────────────────────
-- FixNear KH — demo accounts for testing (NOT for production)
-- Run in Supabase Dashboard → SQL Editor AFTER 0001_init.sql,
-- seed.sql and migrations 0002–0006.
--
-- Safe to re-run: it deletes the demo accounts and every demo row,
-- then creates them again with dates relative to now().
--
-- Every account uses the password:  FixNear#Demo2026
--
--   Customer app   (:3000)  demo.customer@fixnear.test   Chantha Sok
--   Customer app   (:3000)  demo.customer2@fixnear.test  Rachana Lim
--   Technician app (:3001)  demo.tech@fixnear.test       → technician t1 (Sok Dara)
--   Customer app / calls    demo.tech2@fixnear.test      → technician t2 (Chan Vibol)
--
-- The technician app manages technician t1 and the customer app shows
-- customer "c1"'s jobs (see apps/*/lib/data.ts), so the demo jobs below
-- use those ids. Linking demo.tech to t1 UNLINKS any other account that
-- was linked to t1 (same for t2).
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- Check the required migrations ran ----------
do $$
begin
  if to_regclass('public.jobs') is null then
    raise exception 'Run supabase/migrations/0001_init.sql and supabase/seed.sql first.';
  end if;
  if to_regclass('public.profiles') is null or to_regprocedure('public.link_technician_account(text,text)') is null then
    raise exception 'Run supabase/migrations/0002_communication.sql first (accounts, chat, calls), then run this file again.';
  end if;
  if not exists (select 1 from public.technicians where id in ('t1','t2','t5') having count(*) = 3) then
    raise exception 'Technicians t1/t2/t5 are missing. Run supabase/seed.sql first.';
  end if;
end $$;

-- ---------- 0. Clean up a previous run ----------
-- Cascades to auth.identities, profiles, conversations, messages, call_sessions.
delete from auth.users where id in (
  'd3e00000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000002',
  'd3e00000-0000-4000-8000-000000000011', 'd3e00000-0000-4000-8000-000000000012');
delete from auth.users where lower(email) in (
  'demo.customer@fixnear.test', 'demo.customer2@fixnear.test', 'demo.tech@fixnear.test', 'demo.tech2@fixnear.test');
delete from public.jobs where id like 'demo-%'; -- cascades to job_status_history

-- ---------- 1. Auth accounts (email already confirmed) ----------
with u(id, email, name) as (values
  ('d3e00000-0000-4000-8000-000000000001'::uuid, 'demo.customer@fixnear.test',  'Chantha Sok'),
  ('d3e00000-0000-4000-8000-000000000002'::uuid, 'demo.customer2@fixnear.test', 'Rachana Lim'),
  ('d3e00000-0000-4000-8000-000000000011'::uuid, 'demo.tech@fixnear.test',      'Sok Dara'),
  ('d3e00000-0000-4000-8000-000000000012'::uuid, 'demo.tech2@fixnear.test',     'Chan Vibol')
)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt('FixNear#Demo2026', extensions.gen_salt('bf')), now() - interval '30 days',
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', name, 'email_verified', true),
       now() - interval '30 days', now(),
       '', '', '', '', '', '', '', ''
from u;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
       now(), now() - interval '30 days', now()
from auth.users u
where u.id in ('d3e00000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000002',
               'd3e00000-0000-4000-8000-000000000011', 'd3e00000-0000-4000-8000-000000000012');

-- The on_auth_user_created trigger made the profiles; make sure (e.g. if it was disabled).
insert into public.profiles (id, display_name, created_at)
select id, raw_user_meta_data ->> 'display_name', created_at from auth.users
where id in ('d3e00000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000002',
             'd3e00000-0000-4000-8000-000000000011', 'd3e00000-0000-4000-8000-000000000012')
on conflict (id) do update set display_name = excluded.display_name;

select public.link_technician_account('demo.tech@fixnear.test',  't1');
select public.link_technician_account('demo.tech2@fixnear.test', 't2');

-- ---------- 2. Conversations, messages, call history ----------
insert into public.conversations (id, customer_id, technician_id, last_activity_at, created_at) values
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 't1', now() - interval '12 minutes', now() - interval '3 days'),
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000001', 't2', now() - interval '2 hours',    now() - interval '2 days'),
  ('d3e0c000-0000-4000-8000-000000000003', 'd3e00000-0000-4000-8000-000000000002', 't1', now() - interval '35 minutes', now() - interval '1 day');

-- (conversation, sender, type, body, lat, lng, sent, read)
insert into public.messages (id, conversation_id, sender_id, message_type, body, lat, lng, created_at, read_at)
select gen_random_uuid(), m.conv::uuid, m.sender::uuid, m.kind, m.body, m.lat, m.lng, now() - m.ago,
       case when m.is_read then now() - m.ago + interval '1 minute' end
from (values
  -- Chantha ↔ Sok Dara (t1): finished job, then a new request
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'text', 'Hello bong, my kitchen breaker trips every time I use the kettle and rice cooker together.', null::float8, null::float8, interval '3 days', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'text', 'Hi! That sounds like an overloaded circuit. I can come today after 3pm to check it.', null, null, interval '3 days' - interval '4 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'location', null, 11.5539, 104.9282, interval '3 days' - interval '6 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'text', 'Here is my location. House 18B, St. 294.', null, null, interval '3 days' - interval '7 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'text', 'Got it, see you at 3:30.', null, null, interval '3 days' - interval '9 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'text', 'All done — I added a separate 20A circuit for the kitchen. Total is $30.', null, null, interval '2 days 20 hours', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'text', 'Thank you, it works perfectly now!', null, null, interval '2 days 19 hours', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'text', 'Bong, the socket in my bedroom is sparking now. I just sent you a request.', null, null, interval '40 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'text', 'Please switch off that breaker and don''t use the socket. I can come tomorrow morning.', null, null, interval '15 minutes', false),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'text', 'Is 9:00 OK for you?', null, null, interval '12 minutes', false),
  -- Chantha ↔ Chan Vibol (t2): AC job in progress
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000001', 'text', 'Hi, my bedroom AC only blows warm air. Can you check it?', null, null, interval '2 days', true),
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000012', 'text', 'Sure. Probably needs cleaning and a gas top-up. Inspection is $10, gas refill around $25.', null, null, interval '2 days' - interval '10 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000001', 'text', 'OK, that''s fine.', null, null, interval '2 days' - interval '12 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000012', 'text', 'I''m working on it now, the filter was very dirty. About 30 more minutes.', null, null, interval '2 hours', true),
  -- Rachana ↔ Sok Dara (t1): new customer, technician has an unread message
  ('d3e0c000-0000-4000-8000-000000000003', 'd3e00000-0000-4000-8000-000000000002', 'text', 'Hello, do you install ceiling fans? I have 2 fans for my new condo in Toul Kork.', null, null, interval '1 day', true),
  ('d3e0c000-0000-4000-8000-000000000003', 'd3e00000-0000-4000-8000-000000000011', 'text', 'Yes, $8 per fan if the wiring is already there. When would you like?', null, null, interval '1 day' - interval '20 minutes', true),
  ('d3e0c000-0000-4000-8000-000000000003', 'd3e00000-0000-4000-8000-000000000002', 'text', 'Saturday morning would be best. Is that possible?', null, null, interval '35 minutes', false)
) as m(conv, sender, kind, body, lat, lng, ago, is_read);

-- Insert finished calls directly (the notify trigger only sends Realtime events, harmless here).
insert into public.call_sessions (conversation_id, caller_id, receiver_id, call_type, status, started_at, answered_at, ended_at, duration, heartbeat_at, seen_at, created_at)
select c.conv::uuid, c.caller::uuid, c.receiver::uuid, c.kind, c.status,
       now() - c.ago, case when c.dur is not null then now() - c.ago + interval '5 seconds' end,
       now() - c.ago + coalesce(make_interval(secs => c.dur + 5), interval '30 seconds'), c.dur,
       now() - c.ago, case when c.seen then now() - c.ago + interval '10 minutes' end, now() - c.ago
from (values
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'voice', 'ended',     interval '3 days' - interval '8 minutes', 192,  true),
  ('d3e0c000-0000-4000-8000-000000000001', 'd3e00000-0000-4000-8000-000000000011', 'd3e00000-0000-4000-8000-000000000001', 'video', 'ended',     interval '2 days 21 hours',             74,   true),
  ('d3e0c000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000012', 'd3e00000-0000-4000-8000-000000000001', 'voice', 'missed',    interval '2 hours 30 minutes',          null, false),
  ('d3e0c000-0000-4000-8000-000000000003', 'd3e00000-0000-4000-8000-000000000002', 'd3e00000-0000-4000-8000-000000000011', 'voice', 'cancelled', interval '50 minutes',                  null, false)
) as c(conv, caller, receiver, kind, status, ago, dur, seen);

-- ---------- 3. Jobs (customer app = "c1", technician app = "t1") ----------
insert into public.jobs (id, title, category, status, customer_id, customer_name, technician_id, district,
                         scheduled_for, preferred_time, amount, quote, cash_received, reject_reason, distance_km, description, notes,
                         created_at, updated_at)
values
  ('demo-1', 'Bedroom socket sparking', 'electrical', 'pending', 'c1', 'Chantha Sok', 't1', 'Chamkar Mon',
   date_trunc('day', now() + interval '1 day') + interval '2 hours', 'morning', null, null, false, null, 1.3,
   'The double socket next to my bed sparks when I plug in the phone charger. I switched it off at the breaker.', 'Gate code 1834. Call when you arrive.',
   now() - interval '40 minutes', now() - interval '40 minutes'),
  ('demo-2', 'Water heater circuit install', 'electrical', 'accepted', 'c1', 'Chantha Sok', 't1', 'Chamkar Mon',
   date_trunc('day', now() + interval '2 days') + interval '7 hours', 'afternoon', null, 25, false, null, 1.3,
   'New instant water heater in the bathroom needs its own circuit and breaker.', null,
   now() - interval '1 day', now() - interval '20 hours'),
  ('demo-3', 'Kitchen breaker keeps tripping', 'electrical', 'completed', 'c1', 'Chantha Sok', 't1', 'Chamkar Mon',
   now() - interval '3 days' + interval '6 hours', 'afternoon', 30, 30, true, null, 1.3,
   'Main breaker trips whenever the kettle and rice cooker run together.', null,
   now() - interval '3 days', now() - interval '2 days 20 hours'),
  ('demo-4', 'Bedroom AC blowing warm air', 'air-conditioning', 'working', 'c1', 'Chantha Sok', 't2', 'Chamkar Mon',
   now() - interval '3 hours', 'morning', null, 35, false, null, 0.8,
   'Inverter AC in the master bedroom only blows warm air since last week.', null,
   now() - interval '2 days', now() - interval '2 hours'),
  ('demo-5', 'Wi-Fi drops on second floor', 'networking', 'cancelled', 'c1', 'Chantha Sok', 't5', 'Chamkar Mon',
   now() - interval '6 days', 'evening', null, null, false, 'Customer fixed it by restarting the router', 2.0,
   'Signal is very weak upstairs, video calls keep disconnecting.', null,
   now() - interval '7 days', now() - interval '6 days'),
  -- Other customers on Sok Dara's (t1) board
  ('demo-6', 'Install 2 ceiling fans', 'electrical', 'pending', 'cu-demo-2', 'Rachana Lim', 't1', 'Toul Kork',
   date_trunc('day', now() + interval '4 days') + interval '2 hours', 'morning', null, null, false, null, 3.6,
   'Two new ceiling fans for the condo, wiring points already exist.', null,
   now() - interval '30 minutes', now() - interval '30 minutes'),
  ('demo-7', 'Shop signage lights not turning on', 'electrical', 'on_the_way', 'cu-demo-3', 'Vannak Heng', 't1', 'Daun Penh',
   now() + interval '20 minutes', 'asap', null, 20, false, null, 0.7,
   'LED sign above the cafe stopped working after the storm last night.', null,
   now() - interval '2 hours', now() - interval '10 minutes'),
  ('demo-8', 'Replace fuse box', 'electrical', 'awaiting_confirmation', 'cu-demo-4', 'Sreymom Kong', 't1', 'Boeng Keng Kang',
   now() - interval '1 day', 'morning', 55, 50, false, null, 1.9,
   'Old ceramic fuse box, want a modern breaker panel.', null,
   now() - interval '2 days', now() - interval '20 hours'),
  ('demo-9', 'Outdoor security light', 'general-maintenance', 'completed', 'cu-demo-5', 'Dara Chhun', 't1', 'Sen Sok',
   now() - interval '5 days', 'evening', 18, 18, true, null, 6.4,
   'Install a motion-sensor light above the gate.', null,
   now() - interval '6 days', now() - interval '5 days');

-- Exact addresses are private (0006_private_job_address.sql): only the
-- assigned technician can read them, after accepting.
insert into public.job_addresses (job_id, address) values
  ('demo-1', 'St. 294, House 18B'),
  ('demo-2', 'St. 294, House 18B'),
  ('demo-3', 'St. 294, House 18B'),
  ('demo-4', 'St. 294, House 18B'),
  ('demo-5', 'St. 294, House 18B'),
  ('demo-6', 'Borey Peng Huoth, Unit 7C'),
  ('demo-7', 'Preah Sisowath Quay, #112'),
  ('demo-8', 'St. 51, House 22'),
  ('demo-9', 'Borey Chankiri, St. 11');

-- Status history, in order, so job timelines look real.
insert into public.job_status_history (job_id, from_status, to_status, created_at)
select j.id, h.from_status, h.to_status, j.created_at + h.step * (j.updated_at - j.created_at) / greatest(h.total, 1)
from public.jobs j
join (values
  ('demo-1', 0, 0, null, 'pending'),
  ('demo-2', 0, 1, null, 'pending'), ('demo-2', 1, 1, 'pending', 'accepted'),
  ('demo-3', 0, 6, null, 'pending'), ('demo-3', 1, 6, 'pending', 'accepted'), ('demo-3', 2, 6, 'accepted', 'on_the_way'),
  ('demo-3', 3, 6, 'on_the_way', 'arrived'), ('demo-3', 4, 6, 'arrived', 'working'),
  ('demo-3', 5, 6, 'working', 'awaiting_confirmation'), ('demo-3', 6, 6, 'awaiting_confirmation', 'completed'),
  ('demo-4', 0, 4, null, 'pending'), ('demo-4', 1, 4, 'pending', 'accepted'), ('demo-4', 2, 4, 'accepted', 'on_the_way'),
  ('demo-4', 3, 4, 'on_the_way', 'arrived'), ('demo-4', 4, 4, 'arrived', 'working'),
  ('demo-5', 0, 2, null, 'pending'), ('demo-5', 1, 2, 'pending', 'accepted'), ('demo-5', 2, 2, 'accepted', 'cancelled'),
  ('demo-6', 0, 0, null, 'pending'),
  ('demo-7', 0, 2, null, 'pending'), ('demo-7', 1, 2, 'pending', 'accepted'), ('demo-7', 2, 2, 'accepted', 'on_the_way'),
  ('demo-8', 0, 5, null, 'pending'), ('demo-8', 1, 5, 'pending', 'accepted'), ('demo-8', 2, 5, 'accepted', 'on_the_way'),
  ('demo-8', 3, 5, 'on_the_way', 'arrived'), ('demo-8', 4, 5, 'arrived', 'working'), ('demo-8', 5, 5, 'working', 'awaiting_confirmation'),
  ('demo-9', 0, 6, null, 'pending'), ('demo-9', 1, 6, 'pending', 'accepted'), ('demo-9', 2, 6, 'accepted', 'on_the_way'),
  ('demo-9', 3, 6, 'on_the_way', 'arrived'), ('demo-9', 4, 6, 'arrived', 'working'),
  ('demo-9', 5, 6, 'working', 'awaiting_confirmation'), ('demo-9', 6, 6, 'awaiting_confirmation', 'completed')
) as h(job_id, step, total, from_status, to_status) on h.job_id = j.id;

commit;

-- Check: should list 4 accounts, two of them linked to t1 / t2.
select u.email, p.display_name, p.technician_id, u.email_confirmed_at is not null as confirmed
from auth.users u join public.profiles p on p.id = u.id
where u.email like 'demo.%@fixnear.test' order by u.email;
