-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians' live location on the customer map
-- Run in Supabase Dashboard → SQL Editor after 0019. Safe to re-run.
--
-- • technicians.live_lat / live_lng / live_at   the technician's GPS while they are
--   Online or Busy, sent by the technician app every ~20 s. Cleared when they go
--   Away or Offline, so nobody can follow a technician who isn't working.
--   Stored to 4 decimals (~11 m).
-- • technicians.lat / lng stay the "base" pin the technician sets in Profile (0018);
--   the customer map uses it whenever there is no fresh live fix (older than 10 min).
-- • set_my_work_status(...)     saves Online/Busy/Away/Offline (it was only kept in the browser).
-- • update_my_live_location(...) one GPS fix; refused unless Online or Busy.
-- • technicians is added to Realtime, so customer maps move pins as fixes arrive.
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.technicians add column if not exists live_lat double precision;
alter table public.technicians add column if not exists live_lng double precision;
alter table public.technicians add column if not exists live_at  timestamptz;

create or replace function public.set_my_work_status(p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tech text;
  v_verification text;
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  if p_status not in ('online','busy','away','offline') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  select verification_status into v_verification from public.technicians where id = v_tech;
  if p_status in ('online','busy') and v_verification <> 'approved' then
    raise exception 'Only approved technicians can open for work.' using errcode = '42501';
  end if;

  update public.technicians
     set work_status = p_status,
         -- Stop sharing the moment they stop working.
         live_lat = case when p_status in ('online','busy') then live_lat end,
         live_lng = case when p_status in ('online','busy') then live_lng end,
         live_at  = case when p_status in ('online','busy') then live_at end
   where id = v_tech;
end;
$$;

create or replace function public.update_my_live_location(p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tech   text;
  v_status text;
  v_last   timestamptz;
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between 9.5 and 15.0 or p_lng not between 102.0 and 108.0 then
    raise exception 'Location is outside Cambodia.' using errcode = '22023';
  end if;
  select work_status, live_at into v_status, v_last from public.technicians where id = v_tech;
  if v_status not in ('online','busy') then
    raise exception 'Go online to share your location.' using errcode = '22023';
  end if;
  -- At most one fix every 5 seconds per technician.
  if v_last is not null and v_last > now() - interval '5 seconds' then
    return;
  end if;

  update public.technicians
     set live_lat = round(p_lat::numeric, 4)::double precision,
         live_lng = round(p_lng::numeric, 4)::double precision,
         live_at  = now()
   where id = v_tech;
end;
$$;

revoke all on function public.set_my_work_status(text) from public, anon;
revoke all on function public.update_my_live_location(double precision, double precision) from public, anon;
grant execute on function public.set_my_work_status(text) to authenticated;
grant execute on function public.update_my_live_location(double precision, double precision) to authenticated;

-- Realtime: customer maps subscribe to technician updates.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'technicians'
  ) then
    alter publication supabase_realtime add table public.technicians;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
