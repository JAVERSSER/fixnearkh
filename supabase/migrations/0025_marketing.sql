-- ─────────────────────────────────────────────────────────────
-- FixNear KH — Marketing: promotions and coupons
-- Run in Supabase Dashboard → SQL Editor after 0008. Safe to re-run.
--
-- • public.promotions  campaigns that discount service automatically
--                      (no code needed), e.g. "10% off AC cleaning in April".
-- • public.coupons     discounts unlocked by typing a code.
-- Each has an audience: 'customer' (off a job's price, at the confirm step,
-- 0026) or 'technician' (off the FixNear subscription, 0027). For technician
-- discounts, categories means "technicians who offer one of these".
-- Only admins with marketing.manage can read either table, and every change
-- goes through a SECURITY DEFINER function that re-checks that permission and
-- writes admin_audit_log. Customers can't read coupon codes or forge discounts.
--
-- The customer confirm step applies them: see 0026_checkout_discounts.sql.
-- ─────────────────────────────────────────────────────────────

begin;

-- ---------- Tables ----------
create table if not exists public.promotions (
  id             uuid primary key default gen_random_uuid(),
  title          text not null check (char_length(title) between 1 and 120),
  description    text not null default '' check (char_length(description) <= 1000),
  discount_type  text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  max_discount   numeric(10,2) check (max_discount is null or max_discount > 0),  -- cap for percent discounts
  min_amount     numeric(10,2) not null default 0 check (min_amount >= 0),         -- price conditions: job price, or
  max_amount     numeric(10,2) check (max_amount is null or max_amount > 0),       -- subscription payment for technicians
  audience       text not null default 'customer' check (audience in ('customer', 'technician')),
  categories     text[] not null default '{}',     -- empty = every category
  starts_on      date not null,
  ends_on        date,                             -- null = no end date
  active         boolean not null default true,    -- false = paused by staff
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100),
  check (ends_on is null or ends_on >= starts_on)
);

create table if not exists public.coupons (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  description    text not null default '' check (char_length(description) <= 1000),
  discount_type  text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  max_discount   numeric(10,2) check (max_discount is null or max_discount > 0),  -- cap for percent coupons
  min_amount     numeric(10,2) not null default 0 check (min_amount >= 0),         -- minimum job price
  max_amount     numeric(10,2) check (max_amount is null or max_amount > 0),       -- maximum job price
  max_uses       integer check (max_uses is null or max_uses > 0),                 -- null = unlimited
  per_customer   integer not null default 1 check (per_customer > 0),        -- per customer, or per technician
  audience       text not null default 'customer' check (audience in ('customer', 'technician')),
  categories     text[] not null default '{}',     -- empty = every category
  starts_on      date not null,
  ends_on        date,
  active         boolean not null default true,
  created_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value <= 100),
  check (ends_on is null or ends_on >= starts_on)
);

-- For databases that ran an earlier version of this file.
alter table public.promotions add column if not exists audience text not null default 'customer' check (audience in ('customer', 'technician'));
alter table public.coupons    add column if not exists audience text not null default 'customer' check (audience in ('customer', 'technician'));
alter table public.promotions add column if not exists max_discount numeric(10,2) check (max_discount is null or max_discount > 0);
alter table public.promotions add column if not exists min_amount numeric(10,2) not null default 0 check (min_amount >= 0);
alter table public.promotions add column if not exists max_amount numeric(10,2) check (max_amount is null or max_amount > 0);
alter table public.coupons    add column if not exists max_amount numeric(10,2) check (max_amount is null or max_amount > 0);
alter table public.promotions drop constraint if exists promotions_amount_range_check;
alter table public.promotions add constraint promotions_amount_range_check check (max_amount is null or max_amount >= min_amount);
alter table public.coupons drop constraint if exists coupons_amount_range_check;
alter table public.coupons add constraint coupons_amount_range_check check (max_amount is null or max_amount >= min_amount);
-- Earlier versions of the save functions had fewer arguments: drop every version.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('save_promotion', 'save_coupon') loop
    execute 'drop function ' || f;
  end loop;
end $$;

alter table public.promotions enable row level security;
alter table public.coupons enable row level security;
revoke all on public.promotions, public.coupons from public, anon, authenticated;
grant select on public.promotions, public.coupons to authenticated;

drop policy if exists "marketing reads promotions" on public.promotions;
create policy "marketing reads promotions" on public.promotions for select to authenticated
  using (public.admin_can('marketing.manage'));

drop policy if exists "marketing reads coupons" on public.coupons;
create policy "marketing reads coupons" on public.coupons for select to authenticated
  using (public.admin_can('marketing.manage'));

-- ---------- Promotions ----------
-- Creates a promotion (p_id null) or updates one. Returns its id.
create or replace function public.save_promotion(
  p_id uuid, p_title text, p_description text, p_discount_type text, p_discount_value numeric,
  p_categories text[], p_starts_on date, p_ends_on date, p_active boolean, p_audience text,
  p_max_discount numeric, p_min_amount numeric, p_max_amount numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'Give the promotion a title.' using errcode = '22023';
  end if;
  if p_audience not in ('customer', 'technician') then
    raise exception 'Choose who the promotion is for.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.promotions (title, description, discount_type, discount_value, max_discount, min_amount, max_amount,
                                   audience, categories, starts_on, ends_on, active, created_by)
    values (trim(p_title), coalesce(trim(p_description), ''), p_discount_type, p_discount_value,
            case when p_discount_type = 'percent' then p_max_discount end, coalesce(p_min_amount, 0), p_max_amount,
            p_audience, coalesce(p_categories, '{}'), p_starts_on, p_ends_on, coalesce(p_active, true), (select auth.uid()))
    returning id into v_id;
  else
    update public.promotions set
      title = trim(p_title), description = coalesce(trim(p_description), ''), discount_type = p_discount_type,
      discount_value = p_discount_value, max_discount = case when p_discount_type = 'percent' then p_max_discount end,
      min_amount = coalesce(p_min_amount, 0), max_amount = p_max_amount,
      audience = p_audience, categories = coalesce(p_categories, '{}'), starts_on = p_starts_on,
      ends_on = p_ends_on, active = coalesce(p_active, active), updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'That promotion no longer exists.' using errcode = 'P0002';
    end if;
  end if;

  perform public.write_admin_audit(
    case when p_id is null then 'promotion.created' else 'promotion.updated' end,
    trim(p_title),
    jsonb_build_object('id', v_id, 'audience', p_audience, 'type', p_discount_type, 'value', p_discount_value, 'max_discount', p_max_discount,
                       'min_amount', p_min_amount, 'max_amount', p_max_amount, 'categories', p_categories, 'starts_on', p_starts_on, 'ends_on', p_ends_on)
  );
  return v_id;
end;
$$;

create or replace function public.set_promotion_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.promotions set active = p_active, updated_at = now() where id = p_id returning title into v_title;
  if v_title is null then
    raise exception 'That promotion no longer exists.' using errcode = 'P0002';
  end if;
  perform public.write_admin_audit(case when p_active then 'promotion.resumed' else 'promotion.paused' end, v_title, jsonb_build_object('id', p_id));
end;
$$;

create or replace function public.delete_promotion(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  delete from public.promotions where id = p_id returning title into v_title;
  if v_title is null then
    raise exception 'That promotion no longer exists.' using errcode = 'P0002';
  end if;
  perform public.write_admin_audit('promotion.deleted', v_title, jsonb_build_object('id', p_id));
end;
$$;

-- ---------- Coupons ----------
create or replace function public.save_coupon(
  p_id uuid, p_code text, p_description text, p_discount_type text, p_discount_value numeric,
  p_max_discount numeric, p_min_amount numeric, p_max_uses integer, p_per_customer integer,
  p_categories text[], p_starts_on date, p_ends_on date, p_active boolean, p_audience text, p_max_amount numeric
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id   uuid;
  v_code text := upper(trim(p_code));
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_code !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'Codes are 3–32 letters, numbers, - or _.' using errcode = '22023';
  end if;
  if p_audience not in ('customer', 'technician') then
    raise exception 'Choose who the coupon is for.' using errcode = '22023';
  end if;
  if exists (select 1 from public.coupons where code = v_code and id is distinct from p_id) then
    raise exception 'Another coupon already uses the code %.', v_code using errcode = '23505';
  end if;

  if p_id is null then
    insert into public.coupons (code, description, discount_type, discount_value, max_discount, min_amount, max_amount, max_uses, per_customer,
                                audience, categories, starts_on, ends_on, active, created_by)
    values (v_code, coalesce(trim(p_description), ''), p_discount_type, p_discount_value,
            case when p_discount_type = 'percent' then p_max_discount end, coalesce(p_min_amount, 0), p_max_amount, p_max_uses,
            coalesce(p_per_customer, 1), p_audience, coalesce(p_categories, '{}'), p_starts_on, p_ends_on, coalesce(p_active, true), (select auth.uid()))
    returning id into v_id;
  else
    update public.coupons set
      code = v_code, description = coalesce(trim(p_description), ''), discount_type = p_discount_type, discount_value = p_discount_value,
      max_discount = case when p_discount_type = 'percent' then p_max_discount end, min_amount = coalesce(p_min_amount, 0), max_amount = p_max_amount,
      max_uses = p_max_uses, per_customer = coalesce(p_per_customer, 1), audience = p_audience, categories = coalesce(p_categories, '{}'),
      starts_on = p_starts_on, ends_on = p_ends_on, active = coalesce(p_active, active), updated_at = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'That coupon no longer exists.' using errcode = 'P0002';
    end if;
  end if;

  perform public.write_admin_audit(
    case when p_id is null then 'coupon.created' else 'coupon.updated' end,
    v_code,
    jsonb_build_object('id', v_id, 'audience', p_audience, 'type', p_discount_type, 'value', p_discount_value, 'max_uses', p_max_uses, 'starts_on', p_starts_on, 'ends_on', p_ends_on)
  );
  return v_id;
end;
$$;

create or replace function public.set_coupon_active(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.coupons set active = p_active, updated_at = now() where id = p_id returning code into v_code;
  if v_code is null then
    raise exception 'That coupon no longer exists.' using errcode = 'P0002';
  end if;
  perform public.write_admin_audit(case when p_active then 'coupon.resumed' else 'coupon.paused' end, v_code, jsonb_build_object('id', p_id));
end;
$$;

create or replace function public.delete_coupon(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not public.admin_can('marketing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  delete from public.coupons where id = p_id returning code into v_code;
  if v_code is null then
    raise exception 'That coupon no longer exists.' using errcode = 'P0002';
  end if;
  perform public.write_admin_audit('coupon.deleted', v_code, jsonb_build_object('id', p_id));
end;
$$;

-- ---------- Grants ----------
revoke all on function public.save_promotion(uuid, text, text, text, numeric, text[], date, date, boolean, text, numeric, numeric, numeric) from public, anon;
revoke all on function public.set_promotion_active(uuid, boolean) from public, anon;
revoke all on function public.delete_promotion(uuid) from public, anon;
revoke all on function public.save_coupon(uuid, text, text, text, numeric, numeric, numeric, integer, integer, text[], date, date, boolean, text, numeric) from public, anon;
revoke all on function public.set_coupon_active(uuid, boolean) from public, anon;
revoke all on function public.delete_coupon(uuid) from public, anon;
grant execute on function public.save_promotion(uuid, text, text, text, numeric, text[], date, date, boolean, text, numeric, numeric, numeric) to authenticated;
grant execute on function public.set_promotion_active(uuid, boolean) to authenticated;
grant execute on function public.delete_promotion(uuid) to authenticated;
grant execute on function public.save_coupon(uuid, text, text, text, numeric, numeric, numeric, integer, integer, text[], date, date, boolean, text, numeric) to authenticated;
grant execute on function public.set_coupon_active(uuid, boolean) to authenticated;
grant execute on function public.delete_coupon(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
