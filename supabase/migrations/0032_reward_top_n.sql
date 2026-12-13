-- ─────────────────────────────────────────────────────────────
-- FixNear KH — admins choose how many top technicians get a reward
-- each month (top 3, top 5, top 10, …). Run after 0030 and 0031. Safe to re-run.
--
-- • reward_settings keeps one row per month in which an admin changed it.
--   A month uses its own row, else the latest earlier one, else 3.
-- • set_reward_top_n() changes it from the current month (Phnom Penh)
--   onwards. Finished months keep their number, so past winners never change.
-- • Needs settings.manage; every change goes to admin_audit_log.
-- ─────────────────────────────────────────────────────────────

begin;

create table if not exists public.reward_settings (
  month      date primary key check (extract(day from month) = 1),
  top_n      integer not null check (top_n between 1 and 50),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.reward_settings enable row level security;
revoke all on public.reward_settings from public, anon, authenticated;
-- How many get a reward is shown to technicians too: readable by everyone, written only below.
grant select on public.reward_settings to anon, authenticated;
drop policy if exists "reward settings are public" on public.reward_settings;
create policy "reward settings are public" on public.reward_settings for select using (true);

-- ---------- How many are rewarded in a month ----------
create or replace function public.reward_top_n(p_month date default null)
returns integer
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.top_n
       from public.reward_settings s
      where s.month <= date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Phnom_Penh')::date)::timestamp)::date
      order by s.month desc
      limit 1),
    3);
$$;

-- ---------- Admin: change it from this month on ----------
create or replace function public.set_reward_top_n(p_top_n integer)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_month date := date_trunc('month', (now() at time zone 'Asia/Phnom_Penh')::date::timestamp)::date;
  v_old   integer := public.reward_top_n(v_month);
begin
  if not public.admin_can('settings.manage') then
    raise exception 'You do not have permission to change rewards' using errcode = '42501';
  end if;
  if p_top_n is null or p_top_n not between 1 and 50 then
    raise exception 'Choose between 1 and 50 technicians' using errcode = '22023';
  end if;

  insert into public.reward_settings (month, top_n, updated_by, updated_at)
  values (v_month, p_top_n, (select auth.uid()), now())
  on conflict (month) do update
    set top_n = excluded.top_n, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  perform public.write_admin_audit(
    'rewards.top_n_changed',
    to_char(v_month, 'YYYY-MM'),
    jsonb_build_object('from', v_old, 'to', p_top_n)
  );
  return p_top_n;
end;
$$;

revoke all on function public.reward_top_n(date) from public;
revoke all on function public.set_reward_top_n(integer) from public, anon;
grant execute on function public.reward_top_n(date) to anon, authenticated;
grant execute on function public.set_reward_top_n(integer) to authenticated;

commit;

notify pgrst, 'reload schema';
