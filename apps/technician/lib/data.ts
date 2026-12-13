import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { DEFAULT_REWARD_TOP_N, REWARD_MIN_RATINGS, TECHNICIAN_JOB_SELECT, currentMonthKey, toLeaderboardEntry, toTechnicianJob, toTechnician, type JobRow, type LeaderboardEntry, type LeaderboardRow, type TechnicianRow, type VerificationStatus } from "@fixnear/core";
import { MOCK_TECH_EARNINGS, MOCK_TECH_NOTIFICATIONS } from "@fixnear/mock-data";
import { createClient } from "@fixnear/supabase/server";

/**
 * Data-access seam. The signed-in account decides which technician this is
 * (profiles.technician_id, set by an admin with link_technician_account).
 * The technician and their jobs come from Supabase; earnings and
 * notifications are still DESIGN PREVIEW data.
 */

function fail(what: string, error: { message: string }): never {
  throw new Error(`Supabase: could not load ${what} — ${error.message}. Did you run the files in supabase/migrations and supabase/seed.sql?`);
}

export type TechnicianSession =
  | { status: "signed_out" }
  | { status: "not_linked"; userId: string; email: string }
  | { status: "linked"; userId: string; email: string; technicianId: string };

/** Who is signed in, and which technician profile their account is linked to. Cached per request. */
export const getTechnicianSession = cache(async (): Promise<TechnicianSession> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error && error.name !== "AuthSessionMissingError") fail("your session", error);
  const claims = data?.claims;
  if (!claims?.sub) return { status: "signed_out" };

  const email = typeof claims.email === "string" ? claims.email : "";
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("technician_id")
    .eq("id", claims.sub)
    .maybeSingle();
  if (profileError) fail("your account", profileError);
  if (!profile?.technician_id) return { status: "not_linked", userId: claims.sub, email };
  return { status: "linked", userId: claims.sub, email, technicianId: profile.technician_id as string };
});

/** For pages: the signed-in technician's id, or a redirect to sign in / the "not linked" screen. */
export async function requireTechnicianId(): Promise<string> {
  const session = await getTechnicianSession();
  if (session.status === "signed_out") redirect("/sign-in");
  if (session.status === "not_linked") redirect("/not-linked");
  return session.technicianId;
}

/** Cached per request: the layout and pages share one query. */
export const getCurrentTechnician = cache(async () => {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").select("*, reviews(*)").eq("id", technicianId).maybeSingle();
  if (error) fail("technician", error);
  if (!data) throw new Error(`Supabase: technician "${technicianId}" linked to your account was not found.`);
  const row = data as TechnicianRow;
  return { ...toTechnician(row), verificationStatus: row.verification_status as VerificationStatus };
});

export const getTechnicianJobs = cache(async () => {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(TECHNICIAN_JOB_SELECT)
    .eq("technician_id", technicianId)
    .order("created_at", { ascending: false });
  if (error) fail("jobs", error);
  return (data as JobRow[]).map(toTechnicianJob);
});

/**
 * The signed-in technician's paid-up date (YYYY-MM-DD), from 0013_technician_subscriptions.sql.
 * `known: false` when that migration hasn't been run, so the app doesn't warn about a subscription it can't see.
 */
export const getMySubscription = cache(async (): Promise<{ known: boolean; paidUntil: string | null }> => {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technician_subscription_payments")
    .select("period_end")
    .eq("technician_id", technicianId)
    .order("period_end", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { known: false, paidUntil: null };
  return { known: true, paidUntil: (data as { period_end: string } | null)?.period_end ?? null };
});

export type SubscriptionPayment = { id: number; months: number; amount: number; method: string; periodStart: string; periodEnd: string; createdAt: string; discount: number; discountLabel: string | null };

/** The signed-in technician's subscription payments, newest first (RLS: own rows only). */
export async function getMySubscriptionPayments(): Promise<SubscriptionPayment[]> {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technician_subscription_payments")
    .select("*") // discount columns exist only after 0027
    .eq("technician_id", technicianId)
    .order("created_at", { ascending: false })
    .limit(24);
  if (error) return [];
  return (data as { id: number; months: number; amount: number; method: string; period_start: string; period_end: string; created_at: string; discount?: number | string | null; discount_label?: string | null }[]).map((r) => ({
    id: r.id, months: r.months, amount: Number(r.amount), method: r.method, periodStart: r.period_start, periodEnd: r.period_end, createdAt: r.created_at,
    discount: Number(r.discount ?? 0), discountLabel: r.discount_label ?? null,
  }));
}

export type AbaPaymentStatus = "paid" | "waiting" | "expired" | "failed";
export type AbaPayment = { tranId: string; months: number; amount: number; status: AbaPaymentStatus; apv: string | null; createdAt: string; paidAt: string | null };

/** A pending checkout older than its 15-minute QR (plus a minute's grace) was never paid. */
const ABA_QR_LIFETIME_MS = 16 * 60_000;

/** The signed-in technician's ABA PayWay checkouts (0016), newest first. Empty if that migration isn't run. */
export async function getMyAbaPayments(limit = 10): Promise<AbaPayment[]> {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subscription_checkouts")
    .select("tran_id, months, amount, status, apv, created_at, paid_at")
    .eq("technician_id", technicianId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  const now = Date.now();
  return (data as { tran_id: string; months: number; amount: number; status: "pending" | "paid" | "failed"; apv: string | null; created_at: string; paid_at: string | null }[]).map((r) => ({
    tranId: r.tran_id,
    months: r.months,
    amount: Number(r.amount),
    status: r.status === "pending" ? (now - new Date(r.created_at).getTime() > ABA_QR_LIFETIME_MS ? "expired" : "waiting") : r.status,
    apv: r.apv,
    createdAt: r.created_at,
    paidAt: r.paid_at,
  }));
}

export async function getEarningsSummary() {
  return MOCK_TECH_EARNINGS;
}
export async function getNotifications() {
  return MOCK_TECH_NOTIFICATIONS;
}

export type MyApplication = {
  fullName: string; nameKm: string; phone: string; district: string; categories: string[]; yearsExperience: number; bio: string;
  lat: number | null; lng: number | null; status: "pending" | "approved" | "rejected"; rejectReason: string | null; updatedAt: string;
};

/**
 * The signed-in account's application to join as a technician (0017), or null if they haven't applied.
 * `known: false` when that migration hasn't been run yet.
 */
export const getMyApplication = cache(async (): Promise<{ known: boolean; application: MyApplication | null }> => {
  const session = await getTechnicianSession();
  if (session.status === "signed_out") return { known: true, application: null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technician_applications")
    .select("full_name, name_km, phone, district, categories, years_experience, bio, lat, lng, status, reject_reason, updated_at")
    .eq("user_id", session.userId)
    .maybeSingle();
  if (error) return { known: false, application: null };
  if (!data) return { known: true, application: null };
  const r = data as { full_name: string; name_km: string; phone: string; district: string; categories: string[]; years_experience: number; bio: string; lat: number | null; lng: number | null; status: MyApplication["status"]; reject_reason: string | null; updated_at: string };
  return {
    known: true,
    application: {
      fullName: r.full_name, nameKm: r.name_km, phone: r.phone, district: r.district, categories: r.categories, yearsExperience: r.years_experience,
      bio: r.bio, lat: r.lat, lng: r.lng, status: r.status, rejectReason: r.reject_reason, updatedAt: r.updated_at,
    },
  };
});

/** Name the account was created with, to prefill the application. */
export async function getMyDisplayName(): Promise<string> {
  const session = await getTechnicianSession();
  if (session.status === "signed_out") return "";
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("display_name").eq("id", session.userId).maybeSingle();
  const name = (data as { display_name: string } | null)?.display_name ?? "";
  return name === "FixNear user" ? "" : name;
}

export type TechnicianPromotion = { id: string; title: string; description: string; discountType: "percent" | "fixed"; discountValue: number; maxDiscount: number | null; startsOn: string; endsOn: string | null };

/** Live and upcoming subscription promotions for the signed-in technician (0027). Empty before that migration. */
export async function getTechnicianPromotions(): Promise<TechnicianPromotion[]> {
  await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("technician_promotions");
  if (error) return [];
  return (data as { id: string; title: string; description: string; discount_type: "percent" | "fixed"; discount_value: number | string; max_discount: number | string | null; starts_on: string; ends_on: string | null }[]).map((p) => ({
    id: p.id, title: p.title, description: p.description, discountType: p.discount_type, discountValue: Number(p.discount_value),
    maxDiscount: p.max_discount == null ? null : Number(p.max_discount), startsOn: p.starts_on, endsOn: p.ends_on,
  }));
}

export type DiscountOwed = { owed: number; owedJobs: number; collected: number; items: { id: string; jobCode: string; label: string; discount: number; createdAt: string; paidOutAt: string | null }[] };

/**
 * Customer discounts on the signed-in technician's jobs (0026/0028): the customer
 * paid them less, so FixNear owes them the discount until they collect it at the office.
 * Null before those migrations.
 */
export async function getMyDiscountsOwed(): Promise<DiscountOwed | null> {
  const technicianId = await requireTechnicianId();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("discount_redemptions")
    .select("id, label, discount, created_at, paid_out_at, job:jobs(code)")
    .eq("technician_id", technicianId)
    .eq("audience", "customer")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return null;
  const rows = data as unknown as { id: number; label: string; discount: number | string; created_at: string; paid_out_at: string | null; job: { code: string } | null }[];
  const items = rows.map((r) => ({ id: String(r.id), jobCode: r.job?.code ?? "—", label: r.label, discount: Number(r.discount), createdAt: r.created_at, paidOutAt: r.paid_out_at }));
  const round = (n: number) => Math.round(n * 100) / 100;
  const open = items.filter((i) => !i.paidOutAt);
  return {
    owed: round(open.reduce((a, i) => a + i.discount, 0)),
    owedJobs: open.length,
    collected: round(items.filter((i) => i.paidOutAt).reduce((a, i) => a + i.discount, 0)),
    items,
  };
}

/**
 * This month's ranking by customer stars (0030_job_ratings.sql). The top
 * REWARD_TOP_N get a FixNear KH reward. Null until the migration is run.
 */
export async function getMonthlyLeaderboard(): Promise<{ month: string; topN: number; entries: LeaderboardEntry[] } | null> {
  const supabase = await createClient();
  const month = currentMonthKey();
  const [board, top] = await Promise.all([
    supabase.rpc("top_rated_technicians", { p_month: `${month}-01`, p_min_ratings: REWARD_MIN_RATINGS, p_limit: 50 }),
    supabase.rpc("reward_top_n", { p_month: `${month}-01` }),
  ]);
  if (board.error?.code === "PGRST202") return null;
  if (board.error) fail("the top technicians", board.error);
  // Before 0031 is run there is no admin setting yet: use the default.
  const topN = top.error ? DEFAULT_REWARD_TOP_N : Number(top.data);
  return { month, topN, entries: (board.data as LeaderboardRow[]).map(toLeaderboardEntry) };
}
