-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians sign up themselves, an admin approves them
-- Run in Supabase Dashboard → SQL Editor after 0016. Safe to re-run.
--
-- Customers: sign up and use the app straight away, free. Nothing here changes that.
-- Technicians:
--   1. Create an account in the technician app (same sign-up as customers).
--   2. Fill in the application: submit_technician_application(...). Status 'pending'.
--   3. An admin with verification.review approves it in Admin → Join requests:
--      approve_technician_application(...) creates the technician profile and links
--      the account. Until then the technician app shows "waiting for approval".
--      Or rejects it with a reason; the technician can fix and resubmit.
--   4. After approval they still need an active subscription (0013/0016) to accept jobs.
-- ─────────────────────────────────────────────────────────────

begin;

create table if not exists public.technician_applications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null unique references auth.users(id) on delete cascade,
  full_name        text not null check (char_length(full_name) between 2 and 80),
  name_km          text not null default '' check (char_length(name_km) <= 80),
  phone            text not null check (char_length(phone) between 6 and 20),
  district         text not null check (char_length(district) between 2 and 60),
  categories       text[] not null check (cardinality(categories) between 1 and 10),
  years_experience integer not null default 0 check (years_experience between 0 and 60),
  bio              text not null default '' check (char_length(bio) <= 600),
  lat              double precision check (lat between -90 and 90),
  lng              double precision check (lng between -180 and 180),
  status           text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason    text,
  technician_id    text references public.technicians(id) on delete set null,
  reviewed_by      uuid references auth.users(id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists technician_applications_status on public.technician_applications (status, created_at desc);

alter table public.technician_applications enable row level security;
revoke all on public.technician_applications from public, anon, authenticated;
grant select on public.technician_applications to authenticated;

-- Applicants read their own; reviewers read all. All writes go through the functions below.
drop policy if exists "read technician applications" on public.technician_applications;
create policy "read technician applications" on public.technician_applications for select to authenticated
  using (user_id = (select auth.uid()) or public.admin_can('verification.review'));

-- ---------- Applicant: submit or resubmit ----------
create or replace function public.submit_technician_application(
  p_full_name text, p_name_km text, p_phone text, p_district text, p_categories text[],
  p_years_experience integer, p_bio text, p_lat double precision default null, p_lng double precision default null
)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_status text;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles where id = v_uid and technician_id is not null) then
    raise exception 'This account is already a technician.' using errcode = '22023';
  end if;
  select status into v_status from public.technician_applications where user_id = v_uid;
  if v_status = 'approved' then
    raise exception 'Your application is already approved.' using errcode = '22023';
  end if;

  insert into public.technician_applications as a
    (user_id, full_name, name_km, phone, district, categories, years_experience, bio, lat, lng)
  values (v_uid, trim(p_full_name), coalesce(trim(p_name_km), ''), trim(p_phone), trim(p_district),
          p_categories, coalesce(p_years_experience, 0), coalesce(trim(p_bio), ''), p_lat, p_lng)
  on conflict (user_id) do update set
    full_name = excluded.full_name, name_km = excluded.name_km, phone = excluded.phone,
    district = excluded.district, categories = excluded.categories,
    years_experience = excluded.years_experience, bio = excluded.bio,
    lat = coalesce(excluded.lat, a.lat), lng = coalesce(excluded.lng, a.lng),
    status = 'pending', reject_reason = null, reviewed_by = null, reviewed_at = null, updated_at = now();
  return 'pending';
end;
$$;

-- ---------- Reviewer: list with the applicant's email ----------
create or replace function public.list_technician_applications()
returns table (id uuid, user_id uuid, email text, full_name text, name_km text, phone text, district text,
               categories text[], years_experience integer, bio text, lat double precision, lng double precision,
               status text, reject_reason text, technician_id text, reviewed_at timestamptz, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.admin_can('verification.review') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select a.id, a.user_id, u.email::text, a.full_name, a.name_km, a.phone, a.district, a.categories,
           a.years_experience, a.bio, a.lat, a.lng, a.status, a.reject_reason, a.technician_id,
           a.reviewed_at, a.created_at, a.updated_at
    from public.technician_applications a
    join auth.users u on u.id = a.user_id
    order by (a.status = 'pending') desc, a.updated_at desc;
end;
$$;

-- ---------- Reviewer: approve (creates + links the technician profile) ----------
create or replace function public.approve_technician_application(p_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_app  public.technician_applications;
  v_tech text;
begin
  if not public.admin_can('verification.review') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into v_app from public.technician_applications where id = p_id for update;
  if not found then raise exception 'Application not found' using errcode = 'P0002'; end if;
  if v_app.status = 'approved' then return v_app.technician_id; end if;
  if exists (select 1 from public.profiles where id = v_app.user_id and technician_id is not null) then
    raise exception 'That account is already linked to a technician.' using errcode = '22023';
  end if;

  -- No location given: start at central Phnom Penh; the technician can be moved later.
  insert into public.technicians (name, name_km, verified, verification_status, categories, years_experience,
                                  lat, lng, district, bio, service_areas, work_status)
  values (v_app.full_name, nullif(v_app.name_km, ''), true, 'approved', v_app.categories, v_app.years_experience,
          coalesce(v_app.lat, 11.5564), coalesce(v_app.lng, 104.9282), v_app.district, v_app.bio,
          array[v_app.district], 'offline')
  returning id into v_tech;

  update public.profiles set technician_id = v_tech where id = v_app.user_id;
  update public.technician_applications
     set status = 'approved', technician_id = v_tech, reject_reason = null,
         reviewed_by = (select auth.uid()), reviewed_at = now(), updated_at = now()
   where id = p_id;

  perform public.write_admin_audit('technician.application_approved', v_app.full_name,
    jsonb_build_object('application_id', p_id, 'technician_id', v_tech, 'phone', v_app.phone, 'district', v_app.district));
  return v_tech;
end;
$$;

-- ---------- Reviewer: reject with a reason the applicant sees ----------
create or replace function public.reject_technician_application(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_app public.technician_applications;
begin
  if not public.admin_can('verification.review') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Give the applicant a reason.' using errcode = '22023';
  end if;
  select * into v_app from public.technician_applications where id = p_id for update;
  if not found then raise exception 'Application not found' using errcode = 'P0002'; end if;
  if v_app.status = 'approved' then
    raise exception 'Already approved. Suspend the technician instead.' using errcode = '22023';
  end if;

  update public.technician_applications
     set status = 'rejected', reject_reason = left(trim(p_reason), 500),
         reviewed_by = (select auth.uid()), reviewed_at = now(), updated_at = now()
   where id = p_id;

  perform public.write_admin_audit('technician.application_rejected', v_app.full_name,
    jsonb_build_object('application_id', p_id, 'reason', left(trim(p_reason), 500)));
end;
$$;

revoke all on function public.submit_technician_application(text, text, text, text, text[], integer, text, double precision, double precision) from public, anon;
revoke all on function public.list_technician_applications() from public, anon;
revoke all on function public.approve_technician_application(uuid) from public, anon;
revoke all on function public.reject_technician_application(uuid, text) from public, anon;
grant execute on function public.submit_technician_application(text, text, text, text, text[], integer, text, double precision, double precision) to authenticated;
grant execute on function public.list_technician_applications() to authenticated;
grant execute on function public.approve_technician_application(uuid) to authenticated;
grant execute on function public.reject_technician_application(uuid, text) to authenticated;

commit;

notify pgrst, 'reload schema';
