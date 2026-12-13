-- ─────────────────────────────────────────────────────────────
-- FixNear KH — the customer confirms the finished job and its price
-- Run in Supabase Dashboard → SQL Editor after 0001–0011. Safe to re-run.
--
-- After the technician presses "Job done" the job is awaiting_confirmation.
-- The customer then either
--   • confirms → completed, or
--   • reports a problem (wrong price, not fixed, …) → disputed, with a reason
--     an admin can read.
-- Same trust model as cancel_service_request (0004): the customer app has no
-- sign-in yet, so its server passes the customer id and this checks it.
-- ─────────────────────────────────────────────────────────────

begin;

alter table public.jobs add column if not exists dispute_reason text;
alter table public.jobs add column if not exists confirmed_at   timestamptz;
alter table public.jobs drop constraint if exists jobs_dispute_reason_check;
alter table public.jobs add constraint jobs_dispute_reason_check
  check (dispute_reason is null or char_length(dispute_reason) between 3 and 300);

create or replace function public.confirm_job_completion(
  p_job_id      text,
  p_customer_id text
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.jobs;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status <> 'awaiting_confirmation' then
    raise exception 'This job is not waiting for your confirmation (status: %)', v_job.status using errcode = '22023';
  end if;
  if v_job.amount is null or v_job.amount <= 0 then
    raise exception 'The technician has not set a price yet' using errcode = '22023';
  end if;

  update public.jobs set status = 'completed', confirmed_at = now(), updated_at = now()
  where id = p_job_id
  returning * into v_job;

  insert into public.job_status_history (job_id, from_status, to_status) values (p_job_id, 'awaiting_confirmation', 'completed');
  return v_job;
end;
$$;

create or replace function public.dispute_job_completion(
  p_job_id      text,
  p_customer_id text,
  p_reason      text
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job public.jobs;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status <> 'awaiting_confirmation' then
    raise exception 'This job is not waiting for your confirmation (status: %)', v_job.status using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Please give a reason (3–300 characters)' using errcode = '22023';
  end if;

  update public.jobs set status = 'disputed', dispute_reason = trim(p_reason), updated_at = now()
  where id = p_job_id
  returning * into v_job;

  insert into public.job_status_history (job_id, from_status, to_status) values (p_job_id, 'awaiting_confirmation', 'disputed');
  return v_job;
end;
$$;

revoke all on function public.confirm_job_completion(text, text) from public;
revoke all on function public.dispute_job_completion(text, text, text) from public;
grant execute on function public.confirm_job_completion(text, text) to anon, authenticated;
grant execute on function public.dispute_job_completion(text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
