-- ─────────────────────────────────────────────────────────────
-- FixNear KH — more demo customers + the customer app's demo login list
-- (NOT for production). Run in Supabase Dashboard → SQL Editor AFTER
-- seed.sql and 0002_communication.sql. Safe to re-run.
--
-- 1. Creates 8 confirmed customers  demo.customer3@ … demo.customer10@fixnear.test
--    (demo.customer@ and demo.customer2@ come from demo_accounts.sql).
-- 2. Adds demo_customer_logins(): the list the customer app's sign-in shows
--    when NEXT_PUBLIC_DEMO_LOGIN=true. It returns ONLY demo.customer*@fixnear.test
--    accounts (name, photo, district, number of chats), never real users.
--
-- Password for every account:  FixNear#Demo2026   (customer app, :3000)
-- ─────────────────────────────────────────────────────────────

begin;

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Run supabase/migrations/0002_communication.sql first (accounts, chat, calls).';
  end if;
end $$;

-- ---------- 1. Accounts ----------
-- Cascades to identities, profiles and their chats.
delete from auth.users where id in (
  'd3e00000-0000-4000-8000-000000000031', 'd3e00000-0000-4000-8000-000000000032',
  'd3e00000-0000-4000-8000-000000000033', 'd3e00000-0000-4000-8000-000000000034',
  'd3e00000-0000-4000-8000-000000000035', 'd3e00000-0000-4000-8000-000000000036',
  'd3e00000-0000-4000-8000-000000000037', 'd3e00000-0000-4000-8000-000000000038');
delete from auth.users where lower(email) in (
  'demo.customer3@fixnear.test', 'demo.customer4@fixnear.test', 'demo.customer5@fixnear.test', 'demo.customer6@fixnear.test',
  'demo.customer7@fixnear.test', 'demo.customer8@fixnear.test', 'demo.customer9@fixnear.test', 'demo.customer10@fixnear.test');

create temporary table demo_new_customers (id uuid, email text, name text, district text, joined interval) on commit drop;
insert into demo_new_customers values
  ('d3e00000-0000-4000-8000-000000000031', 'demo.customer3@fixnear.test',  'Sophea Chan',  'Toul Kork',       interval '90 days'),
  ('d3e00000-0000-4000-8000-000000000032', 'demo.customer4@fixnear.test',  'Vuthy Sar',    'Daun Penh',       interval '60 days'),
  ('d3e00000-0000-4000-8000-000000000033', 'demo.customer5@fixnear.test',  'Bopha Nhem',   'Sen Sok',         interval '45 days'),
  ('d3e00000-0000-4000-8000-000000000034', 'demo.customer6@fixnear.test',  'Kosal Mao',    'Boeng Keng Kang', interval '30 days'),
  ('d3e00000-0000-4000-8000-000000000035', 'demo.customer7@fixnear.test',  'Malis Keo',    'Chamkar Mon',     interval '21 days'),
  ('d3e00000-0000-4000-8000-000000000036', 'demo.customer8@fixnear.test',  'Piseth Ouk',   'Mean Chey',       interval '14 days'),
  ('d3e00000-0000-4000-8000-000000000037', 'demo.customer9@fixnear.test',  'Sreyleak Ros', 'Chroy Changvar',  interval '7 days'),
  ('d3e00000-0000-4000-8000-000000000038', 'demo.customer10@fixnear.test', 'Dara Kim',     'Russey Keo',      interval '2 days');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt('FixNear#Demo2026', extensions.gen_salt('bf')), now() - joined,
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('display_name', name, 'district', district, 'email_verified', true),
       now() - joined, now(), '', '', '', '', '', '', '', ''
from demo_new_customers;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
       jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true, 'phone_verified', false),
       now(), now() - joined, now()
from demo_new_customers;

-- The on_auth_user_created trigger normally makes these; make sure.
insert into public.profiles (id, display_name, created_at)
select id, name, now() - joined from demo_new_customers
on conflict (id) do update set display_name = excluded.display_name, created_at = excluded.created_at;

-- The first two customers (demo_accounts.sql) get a district for the list too.
update auth.users set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('district', d.district)
from (values ('demo.customer@fixnear.test', 'Chamkar Mon'), ('demo.customer2@fixnear.test', 'Toul Kork')) as d(email, district)
where lower(auth.users.email) = d.email;

-- ---------- 2. Login list for the customer app (demo only) ----------
create or replace function public.demo_customer_logins()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'email', u.email,
           'name', p.display_name,
           'avatar_url', p.avatar_url,
           'district', u.raw_user_meta_data ->> 'district',
           'chats', (select count(*) from public.conversations c where c.customer_id = p.id and c.last_activity_at is not null)
         ) order by u.created_at, u.email), '[]'::jsonb)
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) like 'demo.customer%@fixnear.test'
    and p.technician_id is null;
$$;

revoke all on function public.demo_customer_logins() from public;
grant execute on function public.demo_customer_logins() to anon, authenticated;

commit;

-- Check: every demo customer (password FixNear#Demo2026).
select x ->> 'email' as email, x ->> 'name' as name, x ->> 'district' as district, x ->> 'chats' as chats
from jsonb_array_elements(public.demo_customer_logins()) x;
