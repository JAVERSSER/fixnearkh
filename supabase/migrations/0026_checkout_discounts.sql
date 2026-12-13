-- ─────────────────────────────────────────────────────────────
-- FixNear KH — apply promotions and coupons when the customer confirms a job
-- Run in Supabase Dashboard → SQL Editor after 0012 and 0025. Safe to re-run.
--
-- The job's price is only known once the technician presses "Job done", so
-- the discount is worked out at the customer's confirm step ("checkout"):
--   • the best live promotion for the job's category applies automatically;
--   • the customer may also type a coupon code;
--   • only ONE discount applies, the larger one (they don't stack). A coupon
--     that isn't better than the promotion is not used up.
--
-- • jobs.discount_amount / discount_label  what the customer saved, and from what.
--   The customer pays the technician amount - discount_amount in cash.
--   jobs.amount stays the full price: FixNear owes the technician the discount.
-- • public.discount_redemptions  one row per discounted job. Enforces coupon
--   total uses and uses per customer; finance reads it to reimburse technicians.
-- • quote_job_discount()        preview for the confirm screen (changes nothing).
-- • confirm_job_completion()    now takes an optional coupon code, works the
--   discount out again (the browser's numbers are never trusted) and records it.
-- Same trust model as 0012: the customer app has no sign-in yet, so its server
-- passes the customer id and these functions check it against the job.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- 1. Columns on jobs ----------
alter table public.jobs add column if not exists discount_amount numeric(10,2) not null default 0;
alter table public.jobs add column if not exists discount_label  text;
alter table public.jobs drop constraint if exists jobs_discount_check;
alter table public.jobs add constraint jobs_discount_check
  check (discount_amount >= 0 and (discount_amount = 0 or discount_amount <= coalesce(amount, 0)));

-- ---------- 2. Redemptions ----------
create table if not exists public.discount_redemptions (
  id           bigint generated always as identity primary key,
  job_id       text not null unique references public.jobs(id) on delete cascade,
  customer_id  text not null,
  kind         text not null check (kind in ('promotion', 'coupon')),
  promotion_id uuid references public.promotions(id) on delete set null,
  coupon_id    uuid references public.coupons(id) on delete set null,
  label        text not null,                 -- promotion title or coupon code, kept if it's deleted later
  job_amount   numeric(10,2) not null,
  discount     numeric(10,2) not null check (discount > 0),
  created_at   timestamptz not null default now()
);
create index if not exists discount_redemptions_coupon_idx on public.discount_redemptions (coupon_id, customer_id);
create index if not exists discount_redemptions_promotion_idx on public.discount_redemptions (promotion_id);

alter table public.discount_redemptions enable row level security;
revoke all on public.discount_redemptions from public, anon, authenticated;
grant select on public.discount_redemptions to authenticated;

drop policy if exists "marketing and finance read redemptions" on public.discount_redemptions;
create policy "marketing and finance read redemptions" on public.discount_redemptions for select to authenticated
  using (public.admin_can('marketing.manage') or public.admin_can('finance.view'));

-- ---------- 3. Discount maths ----------
-- How much a discount takes off a price: percent or fixed, capped by p_cap and by the price itself.
create or replace function public.discount_value(p_type text, p_value numeric, p_cap numeric, p_amount numeric)
returns numeric language sql immutable set search_path = '' as $$
  select greatest(0, least(
    p_amount,
    coalesce(p_cap, p_amount),
    case when p_type = 'percent' then round(p_amount * p_value / 100, 2) else p_value end
  ));
$$;

-- ---------- 4. Quote (preview) ----------
drop function if exists public.quote_job_discount(text, text, text);
-- coupon_error is a code the app translates:
--   invalid · expired · category · min_amount · max_amount · used_up · already_used · promotion_better
create or replace function public.quote_job_discount(p_job_id text, p_customer_id text, p_coupon_code text default null)
returns table (
  amount numeric, promotion_id uuid, promotion_title text, promotion_discount numeric,
  coupon_id uuid, coupon_code text, coupon_discount numeric, coupon_error text, coupon_min_amount numeric, coupon_max_amount numeric,
  applied text, discount numeric, total numeric
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_job   public.jobs;
  v_c     public.coupons;
  v_today date := (now() at time zone 'Asia/Phnom_Penh')::date;
  v_code  text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
begin
  select * into v_job from public.jobs j where j.id = p_job_id;
  -- Same error for "missing" and "not yours", so ids can't be probed.
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;
  if v_job.status <> 'awaiting_confirmation' then
    raise exception 'This job is not waiting for your confirmation (status: %)', v_job.status using errcode = '22023';
  end if;
  if v_job.amount is null or v_job.amount <= 0 then
    raise exception 'The technician has not set a price yet' using errcode = '22023';
  end if;

  amount := v_job.amount;
  promotion_discount := 0;
  coupon_discount := 0;

  -- Best live promotion for this category.
  select p.id, p.title, public.discount_value(p.discount_type, p.discount_value, p.max_discount, v_job.amount)
    into promotion_id, promotion_title, promotion_discount
  from public.promotions p
  where p.audience = 'customer' and p.active and p.starts_on <= v_today and (p.ends_on is null or p.ends_on >= v_today)
    and (cardinality(p.categories) = 0 or v_job.category = any (p.categories))
    and v_job.amount >= p.min_amount and (p.max_amount is null or v_job.amount <= p.max_amount)
  order by 3 desc, p.created_at
  limit 1;
  promotion_discount := coalesce(promotion_discount, 0);

  if v_code is not null then
    select * into v_c from public.coupons c where c.code = v_code;
    if not found or v_c.audience <> 'customer' or not v_c.active or v_c.starts_on > v_today then
      coupon_error := 'invalid';
    elsif v_c.ends_on is not null and v_c.ends_on < v_today then
      coupon_error := 'expired';
    elsif cardinality(v_c.categories) > 0 and not (v_job.category = any (v_c.categories)) then
      coupon_error := 'category';
    elsif v_job.amount < v_c.min_amount then
      coupon_error := 'min_amount';
      coupon_min_amount := v_c.min_amount;
    elsif v_c.max_amount is not null and v_job.amount > v_c.max_amount then
      coupon_error := 'max_amount';
      coupon_max_amount := v_c.max_amount;
    elsif v_c.max_uses is not null
      and (select count(*) from public.discount_redemptions r where r.coupon_id = v_c.id and r.job_id <> p_job_id) >= v_c.max_uses then
      coupon_error := 'used_up';
    elsif (select count(*) from public.discount_redemptions r where r.coupon_id = v_c.id and r.customer_id = p_customer_id and r.job_id <> p_job_id) >= v_c.per_customer then
      coupon_error := 'already_used';
    else
      coupon_id := v_c.id;
      coupon_code := v_c.code;
      coupon_discount := public.discount_value(v_c.discount_type, v_c.discount_value, v_c.max_discount, v_job.amount);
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
  total := v_job.amount - discount;
  return next;
end;
$$;

-- ---------- 5. Confirm, with the discount ----------
drop function if exists public.confirm_job_completion(text, text);

create or replace function public.confirm_job_completion(
  p_job_id      text,
  p_customer_id text,
  p_coupon_code text default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare
  v_job  public.jobs;
  v_q    record;
  v_code text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
begin
  select * into v_job from public.jobs where id = p_job_id for update;
  if not found or v_job.customer_id <> p_customer_id then
    raise exception 'Job not found' using errcode = 'P0002';
  end if;

  -- Two customers using the last use of a coupon at once: the second waits here, then sees it used up.
  if v_code is not null then
    perform 1 from public.coupons where code = v_code for update;
  end if;

  select * into v_q from public.quote_job_discount(p_job_id, p_customer_id, v_code);

  -- The code stopped working since the customer saw the preview: don't charge a price they didn't agree to.
  if v_q.coupon_error is not null and v_q.coupon_error <> 'promotion_better' then
    raise exception 'coupon:%', v_q.coupon_error using errcode = '22023';
  end if;

  update public.jobs set
    status          = 'completed',
    confirmed_at    = now(),
    updated_at      = now(),
    discount_amount = v_q.discount,
    discount_label  = case v_q.applied when 'coupon' then v_q.coupon_code when 'promotion' then v_q.promotion_title end
  where id = p_job_id
  returning * into v_job;

  if v_q.discount > 0 then
    insert into public.discount_redemptions (job_id, customer_id, kind, promotion_id, coupon_id, label, job_amount, discount)
    values (
      p_job_id, p_customer_id, v_q.applied,
      case when v_q.applied = 'promotion' then v_q.promotion_id end,
      case when v_q.applied = 'coupon' then v_q.coupon_id end,
      case v_q.applied when 'coupon' then v_q.coupon_code else v_q.promotion_title end,
      v_job.amount, v_q.discount
    );
  end if;

  insert into public.job_status_history (job_id, from_status, to_status) values (p_job_id, 'awaiting_confirmation', 'completed');
  return v_job;
end;
$$;

-- ---------- Grants ----------
revoke all on function public.discount_value(text, numeric, numeric, numeric) from public, anon;
revoke all on function public.quote_job_discount(text, text, text) from public;
revoke all on function public.confirm_job_completion(text, text, text) from public;
grant execute on function public.quote_job_discount(text, text, text) to anon, authenticated;
grant execute on function public.confirm_job_completion(text, text, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
