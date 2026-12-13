-- ─────────────────────────────────────────────────────────────
-- FixNear KH — let RLS policies call is_current_technician
-- Run in Supabase Dashboard → SQL Editor after 0016. Safe to re-run.
--
-- 0005 revoked execute on is_current_technician from authenticated, but the
-- read policies on technician_subscription_payments (0013) and
-- subscription_checkouts (0016) call it as the signed-in user. Without this
-- grant every select on those tables fails with
-- "permission denied for function is_current_technician".
-- The function only says whether the caller is linked to a technician id,
-- so signed-in users can call it; anon still can't.
-- ─────────────────────────────────────────────────────────────

grant execute on function public.is_current_technician(text) to authenticated;
