-- ─────────────────────────────────────────────────────────────
-- FixNear KH — promotions and coupons for technicians' subscriptions
-- Run in Supabase Dashboard → SQL Editor after 0013, 0016, 0025 and 0026. Safe to re-run.
--
-- Marketing creates promotions/coupons with audience 'technician' (0025).
-- They take money off the FixNear subscription ($5 × months), the same way
-- customer ones take money off a job:
--   • technician promotions apply by themselves, month by month: each month
--     paid for gets the best promotion running on the day that month starts,
--     so a technician can pay ahead (this month + next) to get next month's
--     promotion. technician_promotions() lists live and upcoming ones;
--   • a coupon code replaces it if it saves more (they don't stack);
--   • categories = only technicians who offer one of those categories.
-- Both ways of paying use them:
--   • the technician paying online with ABA: start_subscription_checkout()
--     now takes a coupon code and prices the checkout after the discount.
--     A checkout that comes to $0 (e.g. a "first month free" code) is
--     completed by the app's server without going to ABA.
--   • finance staff recording a payment: record_subscription_payment() also
--     takes a code and applies the best promotion.
-- Each discounted payment is a row in discount_redemptions (audience
-- 'technician'), which enforces coupon total uses and uses per technician.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Columns ----------
alter table public.technician_subscription_payments add column if not exists discount numeric(10,2) not null default 0;
alter table public.technician_subscription_payments add column if not exists discount_label text;

alter table public.subscription_checkouts add column if not exists list_amount   numeric(10,2);
alter table public.subscription_checkouts add column if not exists discount      numeric(10,2) not null default 0;
alter table public.subscription_checkouts add column if not exists discount_label text;
alter table public.subscription_checkouts add column if not exists promotion_id  uuid references public.promotions(id) on delete set null;
alter table public.subscription_checkouts add column if not exists coupon_id     uuid references public.coupons(id) on delete set null;
-- A fully discounted checkout costs $0.
alter table public.subscription_checkouts drop constraint if exists subscription_checkouts_amount_check;
alter table public.subscription_checkouts add constraint subscription_checkouts_amount_check check (amount >= 0);

-- Redemptions: a job (customer) or a subscription payment (technician).
alter table public.discount_redemptions add column if not exists audience text not null default 'customer' check (audience in ('customer', 'technician'));
alter table public.discount_redemptions add column if not exists technician_id text references public.technicians(id) on delete cascade;
alter table public.discount_redemptions add column if not exists payment_id bigint unique references public.technician_subscription_payments(id) on delete cascade;
alter table public.discount_redemptions alter column job_id drop not null;
alter table public.discount_redemptions alter column customer_id drop not null;
alter table public.discount_redemptions drop constraint if exists discount_redemptions_target_check;
alter table public.discount_redemptions add constraint discount_redemptions_target_check
  check ((audience = 'customer' and job_id is not null and customer_id is not null)
      or (audience = 'technician' and payment_id is not null and technician_id is not null));
create index if not exists discount_redemptions_coupon_tech_idx on public.discount_redemptions (coupon_id, technician_id);

-- ---------- 2. Quote (internal) ----------
-- coupon_error codes, as in 0026: invalid · expired · category · min_amount · max_amount · used_up · already_used · promotion_better
drop function if exists public.subscription_discount_quote(text, integer, text);
drop function if exists public.quote_subscription_discount(integer, text);
drop function if exists public.admin_quote_subscription_discount(text, integer, text);
create or replace function public.subscription_discount_quote(p_technician_id text, p_months integer, p_coupon_code text default null)
returns table (
  amount numeric, promotion_id uuid, promotion_title text, promotion_discount numeric,
  coupon_id uuid, coupon_code text, coupon_discount numeric, coupon_error text, coupon_min_amount numeric, coupon_max_amount numeric,
  applied text, discount numeric, total numeric, promotion_months integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c_price constant numeric(10,2) := 5.00;  -- keep in step with 0013, 0016 and SUBSCRIPTION_PRICE_USD
  v_cats   text[];
  v_amount numeric;
  v_until  date;
  v_start  date;
  v_month  date;
  v_pid    uuid;
  v_ptitle text;
  v_pdisc  numeric;
  v_titles text[] := '{}';
  v_c      public.coupons;
  v_today  date := (now() at time zone 'Asia/Phnom_Penh')::date;
  v_code   text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
begin
  if p_months is null or p_months not between 1 and 12 then
    raise exception 'Choose between 1 and 12 months.' using errcode = '22023';
  end if;
  select t.categories into v_cats from public.technicians t where t.id = p_technician_id;
  if not found then
    raise exception 'Technician not found' using errcode = 'P0002';
  end if;
  v_cats := coalesce(v_cats, '{}');
  v_amount := c_price * p_months;

  amount := v_amount;
  promotion_discount := 0;
  promotion_months := 0;
  coupon_discount := 0;

  -- Promotions are priced month by month: each month of the payment gets the
  -- best technician promotion running on the day that month starts. So paying
  -- now for this month + next month gets next month's promotion on next month.
  -- Months start where the paid-up period ends (same rule as the payment itself).
  select max(pay.period_end) into v_until from public.technician_subscription_payments pay where pay.technician_id = p_technician_id;
  v_start := greatest(coalesce(v_until, current_date), current_date);
  for i in 0 .. p_months - 1 loop
    v_month := (v_start + make_interval(months => i))::date;
    v_pid := null;
    select p.id, p.title, public.discount_value(p.discount_type, p.discount_value, p.max_discount, c_price)
      into v_pid, v_ptitle, v_pdisc
    from public.promotions p
    where p.audience = 'technician' and p.active and p.starts_on <= v_month and (p.ends_on is null or p.ends_on >= v_month)
      and (cardinality(p.categories) = 0 or p.categories && v_cats)
      and v_amount >= p.min_amount and (p.max_amount is null or v_amount <= p.max_amount)
    order by 3 desc, p.created_at
    limit 1;
    if v_pid is not null and v_pdisc > 0 then
      promotion_discount := promotion_discount + v_pdisc;
      promotion_months := promotion_months + 1;
      if promotion_id is null then promotion_id := v_pid; end if;
      if not (v_ptitle = any (v_titles)) then v_titles := v_titles || v_ptitle; end if;
    end if;
  end loop;
  promotion_title := nullif(array_to_string(v_titles, ' + '), '');

  if v_code is not null then
    select * into v_c from public.coupons c where c.code = v_code;
    if not found or v_c.audience <> 'technician' or not v_c.active or v_c.starts_on > v_today then
      coupon_error := 'invalid';
    elsif v_c.ends_on is not null and v_c.ends_on < v_today then
      coupon_error := 'expired';
    elsif cardinality(v_c.categories) > 0 and not (v_c.categories && v_cats) then
      coupon_error := 'category';
    elsif v_amount < v_c.min_amount then
      coupon_error := 'min_amount';
      coupon_min_amount := v_c.min_amount;
    elsif v_c.max_amount is not null and v_amount > v_c.max_amount then
      coupon_error := 'max_amount';
      coupon_max_amount := v_c.max_amount;
    elsif v_c.max_uses is not null
      and (select count(*) from public.discount_redemptions r where r.coupon_id = v_c.id) >= v_c.max_uses then
      coupon_error := 'used_up';
    elsif (select count(*) from public.discount_redemptions r where r.coupon_id = v_c.id and r.technician_id = p_technician_id) >= v_c.per_customer then
      coupon_error := 'already_used';
    else
      coupon_id := v_c.id;
      coupon_code := v_c.code;
      coupon_discount := public.discount_value(v_c.discount_type, v_c.discount_value, v_c.max_discount, v_amount);
      if coupon_discount <= promotion_discount then
        coupon_error := 'promotion_better';
      end if;
    end if;
  end if;

  if coupon_id is not null and coupon_discount > promotion_discount then
    applied := 'coupon';
    discount := coupon_discount;
  elsif promotion_discount > 0 then
    applied := 'promotion';
    discount := promotion_discount;
  else
    applied := null;
    discount := 0;
  end if;
  total := v_amount - discount;
  return next;
end;
$$;

-- The signed-in technician's own quote, for the subscription page.
create or replace function public.quote_subscription_discount(p_months integer, p_coupon_code text default null)
returns table (
  amount numeric, promotion_id uuid, promotion_title text, promotion_discount numeric,
  coupon_id uuid, coupon_code text, coupon_discount numeric, coupon_error text, coupon_min_amount numeric, coupon_max_amount numeric,
  applied text, discount numeric, total numeric, promotion_months integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tech text;
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  return query select * from public.subscription_discount_quote(v_tech, p_months, p_coupon_code);
end;
$$;

-- Finance staff's quote before recording a payment.
create or replace function public.admin_quote_subscription_discount(p_technician_id text, p_months integer, p_coupon_code text default null)
returns table (
  amount numeric, promotion_id uuid, promotion_title text, promotion_discount numeric,
  coupon_id uuid, coupon_code text, coupon_discount numeric, coupon_error text, coupon_min_amount numeric, coupon_max_amount numeric,
  applied text, discount numeric, total numeric, promotion_months integer
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_can('finance.settle') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query select * from public.subscription_discount_quote(p_technician_id, p_months, p_coupon_code);
end;
$$;

-- ---------- 3. Technician pays online (ABA) ----------
drop function if exists public.start_subscription_checkout(integer);

create or replace function public.start_subscription_checkout(p_months integer, p_coupon_code text default null)
returns table (tran_id text, technician_id text, name text, months integer, amount numeric, list_amount numeric, discount numeric, discount_label text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_tech  text;
  v_name  text;
  v_tran  text;
  v_q     record;
  v_label text;
  v_code  text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  select t.name into v_name from public.technicians t where t.id = v_tech;

  -- At most 10 open checkouts an hour, so the button can't be used to spam ABA.
  if (select count(*) from public.subscription_checkouts c
      where c.technician_id = v_tech and c.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many payment attempts. Try again in a little while.' using errcode = '54000';
  end if;

  select * into v_q from public.subscription_discount_quote(v_tech, p_months, v_code);
  if v_q.coupon_error is not null and v_q.coupon_error <> 'promotion_better' then
    raise exception 'coupon:%', v_q.coupon_error using errcode = '22023';
  end if;
  v_label := case v_q.applied when 'coupon' then v_q.coupon_code when 'promotion' then v_q.promotion_title end;

  -- PayWay allows up to 20 characters: FN + yymmddhh24miss + 6 random digits = 20.
  v_tran := 'FN' || to_char(now() at time zone 'Asia/Phnom_Penh', 'YYMMDDHH24MISS')
            || lpad((floor(random() * 1000000))::int::text, 6, '0');

  insert into public.subscription_checkouts (tran_id, technician_id, months, amount, list_amount, discount, discount_label, promotion_id, coupon_id)
  values (v_tran, v_tech, p_months, v_q.total, v_q.amount, v_q.discount, v_label,
          case when v_q.applied = 'promotion' then v_q.promotion_id end,
          case when v_q.applied = 'coupon' then v_q.coupon_id end);

  return query select v_tran, v_tech, v_name, p_months, v_q.total, v_q.amount, v_q.discount, v_label;
end;
$$;

-- Same as 0016, plus the discount on the payment and its redemption row.
-- For a $0 checkout the app's server calls this with p_paid_amount 0 (no ABA payment).
create or replace function public.complete_subscription_checkout(p_tran_id text, p_paid_amount numeric, p_apv text default null)
returns date language plpgsql security definer set search_path = '' as $$
declare
  v_co    public.subscription_checkouts;
  v_name  text;
  v_until date;
  v_start date;
  v_end   date;
  v_pay   bigint;
  v_free  boolean;
begin
  select * into v_co from public.subscription_checkouts where tran_id = p_tran_id for update;
  if not found then
    raise exception 'Checkout % not found', p_tran_id using errcode = 'P0002';
  end if;

  if v_co.status = 'paid' then
    select period_end into v_end from public.technician_subscription_payments where id = v_co.payment_id;
    return v_end;
  end if;

  if p_paid_amount is null or p_paid_amount < v_co.amount then
    update public.subscription_checkouts set status = 'failed' where tran_id = p_tran_id;
    raise exception 'Paid amount % does not match % for %', p_paid_amount, v_co.amount, p_tran_id using errcode = '22023';
  end if;
  v_free := v_co.amount = 0;

  perform pg_advisory_xact_lock(hashtext('subscription:' || v_co.technician_id));
  select max(period_end) into v_until from public.technician_subscription_payments where technician_id = v_co.technician_id;
  v_start := greatest(coalesce(v_until, current_date), current_date);
  v_end   := (v_start + make_interval(months => v_co.months))::date;

  insert into public.technician_subscription_payments (technician_id, months, amount, method, period_start, period_end, note, recorded_by, discount, discount_label)
  values (v_co.technician_id, v_co.months, v_co.amount, case when v_free then 'other' else 'aba' end, v_start, v_end,
          case when v_free then 'Free with ' || coalesce(v_co.discount_label, 'discount') || ' · ' || p_tran_id
               else 'ABA PayWay · ' || p_tran_id || coalesce(' · APV ' || nullif(trim(p_apv), ''), '') end,
          null, v_co.discount, v_co.discount_label)
  returning id into v_pay;

  if v_co.discount > 0 then
    insert into public.discount_redemptions (audience, technician_id, payment_id, kind, promotion_id, coupon_id, label, job_amount, discount)
    values ('technician', v_co.technician_id, v_pay, case when v_co.coupon_id is not null then 'coupon' else 'promotion' end,
            v_co.promotion_id, v_co.coupon_id, coalesce(v_co.discount_label, 'Discount'), coalesce(v_co.list_amount, v_co.amount + v_co.discount), v_co.discount);
  end if;

  update public.subscription_checkouts
     set status = 'paid', apv = nullif(trim(p_apv), ''), payment_id = v_pay, paid_at = now()
   where tran_id = p_tran_id;

  select name into v_name from public.technicians where id = v_co.technician_id;
  insert into public.admin_audit_log (actor_id, actor_email, action, target, detail)
  values (null, case when v_free then 'FixNear' else 'ABA PayWay' end,
          case when v_free then 'subscription.free_with_discount' else 'subscription.paid_online' end, v_name,
          jsonb_strip_nulls(jsonb_build_object('technician_id', v_co.technician_id, 'months', v_co.months, 'amount', v_co.amount,
                             'discount', nullif(v_co.discount, 0), 'discount_label', v_co.discount_label,
                             'method', case when v_free then 'other' else 'aba' end, 'tran_id', p_tran_id, 'apv', p_apv, 'paid_until', v_end)));
  return v_end;
end;
$$;

-- ---------- 4. Finance staff record a payment ----------
drop function if exists public.record_subscription_payment(text, integer, text, text);

create or replace function public.record_subscription_payment(
  p_technician_id text, p_months integer, p_method text, p_note text default '', p_coupon_code text default null
)
returns date language plpgsql security definer set search_path = '' as $$
declare
  v_name  text;
  v_until date;
  v_start date;
  v_end   date;
  v_q     record;
  v_label text;
  v_pay   bigint;
  v_code  text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
begin
  if not public.admin_can('finance.settle') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_method not in ('cash','aba','bank_transfer','other') then
    raise exception 'Choose a payment method.' using errcode = '22023';
  end if;
  select name into v_name from public.technicians where id = p_technician_id;
  if v_name is null then
    raise exception 'Technician not found' using errcode = 'P0002';
  end if;

  -- Lock this technician's payments so two clicks can't overlap periods.
  perform pg_advisory_xact_lock(hashtext('subscription:' || p_technician_id));
  if v_code is not null then
    perform 1 from public.coupons where code = v_code for update;
  end if;

  select * into v_q from public.subscription_discount_quote(p_technician_id, p_months, v_code);
  if v_q.coupon_error is not null and v_q.coupon_error <> 'promotion_better' then
    raise exception '%', case v_q.coupon_error
      when 'invalid'      then 'That code isn''t a valid technician coupon.'
      when 'expired'      then 'That code has expired.'
      when 'category'     then 'That code isn''t for this technician''s categories.'
      when 'min_amount'   then format('That code needs a payment of at least $%s.', to_char(v_q.coupon_min_amount, 'FM999990.00'))
      when 'max_amount'   then format('That code only works for payments up to $%s.', to_char(v_q.coupon_max_amount, 'FM999990.00'))
      when 'used_up'      then 'That code has been used up.'
      when 'already_used' then 'This technician has already used that code.'
      else v_q.coupon_error end
      using errcode = '22023';
  end if;
  v_label := case v_q.applied when 'coupon' then v_q.coupon_code when 'promotion' then v_q.promotion_title end;

  select max(period_end) into v_until from public.technician_subscription_payments where technician_id = p_technician_id;
  v_start := greatest(coalesce(v_until, current_date), current_date);
  v_end   := (v_start + make_interval(months => p_months))::date;

  insert into public.technician_subscription_payments (technician_id, months, amount, method, period_start, period_end, note, recorded_by, discount, discount_label)
  values (p_technician_id, p_months, v_q.total, p_method, v_start, v_end, coalesce(trim(p_note), ''), (select auth.uid()), v_q.discount, v_label)
  returning id into v_pay;

  if v_q.discount > 0 then
    insert into public.discount_redemptions (audience, technician_id, payment_id, kind, promotion_id, coupon_id, label, job_amount, discount)
    values ('technician', p_technician_id, v_pay, v_q.applied,
            case when v_q.applied = 'promotion' then v_q.promotion_id end,
            case when v_q.applied = 'coupon' then v_q.coupon_id end,
            v_label, v_q.amount, v_q.discount);
  end if;

  perform public.write_admin_audit(
    'subscription.payment_recorded',
    v_name,
    jsonb_strip_nulls(jsonb_build_object('technician_id', p_technician_id, 'months', p_months, 'amount', v_q.total, 'method', p_method,
                       'discount', nullif(v_q.discount, 0), 'discount_label', v_label, 'paid_until', v_end))
  );
  return v_end;
end;
$$;

-- ---------- 5. Promotions a technician can see ----------
-- Live and upcoming technician promotions for the signed-in technician's categories.
create or replace function public.technician_promotions()
returns table (id uuid, title text, description text, discount_type text, discount_value numeric, max_discount numeric, starts_on date, ends_on date)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_tech text;
  v_cats text[];
  v_today date := (now() at time zone 'Asia/Phnom_Penh')::date;
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  select coalesce(t.categories, '{}') into v_cats from public.technicians t where t.id = v_tech;
  return query
    select p.id, p.title, p.description, p.discount_type, p.discount_value, p.max_discount, p.starts_on, p.ends_on
    from public.promotions p
    where p.audience = 'technician' and p.active and (p.ends_on is null or p.ends_on >= v_today)
      and (cardinality(p.categories) = 0 or p.categories && v_cats)
    order by p.starts_on, p.created_at;
end;
$$;

-- ---------- Grants ----------
revoke all on function public.subscription_discount_quote(text, integer, text) from public, anon, authenticated;
revoke all on function public.quote_subscription_discount(integer, text) from public, anon;
revoke all on function public.admin_quote_subscription_discount(text, integer, text) from public, anon;
revoke all on function public.start_subscription_checkout(integer, text) from public, anon;
revoke all on function public.record_subscription_payment(text, integer, text, text, text) from public, anon;
grant execute on function public.quote_subscription_discount(integer, text) to authenticated;
revoke all on function public.technician_promotions() from public, anon;
grant execute on function public.technician_promotions() to authenticated;
grant execute on function public.admin_quote_subscription_discount(text, integer, text) to authenticated;
grant execute on function public.start_subscription_checkout(integer, text) to authenticated;
grant execute on function public.record_subscription_payment(text, integer, text, text, text) to authenticated;
-- Only the server (service role) may mark a checkout paid.
revoke all on function public.complete_subscription_checkout(text, numeric, text) from public, anon, authenticated;
grant execute on function public.complete_subscription_checkout(text, numeric, text) to service_role;

commit;

notify pgrst, 'reload schema';
