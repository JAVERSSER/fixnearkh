/** Flat monthly fee a technician pays FixNear. Keep in step with supabase/migrations/0013_technician_subscriptions.sql. */
export const SUBSCRIPTION_PRICE_USD = 5;

export const SUBSCRIPTION_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "aba", label: "ABA" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;
export type SubscriptionMethod = (typeof SUBSCRIPTION_METHODS)[number]["value"];

export type SubscriptionState = "active" | "expiring" | "expired" | "never";

/** Days left before a subscription counts as "expiring". */
export const SUBSCRIPTION_WARN_DAYS = 7;

/** State of a subscription paid up to `paidUntil` (a YYYY-MM-DD date, exclusive), or never paid. */
export function subscriptionState(paidUntil: string | null, today = new Date()): { state: SubscriptionState; daysLeft: number | null } {
  if (!paidUntil) return { state: "never", daysLeft: null };
  const [y, m, d] = paidUntil.split("-").map(Number);
  const end = Date.UTC(y!, m! - 1, d!);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const daysLeft = Math.round((end - now) / 86_400_000);
  if (daysLeft <= 0) return { state: "expired", daysLeft: 0 };
  return { state: daysLeft <= SUBSCRIPTION_WARN_DAYS ? "expiring" : "active", daysLeft };
}
