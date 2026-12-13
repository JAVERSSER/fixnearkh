-- ─────────────────────────────────────────────────────────────
-- FixNear KH — customers only find technicians with an active subscription
-- Run in Supabase Dashboard → SQL Editor after 0013 (needs its payments
-- table). Works with or without 0014. Safe to re-run.
--
-- • discoverable_technicians()  what customer search shows: technicians whose
--                                subscription is paid up past today.
-- • A trigger refuses new requests (made through the app) to a technician
--   without one, so an old profile link or bookmark can't get around search.
-- The technicians table itself stays readable, so past bookings and chats
-- still show the technician's name and photo.
-- ─────────────────────────────────────────────────────────────

begin;

-- Same as in 0014, repeated so this file also works on its own.
-- True when the technician's latest paid period ends after today.
create or replace function public.technician_subscription_active(p_technician_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(max(period_end) > current_date, false)
  from public.technician_subscription_payments
  where technician_id = p_technician_id;
$$;
revoke all on function public.technician_subscription_active(text) from public;
grant execute on function public.technician_subscription_active(text) to authenticated;

create or replace function public.discoverable_technicians()
returns setof public.technicians language sql stable security definer set search_path = '' as $$
  select t.*
  from public.technicians t
  where public.technician_subscription_active(t.id)
  order by t.rating desc;
$$;

create or replace function public.require_subscription_for_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Only requests made through the app (they carry a request JWT). seed.sql and
  -- the demo scripts, run in the SQL Editor, insert jobs directly and must keep working.
  if coalesce(current_setting('request.jwt.claims', true), '') = '' then
    return new;
  end if;
  if not public.technician_subscription_active(new.technician_id) then
    raise exception 'This technician isn''t taking new requests right now. Please choose another technician.'
      using errcode = 'P0001', hint = 'subscription';
  end if;
  return new;
end;
$$;

drop trigger if exists jobs_require_subscription_on_request on public.jobs;
create trigger jobs_require_subscription_on_request
  before insert on public.jobs
  for each row execute function public.require_subscription_for_request();

-- Customers browse signed out, so search must work for anon too.
grant execute on function public.technician_subscription_active(text) to anon;
revoke all on function public.discoverable_technicians() from public;
revoke all on function public.require_subscription_for_request() from public, anon, authenticated;
grant execute on function public.discoverable_technicians() to anon, authenticated;

commit;

notify pgrst, 'reload schema';
