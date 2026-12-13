-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians edit their own public profile
-- Run in Supabase Dashboard → SQL Editor after 0001–0008. Safe to re-run.
--
-- update_my_technician_profile() changes only the technician linked to the
-- signed-in account (profiles.technician_id), and only the fields a
-- technician may set themselves. Name, verification, rating, reviews,
-- completed jobs and location stay under FixNear's control.
-- ─────────────────────────────────────────────────────────────

create or replace function public.update_my_technician_profile(
  p_name_km          text,
  p_bio              text,
  p_district         text,
  p_categories       text[],
  p_skills           text[],
  p_service_areas    text[],
  p_working_hours    text,
  p_years_experience integer,
  p_starting_price   numeric
) returns public.technicians
language plpgsql security definer set search_path = public as $$
declare
  v_id   text;
  v_tech public.technicians;
  v_cats text[] := array(select distinct trim(c) from unnest(coalesce(p_categories, '{}')) c where trim(c) <> '');
  v_skills text[] := array(select distinct trim(s) from unnest(coalesce(p_skills, '{}')) s where trim(s) <> '');
  v_areas text[] := array(select distinct trim(a) from unnest(coalesce(p_service_areas, '{}')) a where trim(a) <> '');
begin
  select technician_id into v_id from public.profiles where id = (select auth.uid());
  if v_id is null then
    raise exception 'This account is not linked to a technician profile.' using errcode = '42501';
  end if;

  if cardinality(v_cats) = 0 then raise exception 'Choose at least one service category.' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v_cats) c where c not in (
      'electrical','plumbing','air-conditioning','computer-repair','networking','cctv',
      'home-appliances','construction-painting','motorbike-repair','general-maintenance')) then
    raise exception 'Unknown service category.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_bio, '')) > 600 then raise exception 'About you can be at most 600 characters.' using errcode = '22023'; end if;
  if char_length(trim(coalesce(p_district, ''))) not between 2 and 60 then raise exception 'Enter your district.' using errcode = '22023'; end if;
  if char_length(coalesce(p_name_km, '')) > 80 then raise exception 'Khmer name is too long.' using errcode = '22023'; end if;
  if cardinality(v_skills) > 15 or exists (select 1 from unnest(v_skills) s where char_length(s) > 40) then
    raise exception 'Up to 15 skills, 40 characters each.' using errcode = '22023';
  end if;
  if cardinality(v_areas) > 15 or exists (select 1 from unnest(v_areas) a where char_length(a) > 40) then
    raise exception 'Up to 15 service areas, 40 characters each.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_working_hours, '')) > 80 then raise exception 'Working hours text is too long.' using errcode = '22023'; end if;
  if p_years_experience is null or p_years_experience not between 0 and 60 then raise exception 'Years of experience must be 0–60.' using errcode = '22023'; end if;
  if p_starting_price is not null and (p_starting_price <= 0 or p_starting_price > 5000) then
    raise exception 'Starting price must be between $0.01 and $5,000, or empty.' using errcode = '22023';
  end if;

  update public.technicians set
    name_km          = nullif(trim(p_name_km), ''),
    bio              = trim(coalesce(p_bio, '')),
    district         = trim(p_district),
    categories       = v_cats,
    skills           = v_skills,
    service_areas    = v_areas,
    working_hours    = trim(coalesce(p_working_hours, '')),
    years_experience = p_years_experience,
    starting_price   = round(p_starting_price, 2)
  where id = v_id
  returning * into v_tech;
  return v_tech;
end;
$$;

revoke all on function public.update_my_technician_profile(text, text, text, text[], text[], text[], text, integer, numeric) from public, anon;
grant execute on function public.update_my_technician_profile(text, text, text, text[], text[], text[], text, integer, numeric) to authenticated;

notify pgrst, 'reload schema';
