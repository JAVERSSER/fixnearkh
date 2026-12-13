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

-- FixNear KH — seed data (generated from packages/mock-data). Safe to re-run.
begin;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t1','Sok Dara','សុខ ដារ៉ា',true,'approved',array['electrical','general-maintenance']::text[],4.9,214,9,8,'online',11.5612,104.9234,'Daun Penh',array['Breaker panels','Rewiring','Lighting','Inverters']::text[],'Licensed electrician serving central Phnom Penh. I handle home and small-shop wiring, breaker upgrades and fault finding. I bring my own tools and give a clear quote before starting.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',612,4,'[{"id":"p11","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p12","title":"Shop installation","tone":"#e3ece7"},{"id":"p13","title":"Before / after","tone":"#b9f3d0"},{"id":"p14","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r1a','t1','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r1b','t1','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r1c','t1','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t2','Chan Vibol','ចាន់ វិបុល',true,'approved',array['air-conditioning','home-appliances']::text[],4.8,168,7,12,'online',11.5498,104.9311,'Chamkar Mon',array['AC cleaning','Gas refill','Inverter AC','Fridge repair']::text[],'AC and appliance technician. Split and inverter units, gas refill, deep cleaning and fridge repair. Same-day visits in Chamkar Mon and BKK.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',455,6,'[{"id":"p21","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p22","title":"Shop installation","tone":"#e3ece7"},{"id":"p23","title":"Before / after","tone":"#b9f3d0"},{"id":"p24","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r2a','t2','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r2b','t2','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r2c','t2','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t3','Heng Sopheak','ហេង សុភ័ក្ត្រ',true,'approved',array['computer-repair','networking']::text[],4.7,96,5,10,'busy',11.5681,104.9105,'Toul Kork',array['Laptop repair','Windows / macOS','Data recovery','Router setup']::text[],'Laptop and desktop repair, OS installs, data recovery and small-office network setup.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',238,9,'[{"id":"p31","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p32","title":"Shop installation","tone":"#e3ece7"},{"id":"p33","title":"Before / after","tone":"#b9f3d0"},{"id":"p34","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r3a','t3','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r3b','t3','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r3c','t3','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t4','Kim Rithy','គីម រិទ្ធី',true,'approved',array['plumbing']::text[],4.6,131,11,7,'online',11.5452,104.9198,'Boeng Keng Kang',array['Leak repair','Water pumps','Water heaters','Drain cleaning']::text[],'Plumber with 11 years'' experience. Pumps, water heaters, leaks and blocked drains.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',520,7,'[{"id":"p41","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p42","title":"Shop installation","tone":"#e3ece7"},{"id":"p43","title":"Before / after","tone":"#b9f3d0"},{"id":"p44","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r4a','t4','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r4b','t4','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r4c','t4','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t5','Lim Sreypov','លឹម ស្រីពៅ',true,'approved',array['cctv','networking']::text[],4.9,74,6,15,'online',11.5723,104.9357,'Daun Penh',array['CCTV install','NVR / DVR','Remote viewing','Mesh Wi-Fi']::text[],'CCTV and Wi-Fi installer for homes, shops and small offices. Remote viewing setup on your phone included.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',187,5,'[{"id":"p51","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p52","title":"Shop installation","tone":"#e3ece7"},{"id":"p53","title":"Before / after","tone":"#b9f3d0"},{"id":"p54","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r5a','t5','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r5b','t5','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r5c','t5','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t6','Meas Vanna','មាស វណ្ណា',false,'under_review',array['motorbike-repair']::text[],4.5,52,4,3,'away',11.5389,104.9402,'Chamkar Mon',array['Engine service','Flat tyre','Battery','Brakes']::text[],'Mobile motorbike mechanic — I come to you for flat tyres, batteries and basic servicing.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',140,12,'[{"id":"p61","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p62","title":"Shop installation","tone":"#e3ece7"},{"id":"p63","title":"Before / after","tone":"#b9f3d0"},{"id":"p64","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r6a','t6','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r6b','t6','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r6c','t6','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t7','Phan Sokha','ផាន់ សុខា',true,'approved',array['construction-painting','general-maintenance']::text[],4.7,88,13,null,'online',11.5531,104.9073,'7 Makara',array['Interior painting','Tiling','Ceiling repair','Waterproofing']::text[],'Painting, tiling and small renovation work. Free inspection and written quotation.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',302,15,'[{"id":"p71","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p72","title":"Shop installation","tone":"#e3ece7"},{"id":"p73","title":"Before / after","tone":"#b9f3d0"},{"id":"p74","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r7a','t7','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r7b','t7','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r7c','t7','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t8','Touch Bunthoeun','ទូច ប៊ុនធឿន',true,'approved',array['electrical','air-conditioning']::text[],4.4,39,3,6,'online',11.5804,104.9188,'Russey Keo',array['Fans & lights','Sockets','AC cleaning']::text[],'Electrical and AC cleaning for homes in the north of the city.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',96,8,'[{"id":"p81","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p82","title":"Shop installation","tone":"#e3ece7"},{"id":"p83","title":"Before / after","tone":"#b9f3d0"},{"id":"p84","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r8a','t8','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r8b','t8','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r8c','t8','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t9','Ouk Chenda','អ៊ុក ចិន្តា',true,'approved',array['home-appliances']::text[],4.8,61,8,9,'offline',11.5354,104.9251,'Chamkar Mon',array['Washing machines','Microwaves','Rice cookers','TV repair']::text[],'Appliance repair specialist — washing machines, TVs and kitchen appliances.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',210,10,'[{"id":"p91","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p92","title":"Shop installation","tone":"#e3ece7"},{"id":"p93","title":"Before / after","tone":"#b9f3d0"},{"id":"p94","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r9a','t9','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r9b','t9','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r9c','t9','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.technicians (id,name,name_km,verified,verification_status,categories,rating,review_count,years_experience,starting_price,work_status,lat,lng,district,skills,bio,service_areas,working_hours,completed_jobs,response_minutes,portfolio) values ('t10','Seng Pisey','សេង ពិសី',true,'approved',array['plumbing','general-maintenance']::text[],4.6,47,6,6,'online',11.5627,104.942,'Daun Penh',array['Taps & toilets','Pipe repair','Door locks']::text[],'General handyman and plumber for apartments along the riverside.',array['Chamkar Mon','Daun Penh','Boeng Keng Kang']::text[],'Mon–Sat · 07:30–18:00',133,6,'[{"id":"p101","title":"Panel rewiring","tone":"#cfe9db"},{"id":"p102","title":"Shop installation","tone":"#e3ece7"},{"id":"p103","title":"Before / after","tone":"#b9f3d0"},{"id":"p104","title":"Maintenance visit","tone":"#dfe8f0"}]'::jsonb) on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r10a','t10','Sopheap K.',5,'Arrived on time and explained the problem clearly. Fair price.','2026-11-12T09:20:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r10b','t10','Dara M.',4,'Good work, cleaned up after the job. Would hire again.','2026-10-28T15:05:00+07:00') on conflict (id) do nothing;
insert into public.reviews (id,technician_id,author,rating,comment,created_at) values ('r10c','t10','Chenda L.',5,'Very professional and quick to reply on chat.','2026-10-03T11:40:00+07:00') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j1','FN-24081','Breaker keeps tripping in kitchen','electrical','pending','cu-j1','Sopheap Keo','t1','Chamkar Mon','2026-11-25T09:00:00+07:00','2026-11-24T20:12:00+07:00',null,1.2,'Main breaker trips whenever the rice cooker and kettle are on together. Started yesterday.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j2','FN-24079','Install 3 ceiling lights','electrical','pending','cu-j2','Rathana Chea','t1','Daun Penh','2026-11-25T14:00:00+07:00','2026-11-24T18:40:00+07:00',null,0.6,'New apartment, lights already bought. Need them installed in living room.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j3','FN-24072','No power on second floor','electrical','on_the_way','c1','Visal Nhem','t1','Boeng Keng Kang','2026-11-24T16:30:00+07:00','2026-11-24T13:05:00+07:00',null,2.4,'All sockets upstairs stopped working after the rain.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j4','FN-24066','Replace water-heater wiring','electrical','accepted','cu-j4','Monika Sar','t1','Toul Kork','2026-11-26T08:30:00+07:00','2026-11-23T10:15:00+07:00',null,3.8,'Wiring to shower heater is burnt near the switch.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j5','FN-24051','Shop lighting fault','electrical','working','cu-j5','Bopha Ly','t1','Daun Penh','2026-11-24T10:00:00+07:00','2026-11-23T19:22:00+07:00',null,0.9,'Half the shop lights flicker and turn off.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j6','FN-24040','Socket replacement × 4','electrical','completed','cu-j6','Pisey Hun','t1','Chamkar Mon','2026-11-23T15:00:00+07:00','2026-11-22T09:10:00+07:00',22,1.6,'Old sockets loose and sparking.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j7','FN-24033','Inverter installation','electrical','completed','cu-j7','Kosal Prak','t1','Sen Sok','2026-11-22T09:00:00+07:00','2026-11-20T11:45:00+07:00',45,6.1,'Install backup inverter for fridge and router.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j8','FN-24027','Fan not spinning','electrical','cancelled','cu-j8','Leakhena Tep','t1','Daun Penh','2026-11-21T17:00:00+07:00','2026-11-21T12:00:00+07:00',null,1.1,'Ceiling fan hums but does not spin.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('j9','FN-24018','Meter box inspection','electrical','awaiting_confirmation','cu-j9','Narith Sam','t1','Chamkar Mon','2026-11-24T08:00:00+07:00','2026-11-23T08:00:00+07:00',18,1.4,'Burning smell from meter box.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('c2','FN-24060','AC not cooling','air-conditioning','accepted','c1','Preview Customer','t2','Chamkar Mon','2026-11-26T10:00:00+07:00','2026-11-24T08:00:00+07:00',null,0.8,'Bedroom AC blows warm air.') on conflict (id) do nothing;
insert into public.jobs (id,code,title,category,status,customer_id,customer_name,technician_id,district,scheduled_for,created_at,amount,distance_km,description) values ('c3','FN-23990','Router setup for new apartment','networking','completed','c1','Preview Customer','t5','Daun Penh','2026-11-18T18:00:00+07:00','2026-11-17T09:00:00+07:00',15,1.9,'Set up mesh Wi-Fi across two floors.') on conflict (id) do nothing;
insert into public.job_status_history (job_id, from_status, to_status) select id, null, status from public.jobs j where not exists (select 1 from public.job_status_history h where h.job_id = j.id);
commit;

notify pgrst, 'reload schema';
select (select count(*) from public.technicians) as technicians, (select count(*) from public.reviews) as reviews, (select count(*) from public.jobs) as jobs;
