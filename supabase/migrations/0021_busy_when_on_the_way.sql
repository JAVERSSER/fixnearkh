-- ─────────────────────────────────────────────────────────────
-- FixNear KH — "On the way" sets the technician to Busy
-- Run in Supabase Dashboard → SQL Editor after 0020. Safe to re-run.
--
-- When a job moves to 'on_the_way', its technician's work_status becomes
-- 'busy': new requests pause, and the technician app shares their live GPS
-- (0020) so the customer can track them on the booking page.
-- A trigger, so it holds however the job is moved (transition_job or otherwise).
-- The technician switches back to Online themselves when they're free.
-- ─────────────────────────────────────────────────────────────

begin;

create or replace function public.busy_when_on_the_way()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' then
    update public.technicians
       set work_status = 'busy'
     where id = new.technician_id
       and verification_status = 'approved'
       and work_status <> 'busy';
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_busy_when_on_the_way on public.jobs;
create trigger jobs_busy_when_on_the_way
  after update of status on public.jobs
  for each row execute function public.busy_when_on_the_way();

revoke all on function public.busy_when_on_the_way() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
