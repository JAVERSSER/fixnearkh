-- ─────────────────────────────────────────────────────────────
-- FixNear KH — live job updates
-- Run in Supabase Dashboard → SQL Editor after 0001/0002. Safe to re-run.
--
-- Streams inserts/updates on public.jobs over Supabase Realtime, so a new
-- request appears on the technician's board (and status changes on the
-- customer's "My jobs") without a page reload. Realtime applies the same
-- RLS select policy as the REST API.
-- ─────────────────────────────────────────────────────────────

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'jobs'
  ) then
    alter publication supabase_realtime add table public.jobs;
  end if;
end $$;
