-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technicians pay their subscription themselves with ABA PayWay
-- Run in Supabase Dashboard → SQL Editor after 0013–0015. Safe to re-run.
--
-- Flow (technician app):
--   1. start_subscription_checkout(months)  the signed-in technician opens a
--      checkout; the price is set here, never by the browser.
--   2. The server asks ABA PayWay for a KHQR for that tran_id and amount.
--   3. When ABA reports the payment (callback or polling), the server checks it
--      with PayWay's check-transaction API and calls
--      complete_subscription_checkout(...) with the service role key. That adds
--      the payment to technician_subscription_payments (method 'aba'), exactly
--      like a payment recorded by finance staff, and extends the paid-up date.
--
-- complete_subscription_checkout is idempotent: ABA's callback and the app's
-- polling can both report the same payment, and it is only counted once.
-- ─────────────────────────────────────────────────────────────

begin;

create table if not exists public.subscription_checkouts (
  tran_id       text primary key,
  technician_id text not null references public.technicians(id) on delete cascade,
  months        integer not null check (months between 1 and 12),
  amount        numeric(10,2) not null check (amount > 0),
  currency      text not null default 'USD',
  status        text not null default 'pending' check (status in ('pending','paid','failed')),
  apv           text,
  payment_id    bigint references public.technician_subscription_payments(id) on delete set null,
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index if not exists subscription_checkouts_tech
  on public.subscription_checkouts (technician_id, created_at desc);

alter table public.subscription_checkouts enable row level security;
revoke all on public.subscription_checkouts from public, anon, authenticated;
grant select on public.subscription_checkouts to authenticated;

-- A technician reads their own checkouts; finance admins read every one.
drop policy if exists "read subscription checkouts" on public.subscription_checkouts;
create policy "read subscription checkouts" on public.subscription_checkouts for select to authenticated
  using (public.admin_can('finance.view') or public.is_current_technician(technician_id));

-- ---------- 1. Opening a checkout (signed-in technician) ----------
create or replace function public.start_subscription_checkout(p_months integer)
returns table (tran_id text, technician_id text, name text, months integer, amount numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  c_price constant numeric(10,2) := 5.00;  -- keep in step with 0013 and SUBSCRIPTION_PRICE_USD
  v_tech  text;
  v_name  text;
  v_tran  text;
begin
  select p.technician_id into v_tech from public.profiles p where p.id = (select auth.uid());
  if v_tech is null then
    raise exception 'Sign in with your technician account.' using errcode = '42501';
  end if;
  if p_months is null or p_months not between 1 and 12 then
    raise exception 'Choose between 1 and 12 months.' using errcode = '22023';
  end if;
  select t.name into v_name from public.technicians t where t.id = v_tech;

  -- At most 10 open checkouts an hour, so the button can't be used to spam ABA.
  if (select count(*) from public.subscription_checkouts c
      where c.technician_id = v_tech and c.created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Too many payment attempts. Try again in a little while.' using errcode = '54000';
  end if;

  -- PayWay allows up to 20 characters: FN + yymmddhh24miss + 6 random digits = 20.
  v_tran := 'FN' || to_char(now() at time zone 'Asia/Phnom_Penh', 'YYMMDDHH24MISS')
            || lpad((floor(random() * 1000000))::int::text, 6, '0');

  insert into public.subscription_checkouts (tran_id, technician_id, months, amount)
  values (v_tran, v_tech, p_months, c_price * p_months);

  return query select v_tran, v_tech, v_name, p_months, c_price * p_months;
end;
$$;

-- ---------- 3. Completing a checkout (server, service role only) ----------
-- Call only after PayWay's check-transaction API said APPROVED for this tran_id
-- and amount. Returns the new paid-up date.
create or replace function public.complete_subscription_checkout(p_tran_id text, p_paid_amount numeric, p_apv text default null)
returns date language plpgsql security definer set search_path = '' as $$
declare
  v_co    public.subscription_checkouts;
  v_name  text;
  v_until date;
  v_start date;
  v_end   date;
  v_pay   bigint;
begin
  select * into v_co from public.subscription_checkouts where tran_id = p_tran_id for update;
  if not found then
    raise exception 'Checkout % not found', p_tran_id using errcode = 'P0002';
  end if;

  -- Already counted (the callback and polling both arrive): return the same date.
  if v_co.status = 'paid' then
    select period_end into v_end from public.technician_subscription_payments where id = v_co.payment_id;
    return v_end;
  end if;

  if p_paid_amount is null or p_paid_amount < v_co.amount then
    update public.subscription_checkouts set status = 'failed' where tran_id = p_tran_id;
    raise exception 'Paid amount % does not match % for %', p_paid_amount, v_co.amount, p_tran_id using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('subscription:' || v_co.technician_id));
  select max(period_end) into v_until from public.technician_subscription_payments where technician_id = v_co.technician_id;
  v_start := greatest(coalesce(v_until, current_date), current_date);
  v_end   := (v_start + make_interval(months => v_co.months))::date;

  insert into public.technician_subscription_payments (technician_id, months, amount, method, period_start, period_end, note, recorded_by)
  values (v_co.technician_id, v_co.months, v_co.amount, 'aba', v_start, v_end,
          'ABA PayWay · ' || p_tran_id || coalesce(' · APV ' || nullif(trim(p_apv), ''), ''), null)
  returning id into v_pay;

  update public.subscription_checkouts
     set status = 'paid', apv = nullif(trim(p_apv), ''), payment_id = v_pay, paid_at = now()
   where tran_id = p_tran_id;

  select name into v_name from public.technicians where id = v_co.technician_id;
  insert into public.admin_audit_log (actor_id, actor_email, action, target, detail)
  values (null, 'ABA PayWay', 'subscription.paid_online', v_name,
          jsonb_build_object('technician_id', v_co.technician_id, 'months', v_co.months, 'amount', v_co.amount,
                             'method', 'aba', 'tran_id', p_tran_id, 'apv', p_apv, 'paid_until', v_end));
  return v_end;
end;
$$;

revoke all on function public.start_subscription_checkout(integer) from public, anon;
grant execute on function public.start_subscription_checkout(integer) to authenticated;
-- Only the server (service role) may mark a checkout paid.
revoke all on function public.complete_subscription_checkout(text, numeric, text) from public, anon, authenticated;
grant execute on function public.complete_subscription_checkout(text, numeric, text) to service_role;

commit;

notify pgrst, 'reload schema';
