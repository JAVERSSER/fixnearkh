-- ─────────────────────────────────────────────────────────────
-- FixNear KH — demo subscriptions so customers can find technicians (NOT for production)
-- Run in Supabase Dashboard → SQL Editor AFTER migrations 0013 and 0015.
--
-- Since 0015, the customer app only shows technicians whose $5/month
-- subscription is paid up past today. Fresh demo data has no payments, so the
-- map and search are empty. This gives every technician without an active
-- subscription a 12-month demo payment starting today.
--
-- Technicians who are already paid up are left alone. Safe to re-run; run it
-- again when the demo periods run out or after adding technicians.
--
-- To test the "hidden when unsubscribed" rule, delete one technician's rows:
--   delete from public.technician_subscription_payments where technician_id = 't3';
-- ─────────────────────────────────────────────────────────────

begin;

insert into public.technician_subscription_payments
  (technician_id, months, amount, method, period_start, period_end, note)
select t.id, 12, 60.00, 'other', current_date, (current_date + interval '12 months')::date, 'Demo subscription (demo_subscriptions.sql)'
from public.technicians t
where not public.technician_subscription_active(t.id);

commit;

-- Every technician and whether customers can find them now.
select t.id as technician, t.name, max(p.period_end) as paid_until,
       public.technician_subscription_active(t.id) as visible_to_customers
from public.technicians t
left join public.technician_subscription_payments p on p.technician_id = t.id
group by t.id, t.name
order by length(t.id), t.id;
