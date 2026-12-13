-- ─────────────────────────────────────────────────────────────
-- FixNear KH — admins see when technicians move their map pin
-- Run in Supabase Dashboard → SQL Editor after 0018. Safe to re-run.
--
-- • technicians.location_updated_at          last time the technician moved their pin.
-- • public.technician_location_updates        one row per move (from → to), read by
--                                             admins with technicians.manage.
-- • update_my_location(...)                   same as 0018, now also records the move.
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.technicians add column if not exists location_updated_at timestamptz;

create table if not exists public.technician_location_updates (
  id            bigint generated always as identity primary key,
  technician_id text not null references public.technicians(id) on delete cascade,
  old_lat       double precision,
  old_lng       double precision,
  lat           double precision not null,
  lng           double precision not null,
  updated_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists technician_location_updates_created on public.technician_location_updates (created_at desc);
create index if not exists technician_location_updates_tech on public.technician_location_updates (technician_id, created_at desc);

alter table public.technician_location_updates enable row level security;
revoke all on public.technician_location_updates from public, anon, authenticated;
grant select on public.technician_location_updates to authenticated;

drop policy if exists "admins read location updates" on public.technician_location_updates;
create policy "admins read location updates" on public.technician_location_updates for select to authenticated
  using (public.admin_can('technicians.manage') or public.is_current_technician(technician_id));

create or replace function public.update_my_location(p_lat double precision, p_lng double precision, p_district text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tech text;
  v_old  public.technicians;
  v_lat  double precision := round(p_lat::numeric, 6)::double precision;
  v_lng  double precision := round(p_lng::numeric, 6)::double precision;
begin
  select technician_id into v_tech from public.profiles where id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between 9.5 and 15.0 or p_lng not between 102.0 and 108.0 then
    raise exception 'Choose a place in Cambodia.' using errcode = '22023';
  end if;

  select * into v_old from public.technicians where id = v_tech for update;
  if v_old.lat = v_lat and v_old.lng = v_lng then return; end if;

  update public.technicians
     set lat = v_lat, lng = v_lng, location_updated_at = now(),
         district = coalesce(nullif(left(trim(p_district), 60), ''), district)
   where id = v_tech;

  insert into public.technician_location_updates (technician_id, old_lat, old_lng, lat, lng, updated_by)
  values (v_tech, v_old.lat, v_old.lng, v_lat, v_lng, (select auth.uid()));
end;
$$;

revoke all on function public.update_my_location(double precision, double precision, text) from public, anon;
grant execute on function public.update_my_location(double precision, double precision, text) to authenticated;

commit;

notify pgrst, 'reload schema';
