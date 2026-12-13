-- ─────────────────────────────────────────────────────────────
-- FixNear KH — "Job done" sets the technician back to Online
-- Run in Supabase Dashboard → SQL Editor after 0021. Safe to re-run.
--
-- When a job moves to 'awaiting_confirmation' (the technician pressed Job done),
-- a Busy technician goes back to Online so they receive new requests again —
-- unless they still have another job on the way, arrived or in progress.
-- Away/Offline are the technician's own choice and are left alone.
-- ─────────────────────────────────────────────────────────────

begin;

create or replace function public.online_when_job_done()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'awaiting_confirmation' and old.status is distinct from 'awaiting_confirmation'
     and not exists (
       select 1 from public.jobs j
       where j.technician_id = new.technician_id
         and j.id <> new.id
         and j.status in ('on_the_way','arrived','working')
     ) then
    update public.technicians
       set work_status = 'online'
     where id = new.technician_id
       and verification_status = 'approved'
       and work_status = 'busy';
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_online_when_job_done on public.jobs;
create trigger jobs_online_when_job_done
  after update of status on public.jobs
  for each row execute function public.online_when_job_done();

revoke all on function public.online_when_job_done() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
