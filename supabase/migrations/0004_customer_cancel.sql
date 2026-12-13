-- ─────────────────────────────────────────────────────────────
-- FixNear KH — customers can cancel their own service requests
-- Run in Supabase Dashboard → SQL Editor after 0001–0003. Safe to re-run.
--
-- Rule (mirrors packages/core/src/job-status.ts CUSTOMER_CANCELLABLE):
-- a customer may cancel while the job is pending, accepted or on the way.
-- Once the technician has arrived, it can only be resolved as a dispute.
-- ─────────────────────────────────────────────────────────────

alter table public.jobs add column if not exists cancelled_by text
  check (cancelled_by in ('customer', 'technician'));
alter table public.jobs add column if not exists cancelled_at timestamptz;

-- Technician declines/cancellations made before this migration.
update public.jobs set cancelled_by = 'technician', cancelled_at = coalesce(cancelled_at, updated_at)
where status = 'cancelled' and cancelled_by is null;

create or replace function public.cancel_service_request(
  p_job_id      text,
  p_customer_id text,
  p_reason      text
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job  public.jobs;
  v_from text;
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status not in ('pending', 'accepted', 'on_the_way') then
    raise exception 'This job can no longer be cancelled (status: %)', v_job.status using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'Please give a reason (3–300 characters)' using errcode = '22023';
  end if;
  v_from := v_job.status;

  update public.jobs set
    status        = 'cancelled',
    reject_reason = trim(p_reason),
    cancelled_by  = 'customer',
    cancelled_at  = now(),
    updated_at    = now()
  where id = p_job_id
  returning * into v_job;

  insert into public.job_status_history (job_id, from_status, to_status) values (p_job_id, v_from, 'cancelled');
  return v_job;
end;
$$;

-- Technician declines through transition_job: record who cancelled.
create or replace function public.mark_technician_cancel()
returns trigger language plpgsql as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' and new.cancelled_by is null then
    new.cancelled_by := 'technician';
    new.cancelled_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists jobs_mark_technician_cancel on public.jobs;
create trigger jobs_mark_technician_cancel before update on public.jobs
  for each row execute function public.mark_technician_cancel();

revoke all on function public.cancel_service_request(text, text, text) from public;
revoke all on function public.mark_technician_cancel() from public, anon, authenticated;
grant execute on function public.cancel_service_request(text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
