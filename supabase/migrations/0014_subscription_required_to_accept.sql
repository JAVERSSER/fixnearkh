-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians need an active subscription to accept jobs
-- Run in Supabase Dashboard → SQL Editor after 0013. Safe to re-run.
--
-- A job can only move to 'accepted' when its technician has paid up past
-- today (see 0013_technician_subscriptions.sql). This is a trigger on jobs,
-- so it holds for transition_job and any other way a job gets accepted.
-- Jobs the technician already accepted can still be finished.
--
-- Technicians who have never paid are blocked too: record their first
-- payment in Admin → Subscriptions before running this.
-- ─────────────────────────────────────────────────────────────

begin;

-- True when the technician's latest paid period ends after today.
create or replace function public.technician_subscription_active(p_technician_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(max(period_end) > current_date, false)
  from public.technician_subscription_payments
  where technician_id = p_technician_id;
$$;

create or replace function public.require_subscription_to_accept()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'accepted' and old.status is distinct from 'accepted'
     and not public.technician_subscription_active(new.technician_id) then
    raise exception 'Your FixNear subscription has expired. Renew it ($5/month) to accept new jobs.'
      using errcode = 'P0001', hint = 'subscription';
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_require_subscription on public.jobs;
create trigger jobs_require_subscription
  before update of status on public.jobs
  for each row execute function public.require_subscription_to_accept();

revoke all on function public.technician_subscription_active(text) from public, anon;
revoke all on function public.require_subscription_to_accept() from public, anon, authenticated;
grant execute on function public.technician_subscription_active(text) to authenticated;

commit;

notify pgrst, 'reload schema';
