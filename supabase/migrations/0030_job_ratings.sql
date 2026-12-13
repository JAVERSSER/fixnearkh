-- ─────────────────────────────────────────────────────────────
-- FixNear KH — customers rate the technician after a job, and the
-- monthly "top technicians" ranking FixNear uses to reward the top 3.
-- Run in Supabase Dashboard → SQL Editor after 0001–0029. Safe to re-run.
--
-- • When a job is completed (technician pressed "Job done" AND the customer
--   confirmed), the customer can rate it once: 1–5 stars + optional comment.
-- • rate_job() saves the rating on the job, adds it to the technician's
--   public reviews, and recalculates technicians.rating / review_count.
-- • top_rated_technicians(month) ranks technicians by the ratings they got
--   that month (Phnom Penh time). Only technicians with at least
--   p_min_ratings ratings are eligible, so one lucky 5★ can't win.
--   Order: average stars, then number of ratings, then number of 5★,
--   then who reached it first.
-- Same trust model as confirm_job_completion (0012): the customer app has no
-- sign-in yet, so its server passes the customer id and this checks it.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. The rating lives on the job ----------
alter table public.jobs add column if not exists customer_rating smallint;
alter table public.jobs add column if not exists customer_review text;
alter table public.jobs add column if not exists rated_at        timestamptz;
alter table public.jobs drop constraint if exists jobs_customer_rating_check;
alter table public.jobs add constraint jobs_customer_rating_check
  check (customer_rating is null or customer_rating between 1 and 5);
alter table public.jobs drop constraint if exists jobs_customer_review_check;
alter table public.jobs add constraint jobs_customer_review_check
  check (customer_review is null or char_length(customer_review) <= 500);

create index if not exists jobs_rated_at_idx on public.jobs(rated_at) where customer_rating is not null;

-- ---------- 2. …and in the technician's public reviews ----------
alter table public.reviews add column if not exists job_id text references public.jobs(id) on delete cascade;
create unique index if not exists reviews_job_unique on public.reviews(job_id) where job_id is not null;

-- ---------- 3. The customer rates a completed job (once) ----------
create or replace function public.rate_job(
  p_job_id      text,
  p_customer_id text,
  p_rating      integer,
  p_comment     text default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job     public.jobs;
  v_comment text := nullif(trim(coalesce(p_comment, '')), '');
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status <> 'completed' then
    raise exception 'You can rate a job once it is completed (status: %)', v_job.status using errcode = '22023';
  end if;
  if v_job.customer_rating is not null then
    raise exception 'You already rated this job' using errcode = '23505';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars' using errcode = '22023';
  end if;
  if v_comment is not null and char_length(v_comment) > 500 then
    raise exception 'Comment is too long (500 characters max)' using errcode = '22023';
  end if;

  update public.jobs
     set customer_rating = p_rating, customer_review = v_comment, rated_at = now()
   where id = p_job_id
  returning * into v_job;

  insert into public.reviews (technician_id, author, rating, comment, job_id)
  values (v_job.technician_id, v_job.customer_name, p_rating, coalesce(v_comment, ''), p_job_id);

  update public.technicians t
     set rating       = coalesce((select round(avg(r.rating)::numeric, 1) from public.reviews r where r.technician_id = t.id), 0),
         review_count = (select count(*) from public.reviews r where r.technician_id = t.id)
   where t.id = v_job.technician_id;

  return v_job;
end;
$$;

-- ---------- 4. Monthly ranking for rewards ----------
drop function if exists public.top_rated_technicians(date, integer, integer);

create or replace function public.top_rated_technicians(
  p_month       date    default null,  -- any day in the month; null = this month (Phnom Penh)
  p_min_ratings integer default 3,
  p_limit       integer default 50
) returns table (
  rank          integer,   -- null when not eligible (too few ratings)
  technician_id text,
  name          text,
  photo_url     text,
  district      text,
  ratings       integer,
  avg_rating    numeric,
  five_stars    integer,
  eligible      boolean
)
language plpgsql stable security definer set search_path = public as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Phnom_Penh')::date)::timestamp)::date;
  v_from  timestamptz := v_month::timestamp at time zone 'Asia/Phnom_Penh';
  v_to    timestamptz := (v_month + interval '1 month')::timestamp at time zone 'Asia/Phnom_Penh';
begin
  return query
  with stats as (
    select j.technician_id                                      as tid,
           count(*)::integer                                    as n,
           round(avg(j.customer_rating)::numeric, 2)            as avg_r,
           count(*) filter (where j.customer_rating = 5)::integer as fives,
           max(j.rated_at)                                      as last_at
      from public.jobs j
     where j.status = 'completed'          -- a job disputed later no longer counts
       and j.customer_rating is not null
       and j.rated_at >= v_from and j.rated_at < v_to
     group by j.technician_id
  ), ranked as (
    select s.*, (s.n >= greatest(coalesce(p_min_ratings, 1), 1)) as ok
      from stats s
  )
  select case when r.ok then (row_number() over (partition by r.ok order by r.avg_r desc, r.n desc, r.fives desc, r.last_at asc))::integer end,
         t.id, t.name, t.photo_url, t.district,
         r.n, r.avg_r, r.fives, r.ok
    from ranked r
    join public.technicians t on t.id = r.tid
   order by r.ok desc, r.avg_r desc, r.n desc, r.fives desc, r.last_at asc
   limit greatest(coalesce(p_limit, 50), 1);
end;
$$;

-- ---------- Grants ----------
revoke all on function public.rate_job(text, text, integer, text) from public;
revoke all on function public.top_rated_technicians(date, integer, integer) from public;
grant execute on function public.rate_job(text, text, integer, text) to anon, authenticated;
-- Names, districts and star averages are already public on technician profiles.
grant execute on function public.top_rated_technicians(date, integer, integer) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
