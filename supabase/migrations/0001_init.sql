-- ─────────────────────────────────────────────────────────────
-- FixNear KH — initial schema (technicians, reviews, jobs)
-- Run once in Supabase Dashboard → SQL Editor, then run seed.sql.
--
-- DEV STAGE (no Supabase Auth yet):
--   • Tables are READ-only for the browser/publishable key (RLS select).
--   • All writes go through the SECURITY DEFINER functions at the bottom,
--     which validate input and the job state machine in the database.
--   • When Auth lands, tighten the select policies to auth.uid() and
--     make the functions check the caller instead of trusting ids.
-- ─────────────────────────────────────────────────────────────

create extension if not exists pgcrypto;

-- ---------- Technicians ----------
create table if not exists public.technicians (
  id               text primary key default gen_random_uuid()::text,
  name             text not null,
  name_km          text,
  photo_url        text,
  verified         boolean not null default false,
  verification_status text not null default 'draft'
    check (verification_status in ('draft','submitted','under_review','more_info_required','approved','rejected','suspended','expired')),
  categories       text[] not null default '{}',
  rating           numeric(2,1) not null default 0,
  review_count     integer not null default 0,
  years_experience integer not null default 0,
  starting_price   numeric(10,2),
  work_status      text not null default 'offline'
    check (work_status in ('online','busy','away','offline')),
  lat              double precision not null,
  lng              double precision not null,
  district         text not null,
  skills           text[] not null default '{}',
  bio              text not null default '',
  service_areas    text[] not null default '{}',
  working_hours    text not null default '',
  completed_jobs   integer not null default 0,
  response_minutes integer not null default 0,
  portfolio        jsonb not null default '[]'::jsonb,
  created_at       timestamptz not null default now()
);

-- ---------- Reviews ----------
create table if not exists public.reviews (
  id            text primary key default gen_random_uuid()::text,
  technician_id text not null references public.technicians(id) on delete cascade,
  author        text not null,
  rating        integer not null check (rating between 1 and 5),
  comment       text not null default '',
  created_at    timestamptz not null default now()
);
create index if not exists reviews_technician_idx on public.reviews(technician_id, created_at desc);

-- ---------- Jobs ----------
create sequence if not exists public.job_code_seq start 24100;

create table if not exists public.jobs (
  id             text primary key default gen_random_uuid()::text,
  code           text not null unique default ('FN-' || nextval('public.job_code_seq')),
  title          text not null check (char_length(title) between 5 and 80),
  category       text not null,
  status         text not null default 'pending'
    check (status in ('pending','accepted','on_the_way','arrived','working','awaiting_confirmation','completed','cancelled','disputed')),
  customer_id    text not null,
  customer_name  text not null,
  technician_id  text not null references public.technicians(id),
  district       text,
  address        text,
  scheduled_for  timestamptz not null,
  preferred_time text check (preferred_time in ('morning','afternoon','evening','asap')),
  amount         numeric(10,2),
  quote          numeric(10,2),
  cash_received  boolean not null default false,
  reject_reason  text,
  distance_km    numeric(6,2) not null default 0,
  description    text not null default '',
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists jobs_technician_idx on public.jobs(technician_id, created_at desc);
create index if not exists jobs_customer_idx   on public.jobs(customer_id, created_at desc);

create table if not exists public.job_status_history (
  id          bigint generated always as identity primary key,
  job_id      text not null references public.jobs(id) on delete cascade,
  from_status text,
  to_status   text not null,
  created_at  timestamptz not null default now()
);

-- ---------- Row Level Security: read-only from the client ----------
alter table public.technicians        enable row level security;
alter table public.reviews            enable row level security;
alter table public.jobs               enable row level security;
alter table public.job_status_history enable row level security;

revoke insert, update, delete on public.technicians, public.reviews, public.jobs, public.job_status_history from anon, authenticated;
grant select on public.technicians, public.reviews, public.jobs to anon, authenticated;

drop policy if exists "technicians are public" on public.technicians;
create policy "technicians are public" on public.technicians for select using (true);
drop policy if exists "reviews are public" on public.reviews;
create policy "reviews are public" on public.reviews for select using (true);
-- DEV ONLY: replace with (customer_id = auth.uid()::text or technician_id = auth.uid()::text) once Auth exists.
drop policy if exists "jobs readable (dev)" on public.jobs;
create policy "jobs readable (dev)" on public.jobs for select using (true);

-- ---------- Job state machine (mirrors packages/core/src/job-status.ts) ----------
create or replace function public.job_can_transition(p_from text, p_to text)
returns boolean language sql immutable as $$
  select case p_from
    when 'pending'               then p_to in ('accepted','cancelled')
    when 'accepted'              then p_to in ('on_the_way','cancelled')
    when 'on_the_way'            then p_to in ('arrived','cancelled')
    when 'arrived'               then p_to in ('working','cancelled')
    when 'working'               then p_to in ('awaiting_confirmation','disputed')
    when 'awaiting_confirmation' then p_to in ('completed','disputed')
    when 'completed'             then p_to in ('disputed')
    when 'disputed'              then p_to in ('completed','cancelled')
    else false
  end;
$$;

-- ---------- Write functions (the only way to change data) ----------

-- Customer sends a service request → new pending job.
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

  insert into public.jobs (title, category, customer_id, customer_name, technician_id, address,
                           scheduled_for, preferred_time, description, notes, distance_km)
  values (trim(p_title), p_category, p_customer_id, p_customer_name, p_technician_id, trim(p_address),
          p_scheduled_for, p_preferred_time, trim(p_description), nullif(trim(coalesce(p_notes, '')), ''),
          round(coalesce(p_distance_km, 0), 2))
  returning * into v_job;

  insert into public.job_status_history (job_id, from_status, to_status) values (v_job.id, null, 'pending');
  return v_job;
end;
$$;

-- Move a job to its next status (validated) with optional amount / reason.
create or replace function public.transition_job(
  p_job_id        text,
  p_to            text,
  p_amount        numeric default null,
  p_reject_reason text default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job  public.jobs;
  v_from text;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'Job not found' using errcode = 'P0002'; end if;
  if not public.job_can_transition(v_job.status, p_to) then
    raise exception 'Invalid job transition % → %', v_job.status, p_to using errcode = '22023';
  end if;
  if p_to = 'awaiting_confirmation' and (p_amount is null or p_amount <= 0) then
    raise exception 'A final amount is required to submit completion' using errcode = '22023';
  end if;
  v_from := v_job.status;

  update public.jobs set
    status        = p_to,
    amount        = coalesce(p_amount, amount),
    reject_reason = coalesce(p_reject_reason, reject_reason),
    updated_at    = now()
  where id = p_job_id
  returning * into v_job;

  insert into public.job_status_history (job_id, from_status, to_status) values (p_job_id, v_from, p_to);
  return v_job;
end;
$$;

-- Non-status updates: quote and cash receipt.
create or replace function public.update_job_details(
  p_job_id        text,
  p_quote         numeric default null,
  p_cash_received boolean default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.jobs;
begin
  if p_quote is not null and p_quote <= 0 then raise exception 'Quote must be positive' using errcode = '22023'; end if;
  update public.jobs set
    quote         = coalesce(p_quote, quote),
    cash_received = coalesce(p_cash_received, cash_received),
    updated_at    = now()
  where id = p_job_id
  returning * into v_job;
  if not found then raise exception 'Job not found' using errcode = 'P0002'; end if;
  return v_job;
end;
$$;

revoke all on function public.create_service_request(text,text,text,text,text,text,text,timestamptz,text,text,numeric) from public;
revoke all on function public.transition_job(text,text,numeric,text) from public;
revoke all on function public.update_job_details(text,numeric,boolean) from public;
grant execute on function public.create_service_request(text,text,text,text,text,text,text,timestamptz,text,text,numeric) to anon, authenticated;
grant execute on function public.transition_job(text,text,numeric,text) to anon, authenticated;
grant execute on function public.update_job_details(text,numeric,boolean) to anon, authenticated;

-- Make the REST API see the new tables right away.
notify pgrst, 'reload schema';
