-- One customer, many technicians, one job.
--
-- A customer may send the same kind of request (same category) to several
-- technicians. The first technician to accept gets the job; the customer's
-- other *pending* requests in that category are closed automatically with
-- cancelled_by = 'system'. Two technicians accepting at the same moment can't
-- both win: the whole group of pending requests is locked (in id order, so no
-- deadlock) before anything changes.
--
-- Run after 0005_technician_auth.sql (this replaces its transition_job).

begin;

-- 'system' = closed automatically because another technician accepted.
alter table public.jobs drop constraint if exists jobs_cancelled_by_check;
alter table public.jobs add constraint jobs_cancelled_by_check
  check (cancelled_by in ('customer', 'technician', 'system'));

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
  v_peer record;
begin
  if p_to = 'accepted' then
    -- Lock every pending request in this customer's category group, own job
    -- included, always in id order. A second technician accepting at the same
    -- time waits here, then sees their request is no longer pending.
    perform 1
    from public.jobs g
    where g.status = 'pending'
      and (g.customer_id, g.category) = (select j.customer_id, j.category from public.jobs j where j.id = p_job_id)
    order by g.id
    for update;
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or not public.is_current_technician(v_job.technician_id) then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status = 'cancelled' and v_job.cancelled_by = 'system' then
    raise exception 'Another technician already accepted this request' using errcode = 'P0001', hint = 'taken';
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

  if p_to = 'accepted' then
    -- First accept wins: close the customer's other pending requests for this kind of job.
    for v_peer in
      update public.jobs set
        status        = 'cancelled',
        cancelled_by  = 'system',
        cancelled_at  = now(),
        reject_reason = 'Another technician accepted this request.',
        updated_at    = now()
      where status = 'pending'
        and customer_id = v_job.customer_id
        and category = v_job.category
        and id <> v_job.id
      returning id
    loop
      insert into public.job_status_history (job_id, from_status, to_status) values (v_peer.id, 'pending', 'cancelled');
    end loop;
  end if;

  return v_job;
end;
$$;

revoke all on function public.transition_job(text, text, numeric, text) from public, anon;
grant execute on function public.transition_job(text, text, numeric, text) to authenticated;

commit;

notify pgrst, 'reload schema';
