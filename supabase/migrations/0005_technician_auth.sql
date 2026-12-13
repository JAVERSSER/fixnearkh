-- ─────────────────────────────────────────────────────────────
-- FixNear KH — job actions belong to the signed-in technician
-- Run in Supabase Dashboard → SQL Editor after 0001–0004. Safe to re-run.
--
-- The technician app now uses the signed-in account (profiles.technician_id).
-- This makes the database enforce the same thing: only the technician a job
-- is assigned to — signed in — can move it along, quote it or record cash.
-- Customers still cancel through cancel_service_request (0004).
-- ─────────────────────────────────────────────────────────────

-- True when the caller is signed in and linked to this technician.
create or replace function public.is_current_technician(p_technician_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and technician_id = p_technician_id
  );
$$;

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
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or not public.is_current_technician(v_job.technician_id) then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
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
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or not public.is_current_technician(v_job.technician_id) then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  update public.jobs set
    quote         = coalesce(p_quote, quote),
    cash_received = coalesce(p_cash_received, cash_received),
    updated_at    = now()
  where id = p_job_id
  returning * into v_job;
  return v_job;
end;
$$;

-- Signed-in users only (anon could call these before).
revoke all on function public.is_current_technician(text) from public, anon, authenticated;
revoke all on function public.transition_job(text, text, numeric, text) from public, anon;
revoke all on function public.update_job_details(text, numeric, boolean) from public, anon;
grant execute on function public.transition_job(text, text, numeric, text) to authenticated;
grant execute on function public.update_job_details(text, numeric, boolean) to authenticated;

notify pgrst, 'reload schema';
