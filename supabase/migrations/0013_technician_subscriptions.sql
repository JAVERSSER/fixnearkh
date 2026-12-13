-- ─────────────────────────────────────────────────────────────
-- FixNear KH — technician subscriptions ($5 / month)
-- Run in Supabase Dashboard → SQL Editor after 0001–0012. Safe to re-run.
--
-- Technicians pay FixNear a flat $5 a month instead of a commission per job.
-- Finance staff record each payment in the admin app; every payment extends
-- the technician's paid-up date by the months paid for.
--
-- • public.technician_subscription_payments  one row per payment received.
-- • record_subscription_payment(...)  the only way to add one: checks
--                                      finance.settle, prices it and audit-logs it.
-- • technician_subscription_status()   every technician with their paid-up date.
-- Keep the price in step with SUBSCRIPTION_PRICE_USD in packages/core.
-- ─────────────────────────────────────────────────────────────

begin;

create table if not exists public.technician_subscription_payments (
  id            bigint generated always as identity primary key,
  technician_id text not null references public.technicians(id) on delete cascade,
  months        integer not null check (months between 1 and 12),
  amount        numeric(10,2) not null check (amount >= 0),
  method        text not null check (method in ('cash','aba','bank_transfer','other')),
  period_start  date not null,
  period_end    date not null,
  note          text not null default '',
  recorded_by   uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (period_end > period_start)
);
create index if not exists technician_subscription_payments_tech
  on public.technician_subscription_payments (technician_id, period_end desc);

alter table public.technician_subscription_payments enable row level security;
revoke all on public.technician_subscription_payments from public, anon, authenticated;
grant select on public.technician_subscription_payments to authenticated;

-- Finance admins read every payment; a technician reads their own.
drop policy if exists "read subscription payments" on public.technician_subscription_payments;
create policy "read subscription payments" on public.technician_subscription_payments for select to authenticated
  using (public.admin_can('finance.view') or public.is_current_technician(technician_id));

-- ---------- Recording a payment ----------
-- The new period starts the day after the current one ends, or today if it
-- has lapsed (or never started), so paying early never loses days.
create or replace function public.record_subscription_payment(
  p_technician_id text, p_months integer, p_method text, p_note text default ''
)
returns date language plpgsql security definer set search_path = '' as $$
declare
  c_price constant numeric(10,2) := 5.00;
  v_name  text;
  v_until date;
  v_start date;
  v_end   date;
begin
  if not public.admin_can('finance.settle') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_months is null or p_months not between 1 and 12 then
    raise exception 'Choose between 1 and 12 months.' using errcode = '22023';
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
  select max(period_end) into v_until from public.technician_subscription_payments where technician_id = p_technician_id;
  v_start := greatest(coalesce(v_until, current_date), current_date);
  v_end   := (v_start + make_interval(months => p_months))::date;

  insert into public.technician_subscription_payments (technician_id, months, amount, method, period_start, period_end, note, recorded_by)
  values (p_technician_id, p_months, c_price * p_months, p_method, v_start, v_end, coalesce(trim(p_note), ''), (select auth.uid()));

  perform public.write_admin_audit(
    'subscription.payment_recorded',
    v_name,
    jsonb_build_object('technician_id', p_technician_id, 'months', p_months, 'amount', c_price * p_months, 'method', p_method, 'paid_until', v_end)
  );
  return v_end;
end;
$$;

-- ---------- Status for the admin page ----------
create or replace function public.technician_subscription_status()
returns table (technician_id text, name text, district text, verification_status text, paid_until date, total_paid numeric, payments bigint, last_paid_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_can('finance.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select t.id, t.name, t.district, t.verification_status,
           max(p.period_end), coalesce(sum(p.amount), 0), count(p.id), max(p.created_at)
    from public.technicians t
    left join public.technician_subscription_payments p on p.technician_id = t.id
    group by t.id
    order by t.name;
end;
$$;

revoke all on function public.record_subscription_payment(text, integer, text, text) from public, anon;
revoke all on function public.technician_subscription_status() from public, anon;
grant execute on function public.record_subscription_payment(text, integer, text, text) to authenticated;
grant execute on function public.technician_subscription_status() to authenticated;
-- The read policy above calls this as the signed-in user (0005 had revoked it).
grant execute on function public.is_current_technician(text) to authenticated;

commit;

notify pgrst, 'reload schema';
