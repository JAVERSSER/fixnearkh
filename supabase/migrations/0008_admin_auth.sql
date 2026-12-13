-- ─────────────────────────────────────────────────────────────
-- FixNear KH — admin sign-in, roles and the admin action log
-- Run in Supabase Dashboard → SQL Editor after 0001–0007. Safe to re-run.
--
-- After running it, make yourself the first super admin (SQL Editor only;
-- the account must already exist, e.g. created on the admin sign-in page):
--     select public.grant_admin_role('you@example.com', 'super_admin');
--
-- • public.admin_users   one row per admin account: role + active flag.
-- • admin_can(perm)       the role → permission rules, the same as
--                         packages/core/src/admin-roles.ts. Keep them in step.
-- • public.admin_audit_log every admin change, written only by the functions
--                         below; readable by admins with audit.view.
-- Browsers can't write either table directly: every change goes through a
-- SECURITY DEFINER function that checks the caller's permission.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- Tables ----------
create table if not exists public.admin_users (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  role       text not null check (role in ('super_admin','verification_staff','customer_support','operations_staff','finance_staff','marketing_staff')),
  active     boolean not null default true,
  added_by   uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_audit_log (
  id         bigint generated always as identity primary key,
  actor_id   uuid references auth.users(id) on delete set null,
  actor_email text,
  action     text not null,
  target     text,
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created_at on public.admin_audit_log (created_at desc);

alter table public.admin_users enable row level security;
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_users, public.admin_audit_log from public, anon, authenticated;

-- ---------- Role rules ----------
-- The caller's role, or null when they aren't an active admin.
create or replace function public.current_admin_role()
returns text language sql stable security definer set search_path = '' as $$
  select role from public.admin_users where user_id = (select auth.uid()) and active;
$$;

create or replace function public.role_can(p_role text, p_permission text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_role
    when 'super_admin'        then true
    when 'verification_staff' then p_permission in ('dashboard.view','technicians.manage','verification.review')
    when 'customer_support'   then p_permission in ('dashboard.view','customers.manage','technicians.manage','jobs.manage')
    when 'operations_staff'   then p_permission in ('dashboard.view','analytics.view','technicians.manage','jobs.manage','categories.manage','verification.requirements')
    when 'finance_staff'      then p_permission in ('dashboard.view','analytics.view','finance.view','finance.settle')
    when 'marketing_staff'    then p_permission in ('dashboard.view','analytics.view','marketing.manage')
    else false
  end;
$$;

create or replace function public.admin_can(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.role_can(public.current_admin_role(), p_permission), false);
$$;

-- ---------- Read access ----------
grant select on public.admin_users, public.admin_audit_log to authenticated;

drop policy if exists "admins read own row" on public.admin_users;
create policy "admins read own row" on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or public.admin_can('admins.manage'));

drop policy if exists "admins read audit log" on public.admin_audit_log;
create policy "admins read audit log" on public.admin_audit_log for select to authenticated
  using (public.admin_can('audit.view'));

-- ---------- Session ----------
-- What the admin app needs about the signed-in account. No row = not an admin.
create or replace function public.current_admin()
returns table (user_id uuid, email text, display_name text, role text)
language sql stable security definer set search_path = '' as $$
  select a.user_id, u.email::text, coalesce(p.display_name, split_part(u.email, '@', 1)), a.role
  from public.admin_users a
  join auth.users u on u.id = a.user_id
  left join public.profiles p on p.id = a.user_id
  where a.user_id = (select auth.uid()) and a.active;
$$;

-- ---------- Audit helper (internal) ----------
create or replace function public.write_admin_audit(p_action text, p_target text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (actor_id, actor_email, action, target, detail)
  values ((select auth.uid()), (select email::text from auth.users where id = (select auth.uid())), p_action, p_target, coalesce(p_detail, '{}'::jsonb));
$$;

-- ---------- Managing admins ----------
create or replace function public.list_admins()
returns table (user_id uuid, email text, display_name text, role text, active boolean, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_can('admins.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select a.user_id, u.email::text, coalesce(p.display_name, split_part(u.email, '@', 1)), a.role, a.active, a.created_at, u.last_sign_in_at
    from public.admin_users a
    join auth.users u on u.id = a.user_id
    left join public.profiles p on p.id = a.user_id
    order by a.active desc, a.created_at;
end;
$$;

-- Adds an admin, or changes an existing admin's role / reactivates them.
create or replace function public.set_admin_role(p_email text, p_role text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid;
  v_old  text;
begin
  if not public.admin_can('admins.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_role not in ('super_admin','verification_staff','customer_support','operations_staff','finance_staff','marketing_staff') then
    raise exception 'Unknown role %', p_role using errcode = '22023';
  end if;
  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then
    raise exception 'No FixNear account uses %. Ask them to create one on the admin sign-in page first.', trim(p_email) using errcode = 'P0002';
  end if;
  select role into v_old from public.admin_users where user_id = v_uid and active;
  if v_uid = (select auth.uid()) and v_old = 'super_admin' and p_role <> 'super_admin'
     and (select count(*) from public.admin_users where role = 'super_admin' and active) <= 1 then
    raise exception 'You are the only super admin. Make someone else super admin first.' using errcode = '22023';
  end if;

  insert into public.admin_users (user_id, role, active, added_by)
  values (v_uid, p_role, true, (select auth.uid()))
  on conflict (user_id) do update set role = excluded.role, active = true, updated_at = now();

  perform public.write_admin_audit(
    case when v_old is null then 'admin.added' else 'admin.role_changed' end,
    lower(trim(p_email)),
    jsonb_build_object('from', v_old, 'to', p_role)
  );
  return v_uid::text;
end;
$$;

create or replace function public.remove_admin(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_role  text;
  v_email text;
begin
  if not public.admin_can('admins.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_user_id = (select auth.uid()) then
    raise exception 'You can''t remove your own access.' using errcode = '22023';
  end if;
  select a.role, u.email::text into v_role, v_email
  from public.admin_users a join auth.users u on u.id = a.user_id
  where a.user_id = p_user_id and a.active;
  if v_role is null then
    raise exception 'Admin not found' using errcode = 'P0002';
  end if;
  if v_role = 'super_admin' and (select count(*) from public.admin_users where role = 'super_admin' and active) <= 1 then
    raise exception 'Can''t remove the last super admin.' using errcode = '22023';
  end if;
  update public.admin_users set active = false, updated_at = now() where user_id = p_user_id;
  perform public.write_admin_audit('admin.removed', v_email, jsonb_build_object('role', v_role));
end;
$$;

-- Records a sign-in, so the log shows who opened the admin app and when.
create or replace function public.log_admin_sign_in()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.current_admin_role() is null then return; end if;
  perform public.write_admin_audit('admin.signed_in', null, '{}'::jsonb);
end;
$$;

-- Bootstrap, SQL Editor only:  select public.grant_admin_role('you@example.com', 'super_admin');
create or replace function public.grant_admin_role(p_email text, p_role text default 'super_admin')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid;
begin
  select id into v_uid from auth.users where lower(email) = lower(trim(p_email));
  if v_uid is null then raise exception 'No account with that email. Create it on the admin sign-in page first.'; end if;
  insert into public.admin_users (user_id, role, active)
  values (v_uid, p_role, true)
  on conflict (user_id) do update set role = excluded.role, active = true, updated_at = now();
  insert into public.admin_audit_log (actor_email, action, target, detail)
  values ('SQL Editor', 'admin.granted', lower(trim(p_email)), jsonb_build_object('role', p_role));
  return 'Granted ' || p_role || ' to ' || p_email;
end;
$$;

-- ---------- Who may call what ----------
revoke all on function public.current_admin_role() from public, anon;
revoke all on function public.role_can(text, text) from public, anon;
revoke all on function public.admin_can(text) from public, anon;
revoke all on function public.current_admin() from public, anon;
revoke all on function public.write_admin_audit(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.list_admins() from public, anon;
revoke all on function public.set_admin_role(text, text) from public, anon;
revoke all on function public.remove_admin(uuid) from public, anon;
revoke all on function public.log_admin_sign_in() from public, anon;
revoke all on function public.grant_admin_role(text, text) from public, anon, authenticated;

grant execute on function public.current_admin_role() to authenticated;
grant execute on function public.role_can(text, text) to authenticated;
grant execute on function public.admin_can(text) to authenticated;
grant execute on function public.current_admin() to authenticated;
grant execute on function public.list_admins() to authenticated;
grant execute on function public.set_admin_role(text, text) to authenticated;
grant execute on function public.remove_admin(uuid) to authenticated;
grant execute on function public.log_admin_sign_in() to authenticated;

commit;

notify pgrst, 'reload schema';
