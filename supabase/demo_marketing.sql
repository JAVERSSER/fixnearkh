-- ─────────────────────────────────────────────────────────────
-- FixNear KH — demo promotions and coupons for testing (NOT for production)
-- Run in Supabase Dashboard → SQL Editor AFTER migrations/0025–0028.
-- Safe to re-run: deletes and recreates these exact promotions/coupons
-- (matched by title / code); anything else you created is left alone.
--
-- Live now (Dec 2026), so you can test right away:
--   Promotion  "Small Fixes, Small Price"   customers, $2 off jobs $5–$15
--   Coupons    WELCOME5, FIXNEAR10, AC15     customers
--   Coupons    NEWTECH, REFER2               technicians (subscription)
-- Starting later: Khmer New Year AC Cleaning (Apr), Rainy Season Plumbing (Jun),
-- New Year Subscription Deal (Jan), CCTV & Wi-Fi Technician Drive (Feb).
--
-- Remember: only one discount per job/payment — the bigger of coupon or promotion.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- Check the marketing migrations are up to date ----------
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'promotions' and column_name = 'max_amount')
     or not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'coupons' and column_name = 'max_amount')
     or not exists (select 1 from information_schema.tables
                    where table_schema = 'public' and table_name = 'discount_redemptions') then
    raise exception 'Marketing tables are out of date. Run migrations 0025, 0026, 0027 and 0028 again (all safe to re-run), then this file.';
  end if;
end $$;

-- ---------- Clean up earlier runs ----------
delete from public.promotions where title in (
  'Khmer New Year AC Cleaning',
  'Small Fixes, Small Price',
  'Rainy Season Plumbing',
  'New Year Subscription Deal',
  'CCTV & Wi-Fi Technician Drive'
);

delete from public.coupons where code in ('WELCOME5', 'AC15', 'FIXNEAR10', 'NEWTECH', 'REFER2');

-- ---------- Promotions ----------
-- For customers: off the job price at the confirm step (FixNear pays the technician back).
-- For technicians: off the $5/month subscription.
insert into public.promotions
  (title, description, discount_type, discount_value, max_discount, min_amount, max_amount,
   audience, categories, starts_on, ends_on, active)
values
  ('Khmer New Year AC Cleaning',
   'Get your air conditioner cleaned before the hot season: 20% off, up to $5.',
   'percent', 20, 5, 0, null,
   'customer', array['air-conditioning'], '2027-04-01', '2027-04-20', true),

  ('Small Fixes, Small Price',
   '$2 off any small job priced between $5 and $15.',
   'fixed', 2, null, 5, 15,
   'customer', '{}', '2026-12-01', '2027-01-15', true),

  ('Rainy Season Plumbing',
   'Leaks and blocked drains: 10% off plumbing jobs of $10 or more, up to $3.',
   'percent', 10, 3, 10, null,
   'customer', array['plumbing'], '2027-06-01', '2027-08-31', true),

  ('New Year Subscription Deal',
   'January subscription for $3 instead of $5 (40% off).',
   'percent', 40, null, 0, null,
   'technician', '{}', '2027-01-01', '2027-01-31', true),

  ('CCTV & Wi-Fi Technician Drive',
   '$1 off the February subscription for technicians who offer CCTV or networking.',
   'fixed', 1, null, 0, null,
   'technician', array['cctv', 'networking'], '2027-02-01', '2027-02-28', true);

-- ---------- Coupons ----------
-- max_uses null = unlimited. per_customer = per customer, or per technician.
insert into public.coupons
  (code, description, discount_type, discount_value, max_discount, min_amount, max_amount,
   max_uses, per_customer, audience, categories, starts_on, ends_on, active)
values
  ('WELCOME5',
   'Welcome gift: $5 off your first job of $15 or more.',
   'fixed', 5, null, 15, null,
   null, 1, 'customer', '{}', '2026-12-01', null, true),

  ('AC15',
   '15% off air-conditioning jobs, up to $4. First 200 customers.',
   'percent', 15, 4, 0, null,
   200, 1, 'customer', array['air-conditioning'], '2026-12-01', '2027-04-30', true),

  ('FIXNEAR10',
   '10% off jobs up to $30 (max $3 off). Use twice.',
   'percent', 10, 3, 0, 30,
   500, 2, 'customer', '{}', '2026-12-01', '2027-01-31', true),

  ('NEWTECH',
   'New technicians: first month of the subscription free.',
   'percent', 100, null, 0, null,
   null, 1, 'technician', '{}', '2026-12-01', null, true),

  ('REFER2',
   '$2 off the subscription, up to 3 times per technician.',
   'fixed', 2, null, 0, null,
   null, 3, 'technician', '{}', '2026-12-01', null, true);

commit;

-- Check what was created
select 'promotion' as kind, title as name, audience, discount_type, discount_value, starts_on, ends_on
from public.promotions
where title in ('Khmer New Year AC Cleaning', 'Small Fixes, Small Price', 'Rainy Season Plumbing',
                'New Year Subscription Deal', 'CCTV & Wi-Fi Technician Drive')
union all
select 'coupon', code, audience, discount_type, discount_value, starts_on, ends_on
from public.coupons
where code in ('WELCOME5', 'AC15', 'FIXNEAR10', 'NEWTECH', 'REFER2')
order by kind, audience, name;
