-- ─────────────────────────────────────────────────────────────
-- FixNear KH — demo ADMIN accounts for testing (NOT for production)
-- Run in Supabase Dashboard → SQL Editor AFTER migrations/0008_admin_auth.sql.
-- Safe to re-run: deletes and recreates these accounts.
--
-- Every account uses the password:  FixNear#Demo2026   (admin app, :3002)
--
--   demo.admin@fixnear.test        Super Admin          everything
--   demo.verify@fixnear.test       Verification Staff   technicians + verification
--   demo.support@fixnear.test      Customer Support     customers, technicians, jobs
--   demo.ops@fixnear.test          Operations Staff     analytics, technicians, jobs, categories, requirements
--   demo.finance@fixnear.test      Finance Staff        analytics + finance
--   demo.marketing@fixnear.test    Marketing Staff      analytics + promotions/coupons
--
-- Customer and technician demo accounts are in demo_accounts.sql.
-- ─────────────────────────────────────────────────────────────

begin;

do $$
begin
  if to_regclass('public.admin_users') is null or to_regprocedure('public.current_admin()') is null then
    raise exception 'Run supabase/migrations/0008_admin_auth.sql first, then run this file again.';
  end if;
end $$;

-- ---------- 0. Clean up a previous run (cascades to identities, profiles, admin_users) ----------
delete from auth.users where id in (
  'd3e00000-0000-4000-8000-000000000021', 'd3e00000-0000-4000-8000-000000000022', 'd3e00000-0000-4000-8000-000000000023',
  'd3e00000-0000-4000-8000-000000000024', 'd3e00000-0000-4000-8000-000000000025', 'd3e00000-0000-4000-8000-000000000026');
delete from auth.users where lower(email) in (
  'demo.admin@fixnear.test', 'demo.verify@fixnear.test', 'demo.support@fixnear.test',
  'demo.ops@fixnear.test', 'demo.finance@fixnear.test', 'demo.marketing@fixnear.test');

-- ---------- 1. Auth accounts (email already confirmed) ----------
create temporary table demo_admins (id uuid, email text, name text, role text) on commit drop;
insert into demo_admins values
  ('d3e00000-0000-4000-8000-000000000021', 'demo.admin@fixnear.test',     'Vann Sophea',   'super_admin'),
  ('d3e00000-0000-4000-8000-000000000022', 'demo.verify@fixnear.test',    'Keo Bopha',     'verification_staff'),
  ('d3e00000-0000-4000-8000-000000000023', 'demo.support@fixnear.test',   'Meas Kosal',    'customer_support'),
  ('d3e00000-0000-4000-8000-000000000024', 'demo.ops@fixnear.test',       'Heng Rithy',    'operations_staff'),
  ('d3e00000-0000-4000-8000-000000000025', 'demo.finance@fixnear.test',   'Seng Malis',    'finance_staff'),
  ('d3e00000-0000-4000-8000-000000000026', 'demo.marketing@fixnear.test', 'Touch Sreypov', 'marketing_staff');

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
from demo_admins;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), d.id, d.id::text, 'email',
       jsonb_build_object('sub', d.id::text, 'email', d.email, 'email_verified', true, 'phone_verified', false),
       now(), now() - interval '30 days', now()
from demo_admins d;

insert into public.profiles (id, display_name, created_at)
select id, name, now() - interval '30 days' from demo_admins
on conflict (id) do update set display_name = excluded.display_name;

-- ---------- 2. Roles ----------
insert into public.admin_users (user_id, role, active, created_at)
select id, role, true, now() - interval '30 days' from demo_admins
on conflict (user_id) do update set role = excluded.role, active = true, updated_at = now();

insert into public.admin_audit_log (actor_email, action, target, detail)
select 'demo_admin_accounts.sql', 'admin.granted', email, jsonb_build_object('role', role) from demo_admins;

commit;

select u.email, a.role, 'FixNear#Demo2026' as password
from public.admin_users a join auth.users u on u.id = a.user_id
where u.email like 'demo.%@fixnear.test'
order by a.created_at, u.email;
