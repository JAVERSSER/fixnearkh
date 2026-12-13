-- TESTING ONLY: deletes every job (service request) so you can test again
-- from an empty board. Never run this on production.
--
-- Clears it for everyone at once: the customer's "My jobs", the technician's
-- board and dashboard, and the admin's recent jobs. Status history and saved
-- addresses go with each job (on delete cascade). Technicians, reviews,
-- accounts, chats and calls are kept.
--
-- Run in Supabase Dashboard → SQL Editor. Then reload the apps.

begin;

delete from public.jobs;  -- cascades to job_status_history and job_addresses

-- Job codes start again at FN-24100.
alter sequence public.job_code_seq restart with 24100;

commit;

-- Should show 0.
select count(*) as jobs_left from public.jobs;
