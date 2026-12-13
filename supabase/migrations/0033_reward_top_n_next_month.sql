-- ─────────────────────────────────────────────────────────────
-- FixNear KH — set next month's number of reward winners in advance
-- Run after 0032. Safe to re-run.
--
-- set_reward_top_n(p_top_n, p_month) now takes the month to change:
--   • null or this month (Phnom Penh) → this month, as before
--   • next month                      → set in advance
-- Any other month is refused: finished months keep their winners, and
-- further ahead than next month isn't needed.
-- A month without its own row still uses the latest earlier one, so setting
-- this month also changes next month unless next month was set separately.
-- ─────────────────────────────────────────────────────────────

begin;

drop function if exists public.set_reward_top_n(integer);

create or replace function public.set_reward_top_n(p_top_n integer, p_month date default null)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_this  date := date_trunc('month', (now() at time zone 'Asia/Phnom_Penh')::date::timestamp)::date;
  v_next  date := (v_this + interval '1 month')::date;
  v_month date := coalesce(date_trunc('month', p_month::timestamp)::date, v_this);
  v_old   integer;
begin
  if not public.admin_can('settings.manage') then
    raise exception 'You do not have permission to change rewards' using errcode = '42501';
  end if;
  if v_month not in (v_this, v_next) then
    raise exception 'You can only change this month or next month' using errcode = '22023';
  end if;
  if p_top_n is null or p_top_n not between 1 and 50 then
    raise exception 'Choose between 1 and 50 technicians' using errcode = '22023';
  end if;

  v_old := public.reward_top_n(v_month);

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

revoke all on function public.set_reward_top_n(integer, date) from public, anon;
grant execute on function public.set_reward_top_n(integer, date) to authenticated;

commit;

notify pgrst, 'reload schema';
