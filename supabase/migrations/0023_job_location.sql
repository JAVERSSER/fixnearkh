-- ─────────────────────────────────────────────────────────────
-- FixNear KH — the customer's map location on a job (private, like the address)
-- Run in Supabase Dashboard → SQL Editor after 0022. Safe to re-run.
--
-- • job_addresses.lat / lng   where the job is. Same privacy as the address (0006):
--   not in Realtime, unreadable with the anon key, and readable only by the job's
--   own technician once they've accepted.
-- • A trigger fills them from a GPS-pin address ("11.55621, 104.92820") so
--   "Use my location" requests get a pin with no app change, including old jobs.
-- • set_job_location(...)  the customer app attaches GPS to a request that also has
--   a typed address. Only right after creating it: pending, under 10 minutes old,
--   no location yet, and the same customer.
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.job_addresses add column if not exists lat double precision check (lat between -90 and 90);
alter table public.job_addresses add column if not exists lng double precision check (lng between -180 and 180);

-- GPS-pin addresses → lat/lng.
create or replace function public.job_address_coords()
returns trigger language plpgsql set search_path = '' as $$
declare
  m text[];
begin
  if new.lat is null or new.lng is null then
    m := regexp_match(new.address, '^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$');
    if m is not null then
      new.lat := m[1]::double precision;
      new.lng := m[2]::double precision;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists job_addresses_coords on public.job_addresses;
create trigger job_addresses_coords
  before insert or update of address on public.job_addresses
  for each row execute function public.job_address_coords();

-- Existing GPS-pin jobs.
update public.job_addresses set address = address where lat is null;

create or replace function public.set_job_location(p_job_id text, p_customer_id text, p_lat double precision, p_lng double precision)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
begin
  if p_lat is null or p_lng is null or p_lat not between 9.5 and 15.0 or p_lng not between 102.0 and 108.0 then
    raise exception 'Location is outside Cambodia.' using errcode = '22023';
  end if;
  select * into v_job from public.jobs where id = p_job_id;
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status <> 'pending' or v_job.created_at < now() - interval '10 minutes' then
    raise exception 'The location can only be added when the request is sent.' using errcode = '22023';
  end if;
  update public.job_addresses
     set lat = round(p_lat::numeric, 6)::double precision, lng = round(p_lng::numeric, 6)::double precision
   where job_id = p_job_id and lat is null;
end;
$$;

revoke all on function public.job_address_coords() from public, anon, authenticated;
revoke all on function public.set_job_location(text, text, double precision, double precision) from public;
grant execute on function public.set_job_location(text, text, double precision, double precision) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
