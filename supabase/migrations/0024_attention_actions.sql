-- ─────────────────────────────────────────────────────────────
-- FixNear KH — "Needs attention": snooze and mark handled
-- Run in Supabase Dashboard → SQL Editor after 0008 (and 0017). Safe to re-run.
--
-- • public.admin_attention_actions  one row per hidden item on /attention.
--     snoozed: hidden until `snoozed_until`, then it comes back if still a problem.
--     handled: hidden while the item is in the same state (`fingerprint`, set by
--              the admin app: e.g. the job's status + last change). If the job
--              moves on and gets stuck again, it is a new problem and shows again.
-- • set_attention_action()  the only way to write it: checks the caller may act
--     on that kind of item and records every change in admin_audit_log.
-- ─────────────────────────────────────────────────────────────

begin;

create table if not exists public.admin_attention_actions (
  item_id       text primary key,                 -- e.g. 'stuck:<job id>', 'join:<application id>'
  action        text not null check (action in ('snoozed', 'handled')),
  snoozed_until timestamptz,
  fingerprint   text,
  note          text,
  actor_id      uuid references auth.users(id) on delete set null,
  actor_email   text,
  created_at    timestamptz not null default now(),
  check (action <> 'snoozed' or snoozed_until is not null)
);

alter table public.admin_attention_actions enable row level security;
revoke all on public.admin_attention_actions from public, anon, authenticated;
grant select on public.admin_attention_actions to authenticated;

drop policy if exists "admins read attention actions" on public.admin_attention_actions;
create policy "admins read attention actions" on public.admin_attention_actions for select to authenticated
  using (public.admin_can('dashboard.view'));

-- Which permission an item needs, from its id prefix (same rules as apps/admin/lib/attention.ts).
create or replace function public.attention_item_permission(p_item_id text)
returns text language sql immutable set search_path = '' as $$
  select case split_part(p_item_id, ':', 1)
    when 'dispute'    then 'jobs.manage'
    when 'unaccepted' then 'jobs.manage'
    when 'stuck'      then 'jobs.manage'
    when 'join'       then 'verification.review'
    else null
  end;
$$;

-- p_action: 'snoozed' | 'handled' | 'cleared' (bring the item back).
create or replace function public.set_attention_action(
  p_item_id     text,
  p_action      text,
  p_until       timestamptz default null,
  p_fingerprint text default null,
  p_note        text default null,
  p_label       text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_perm text := public.attention_item_permission(p_item_id);
  v_note text := nullif(left(trim(coalesce(p_note, '')), 500), '');
begin
  if v_perm is null then
    raise exception 'Unknown item' using errcode = '22023';
  end if;
  if not public.admin_can(v_perm) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_action not in ('snoozed', 'handled', 'cleared') then
    raise exception 'Unknown action' using errcode = '22023';
  end if;
  if p_action = 'snoozed' and (p_until is null or p_until <= now() or p_until > now() + interval '30 days') then
    raise exception 'Snooze for between a minute and 30 days.' using errcode = '22023';
  end if;

  if p_action = 'cleared' then
    delete from public.admin_attention_actions where item_id = p_item_id;
  else
    insert into public.admin_attention_actions (item_id, action, snoozed_until, fingerprint, note, actor_id, actor_email, created_at)
    values (
      p_item_id, p_action,
      case when p_action = 'snoozed' then p_until end,
      p_fingerprint, v_note,
      (select auth.uid()), (select email::text from auth.users where id = (select auth.uid())), now()
    )
    on conflict (item_id) do update set
      action = excluded.action, snoozed_until = excluded.snoozed_until, fingerprint = excluded.fingerprint,
      note = excluded.note, actor_id = excluded.actor_id, actor_email = excluded.actor_email, created_at = excluded.created_at;
  end if;

  perform public.write_admin_audit('attention.' || p_action, coalesce(nullif(trim(p_label), ''), p_item_id),
    jsonb_strip_nulls(jsonb_build_object('item_id', p_item_id, 'until', p_until, 'note', v_note)));
end;
$$;

revoke all on function public.set_attention_action(text, text, timestamptz, text, text, text) from public, anon;
grant execute on function public.set_attention_action(text, text, timestamptz, text, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
