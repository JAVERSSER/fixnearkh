import { createClient } from "@fixnear/supabase/server";
import { requirePermission } from "./data";

/*
 * Promotions (automatic discounts) and coupons (discounts unlocked by a code).
 * Stored in Supabase (0025_marketing.sql); applied when the customer confirms a job (0026).
 */

export type DiscountType = "percent" | "fixed";
/** customer: off a job's price at the confirm step. technician: off the FixNear subscription. */
export type Audience = "customer" | "technician";

export type Promotion = {
  id: string;
  title: string;
  description: string;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  min_amount: number;
  max_amount: number | null;
  audience: Audience;
  categories: string[];
  starts_on: string;
  ends_on: string | null;
  active: boolean;
  created_at: string;
};

export type Coupon = {
  id: string;
  code: string;
  description: string;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  min_amount: number;
  max_amount: number | null;
  max_uses: number | null;
  per_customer: number;
  audience: Audience;
  categories: string[];
  starts_on: string;
  ends_on: string | null;
  active: boolean;
  created_at: string;
};

function fail(what: string, error: { message: string }): never {
  throw new Error(`Supabase: could not load ${what} — ${error.message}. Did you run supabase/migrations/0025_marketing.sql?`);
}

const num = (v: unknown) => (v == null ? null : Number(v));

export async function getPromotions(): Promise<Promotion[]> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { data, error } = await supabase.from("promotions").select("*").order("created_at", { ascending: false });
  if (error) fail("promotions", error);
  return (data ?? []).map((p) => ({
    ...p,
    audience: p.audience ?? "customer",
    discount_value: Number(p.discount_value),
    max_discount: num(p.max_discount),
    min_amount: Number(p.min_amount ?? 0),
    max_amount: num(p.max_amount),
  })) as Promotion[];
}

export async function getCoupons(): Promise<Coupon[]> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { data, error } = await supabase.from("coupons").select("*").order("created_at", { ascending: false });
  if (error) fail("coupons", error);
  return (data ?? []).map((c) => ({
    ...c,
    discount_value: Number(c.discount_value),
    audience: c.audience ?? "customer",
    max_discount: num(c.max_discount),
    min_amount: Number(c.min_amount),
    max_amount: num(c.max_amount),
  })) as Coupon[];
}

export type Redemption = {
  id: string;
  kind: "promotion" | "coupon";
  audience: Audience;
  promotion_id: string | null;
  coupon_id: string | null;
  label: string;
  job_amount: number;
  discount: number;
  created_at: string;
  jobCode: string;
  technician: string;
};

/** Discounts customers got at checkout (0026). Empty until that migration is run. */
export async function getRedemptions(kind: Redemption["kind"]): Promise<Redemption[]> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("discount_redemptions")
    .select("id, kind, audience, promotion_id, coupon_id, label, job_amount, discount, created_at, job:jobs(code, technician:technicians(name)), tech:technicians(name)")
    .eq("kind", kind)
    .order("created_at", { ascending: false });
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return []; // table not created yet (0026)
    if (error.code === "42703" || error.code === "PGRST200") return getRedemptionsBefore0027(kind); // 0027 not run yet
    fail("discount redemptions", error);
  }
  type Raw = Omit<Redemption, "jobCode" | "technician" | "id" | "audience"> & {
    id: number;
    audience?: Audience;
    job: { code: string; technician: { name: string } | null } | null;
    tech?: { name: string } | null;
  };
  return ((data ?? []) as unknown as Raw[]).map((r) => ({
    ...r,
    id: String(r.id),
    job_amount: Number(r.job_amount),
    discount: Number(r.discount),
    audience: r.audience ?? "customer",
    jobCode: r.job?.code ?? (r.audience === "technician" ? "Subscription" : "—"),
    technician: r.job?.technician?.name ?? r.tech?.name ?? "—",
  }));
}

/** Customer redemptions only, for databases that ran 0026 but not 0027. */
async function getRedemptionsBefore0027(kind: Redemption["kind"]): Promise<Redemption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("discount_redemptions")
    .select("id, kind, promotion_id, coupon_id, label, job_amount, discount, created_at, job:jobs(code, technician:technicians(name))")
    .eq("kind", kind)
    .order("created_at", { ascending: false });
  if (error) fail("discount redemptions", error);
  type Raw = Omit<Redemption, "jobCode" | "technician" | "id" | "audience"> & { id: number; job: { code: string; technician: { name: string } | null } | null };
  return ((data ?? []) as unknown as Raw[]).map((r) => ({
    ...r,
    id: String(r.id),
    audience: "customer" as const,
    job_amount: Number(r.job_amount),
    discount: Number(r.discount),
    jobCode: r.job?.code ?? "—",
    technician: r.job?.technician?.name ?? "—",
  }));
}

/** Uses and total discount per promotion or coupon id. */
export function usageById(redemptions: Redemption[], key: "promotion_id" | "coupon_id") {
  const map: Record<string, { uses: number; given: number }> = {};
  for (const r of redemptions) {
    const id = r[key];
    if (!id) continue;
    const u = (map[id] ??= { uses: 0, given: 0 });
    u.uses += 1;
    u.given = Math.round((u.given + r.discount) * 100) / 100;
  }
  return map;
}
