-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians set their own position on the map
-- Run in Supabase Dashboard → SQL Editor after 0017. Safe to re-run.
--
-- 0009 kept location under FixNear's control. This lets the signed-in
-- technician move only their own pin (Profile → Location on the map), and
-- only inside Cambodia, so customers searching nearby find them where they work.
-- ─────────────────────────────────────────────────────────────

begin;

create or replace function public.update_my_location(p_lat double precision, p_lng double precision, p_district text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_tech text;
begin
  select technician_id into v_tech from public.profiles where id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  -- Cambodia's bounding box, with a little margin.
  if p_lat is null or p_lng is null or p_lat not between 9.5 and 15.0 or p_lng not between 102.0 and 108.0 then
    raise exception 'Choose a place in Cambodia.' using errcode = '22023';
  end if;

  update public.technicians
     set lat = round(p_lat::numeric, 6)::double precision,
         lng = round(p_lng::numeric, 6)::double precision,
         district = coalesce(nullif(left(trim(p_district), 60), ''), district)
   where id = v_tech;
end;
$$;

revoke all on function public.update_my_location(double precision, double precision, text) from public, anon;
grant execute on function public.update_my_location(double precision, double precision, text) to authenticated;

commit;

notify pgrst, 'reload schema';
