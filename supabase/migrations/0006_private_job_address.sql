-- ─────────────────────────────────────────────────────────────
-- FixNear KH — the customer's exact address stays private until accepted
-- Run in Supabase Dashboard → SQL Editor after 0001–0005. Safe to re-run.
-- Then re-run demo_accounts.sql if you use the demo accounts.
--
-- Before: the address was a column on public.jobs. jobs is readable by
-- anyone (dev select policy) and streamed over Realtime, so the address
-- reached technicians' browsers on new requests.
--
-- After: the address lives in public.job_addresses, which
--   • is NOT in the Realtime publication,
--   • can't be read with the anon key at all,
--   • can be read only by the job's own technician, signed in, once the
--     job is accepted (accepted … completed, or disputed).
-- The customer app doesn't show the address, so it doesn't need to read it.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. New private table ----------
create table if not exists public.job_addresses (
  job_id  text primary key references public.jobs(id) on delete cascade,
  address text not null check (char_length(trim(address)) >= 3)
);

-- ---------- 2. Move existing addresses, then drop the public column ----------
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'jobs' and column_name = 'address'
  ) then
    insert into public.job_addresses (job_id, address)
    select id, trim(address) from public.jobs
    where address is not null and char_length(trim(address)) >= 3
    on conflict (job_id) do update set address = excluded.address;

    alter table public.jobs drop column address;
  end if;
end $$;

-- ---------- 3. Who may read it ----------
-- Statuses mirror packages/core/src/request.ts technicianCanSeeAddress.
create or replace function public.can_read_job_address(p_job_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.jobs j
    join public.profiles p on p.technician_id = j.technician_id
    where j.id = p_job_id
      and p.id = (select auth.uid())
      and j.status in ('accepted', 'on_the_way', 'arrived', 'working', 'awaiting_confirmation', 'completed', 'disputed')
  );
$$;

alter table public.job_addresses enable row level security;
revoke all on public.job_addresses from public, anon, authenticated;
grant select on public.job_addresses to authenticated;

drop policy if exists "assigned technician reads address after accepting" on public.job_addresses;
create policy "assigned technician reads address after accepting" on public.job_addresses
  for select to authenticated using (public.can_read_job_address(job_id));

revoke all on function public.can_read_job_address(text) from public, anon;
grant execute on function public.can_read_job_address(text) to authenticated;

-- ---------- 4. New requests write the address to the private table ----------
-- Same signature and checks as 0001; only where the address goes changed.
create or replace function public.create_service_request(
  p_technician_id  text,
  p_customer_id    text,
  p_customer_name  text,
  p_category       text,
  p_title          text,
  p_description    text,
  p_address        text,
  p_scheduled_for  timestamptz,
  p_preferred_time text,
  p_notes          text default null,
  p_distance_km    numeric default 0
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_tech public.technicians;
  v_job  public.jobs;
begin
  select * into v_tech from public.technicians where id = p_technician_id;
  if not found then raise exception 'Technician not found' using errcode = 'P0002'; end if;
  if not (p_category = any (v_tech.categories)) then
    raise exception 'Technician does not offer category %', p_category using errcode = '22023';
  end if;
  if char_length(trim(p_title)) not between 5 and 80 then raise exception 'Invalid title' using errcode = '22023'; end if;
  if char_length(trim(p_description)) not between 10 and 1000 then raise exception 'Invalid description' using errcode = '22023'; end if;
  if char_length(trim(p_address)) < 3 then raise exception 'Invalid address' using errcode = '22023'; end if;

  insert into public.jobs (title, category, customer_id, customer_name, technician_id,
                           scheduled_for, preferred_time, description, notes, distance_km)
  values (trim(p_title), p_category, p_customer_id, p_customer_name, p_technician_id,
          p_scheduled_for, p_preferred_time, trim(p_description), nullif(trim(coalesce(p_notes, '')), ''),
          round(coalesce(p_distance_km, 0), 2))
  returning * into v_job;

  insert into public.job_addresses (job_id, address) values (v_job.id, trim(p_address));
  insert into public.job_status_history (job_id, from_status, to_status) values (v_job.id, null, 'pending');
  return v_job;
end;
$$;

revoke all on function public.create_service_request(text,text,text,text,text,text,text,timestamptz,text,text,numeric) from public;
grant execute on function public.create_service_request(text,text,text,text,text,text,text,timestamptz,text,text,numeric) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
