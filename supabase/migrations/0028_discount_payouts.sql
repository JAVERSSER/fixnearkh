-- ─────────────────────────────────────────────────────────────
-- FixNear KH — paying technicians back for customer discounts
-- Run in Supabase Dashboard → SQL Editor after 0026 and 0027. Safe to re-run.
--
-- With a customer promotion or coupon, the customer pays the technician the
-- price minus the discount, and FixNear owes the technician the discount.
-- It adds up as the technician's balance; they collect it at the FixNear KH
-- office whenever they like (no deadline). Finance staff pay it out there and
-- mark it paid with settle_discount_payout().
--
-- • discount_redemptions.technician_id  filled in for customer discounts too.
-- • discount_redemptions.paid_out_at / payout_id  null = still owed.
-- • public.discount_payouts   one row per payout at the office.
-- • technicians read their own discount rows (the earnings page shows the balance).
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Technician on every customer discount ----------
update public.discount_redemptions r
   set technician_id = j.technician_id
  from public.jobs j
 where r.job_id = j.id and r.technician_id is null;

create or replace function public.discount_redemption_set_technician()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.technician_id is null and new.job_id is not null then
    select j.technician_id into new.technician_id from public.jobs j where j.id = new.job_id;
  end if;
  return new;
end;
$$;

drop trigger if exists discount_redemption_set_technician on public.discount_redemptions;
create trigger discount_redemption_set_technician before insert on public.discount_redemptions
  for each row execute function public.discount_redemption_set_technician();

-- ---------- 2. Payouts ----------
create table if not exists public.discount_payouts (
  id            bigint generated always as identity primary key,
  technician_id text not null references public.technicians(id) on delete cascade,
  amount        numeric(10,2) not null check (amount > 0),
  discounts     integer not null check (discounts > 0),
  note          text not null default '',
  paid_by       uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists discount_payouts_tech_idx on public.discount_payouts (technician_id, created_at desc);

alter table public.discount_redemptions add column if not exists payout_id bigint references public.discount_payouts(id) on delete set null;
alter table public.discount_redemptions add column if not exists paid_out_at timestamptz;
create index if not exists discount_redemptions_owed_idx on public.discount_redemptions (technician_id) where audience = 'customer' and paid_out_at is null;

alter table public.discount_payouts enable row level security;
revoke all on public.discount_payouts from public, anon, authenticated;
grant select on public.discount_payouts to authenticated;

drop policy if exists "finance and technician read discount payouts" on public.discount_payouts;
create policy "finance and technician read discount payouts" on public.discount_payouts for select to authenticated
  using (public.admin_can('finance.view') or public.is_current_technician(technician_id));

-- Technicians see the customer discounts on their own jobs (what FixNear owes them).
drop policy if exists "technician reads own customer discounts" on public.discount_redemptions;
create policy "technician reads own customer discounts" on public.discount_redemptions for select to authenticated
  using (audience = 'customer' and public.is_current_technician(technician_id));

-- ---------- 3. What FixNear owes each technician ----------
create or replace function public.discount_balances()
returns table (technician_id text, name text, district text, owed numeric, discounts bigint, oldest timestamptz, paid_out numeric, last_payout_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_can('finance.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select t.id, t.name, t.district,
           coalesce(sum(r.discount) filter (where r.paid_out_at is null), 0),
           count(r.id) filter (where r.paid_out_at is null),
           min(r.created_at) filter (where r.paid_out_at is null),
           coalesce((select sum(p.amount) from public.discount_payouts p where p.technician_id = t.id), 0),
           (select max(p.created_at) from public.discount_payouts p where p.technician_id = t.id)
    from public.technicians t
    join public.discount_redemptions r on r.technician_id = t.id and r.audience = 'customer'
    group by t.id
    order by 4 desc, t.name;
end;
$$;

-- ---------- 4. Paying out at the office ----------
-- Pays everything currently owed to the technician. Returns the amount paid.
create or replace function public.settle_discount_payout(p_technician_id text, p_note text default '')
returns numeric language plpgsql security definer set search_path = '' as $$
declare
  v_name   text;
  v_amount numeric;
  v_count  integer;
  v_payout bigint;
begin
  if not public.admin_can('finance.settle') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select name into v_name from public.technicians where id = p_technician_id;
  if v_name is null then
    raise exception 'Technician not found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtext('discount-payout:' || p_technician_id));
  select coalesce(sum(discount), 0), count(*) into v_amount, v_count
  from public.discount_redemptions
  where technician_id = p_technician_id and audience = 'customer' and paid_out_at is null;
  if v_count = 0 then
    raise exception 'FixNear owes % nothing right now.', v_name using errcode = '22023';
  end if;

  insert into public.discount_payouts (technician_id, amount, discounts, note, paid_by)
  values (p_technician_id, v_amount, v_count, coalesce(trim(p_note), ''), (select auth.uid()))
  returning id into v_payout;

  update public.discount_redemptions set paid_out_at = now(), payout_id = v_payout
  where technician_id = p_technician_id and audience = 'customer' and paid_out_at is null;

  perform public.write_admin_audit('discount.paid_out', v_name,
    jsonb_build_object('technician_id', p_technician_id, 'amount', v_amount, 'discounts', v_count, 'payout_id', v_payout));
  return v_amount;
end;
$$;

revoke all on function public.discount_redemption_set_technician() from public, anon, authenticated;
revoke all on function public.discount_balances() from public, anon;
revoke all on function public.settle_discount_payout(text, text) from public, anon;
grant execute on function public.discount_balances() to authenticated;
grant execute on function public.settle_discount_payout(text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
