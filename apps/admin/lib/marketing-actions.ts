"use server";

import { revalidatePath } from "next/cache";
import { DEFAULT_CATEGORIES } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

export type DiscountInput = {
  /** "customer" (job discounts) or "technician" (subscription discounts). */
  audience: string;
  discountType: string;
  discountValue: number;
  categories: string[];
  startsOn: string;
  endsOn: string | null;
  active: boolean;
  description: string;
  /** Percent discounts only: the most it can take off. */
  maxDiscount: number | null;
  /** Price conditions: the job price (customers) or subscription payment (technicians) must be in this range. */
  minAmount: number;
  maxAmount: number | null;
};

export type PromotionInput = DiscountInput & { title: string };

export type CouponInput = DiscountInput & {
  code: string;
  maxUses: number | null;
  perCustomer: number;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SLUGS = new Set<string>(DEFAULT_CATEGORIES.map((c) => c.slug));

/** Checks the fields promotions and coupons share. Returns an error message, or nothing when valid. */
function checkDiscount(i: DiscountInput): string | undefined {
  if (i.audience !== "customer" && i.audience !== "technician") return "Choose who it's for: customers or technicians.";
  if (i.discountType !== "percent" && i.discountType !== "fixed") return "Choose percent or fixed amount.";
  if (!Number.isFinite(i.discountValue) || i.discountValue <= 0) return "Enter a discount above 0.";
  if (i.discountType === "percent" && i.discountValue > 100) return "A percent discount can't be over 100%.";
  if (i.discountType === "fixed" && i.discountValue > 10_000) return "That fixed discount is too large.";
  if (!i.categories.every((c) => SLUGS.has(c))) return "Unknown category.";
  if (!DAY.test(i.startsOn)) return "Choose a start date.";
  if (i.endsOn && !DAY.test(i.endsOn)) return "Choose a valid end date.";
  if (i.endsOn && i.endsOn < i.startsOn) return "The end date is before the start date.";
  if (i.description.length > 1000) return "Keep the description under 1,000 characters.";
  if (i.maxDiscount != null && (!Number.isFinite(i.maxDiscount) || i.maxDiscount <= 0)) return "The maximum discount must be above 0.";
  if (!Number.isFinite(i.minAmount) || i.minAmount < 0) return "The minimum price can't be negative.";
  if (i.maxAmount != null && (!Number.isFinite(i.maxAmount) || i.maxAmount <= 0)) return "The maximum price must be above 0.";
  if (i.maxAmount != null && i.maxAmount < i.minAmount) return "The maximum price is below the minimum price.";
}

function done() {
  revalidatePath("/subscriptions");
  revalidatePath("/promotions");
  revalidatePath("/coupons");
  revalidatePath("/audit-logs");
}

const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Promotions ----------

export async function savePromotion(id: string | null, input: PromotionInput): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const title = input.title.trim();
  if (!title) return { ok: false, error: "Give the promotion a title." };
  if (title.length > 120) return { ok: false, error: "Keep the title under 120 characters." };
  const bad = checkDiscount(input);
  if (bad) return { ok: false, error: bad };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_promotion", {
    p_id: id,
    p_title: title,
    p_description: input.description.trim(),
    p_discount_type: input.discountType,
    p_discount_value: round2(input.discountValue),
    p_categories: input.categories,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn || null,
    p_active: input.active,
    p_audience: input.audience,
    p_max_discount: input.discountType === "percent" && input.maxDiscount != null ? round2(input.maxDiscount) : null,
    p_min_amount: round2(input.minAmount),
    p_max_amount: input.maxAmount != null ? round2(input.maxAmount) : null,
  });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: id ? `“${title}” updated.` : `“${title}” created.` };
}

export async function setPromotionActive(id: string, active: boolean): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_promotion_active", { p_id: id, p_active: active });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: active ? "Promotion resumed." : "Promotion paused." };
}

export async function deletePromotion(id: string): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_promotion", { p_id: id });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: "Promotion deleted." };
}

// ---------- Coupons ----------

export async function saveCoupon(id: string | null, input: CouponInput): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const code = input.code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) return { ok: false, error: "Codes are 3–32 letters, numbers, - or _." };
  const bad = checkDiscount(input);
  if (bad) return { ok: false, error: bad };
  if (input.maxUses != null && (!Number.isInteger(input.maxUses) || input.maxUses < 1)) return { ok: false, error: "Total uses must be a whole number of 1 or more." };
  if (!Number.isInteger(input.perCustomer) || input.perCustomer < 1) return { ok: false, error: "Uses per customer must be a whole number of 1 or more." };
  if (input.maxUses != null && input.perCustomer > input.maxUses) return { ok: false, error: "Uses per customer can't be more than total uses." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_coupon", {
    p_id: id,
    p_code: code,
    p_description: input.description.trim(),
    p_discount_type: input.discountType,
    p_discount_value: round2(input.discountValue),
    p_max_discount: input.discountType === "percent" && input.maxDiscount != null ? round2(input.maxDiscount) : null,
    p_min_amount: round2(input.minAmount),
    p_max_uses: input.maxUses,
    p_per_customer: input.perCustomer,
    p_categories: input.categories,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn || null,
    p_active: input.active,
    p_audience: input.audience,
    p_max_amount: input.maxAmount != null ? round2(input.maxAmount) : null,
  });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: id ? `${code} updated.` : `${code} created.` };
}

export async function setCouponActive(id: string, active: boolean): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_coupon_active", { p_id: id, p_active: active });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: active ? "Coupon resumed." : "Coupon paused." };
}

export async function deleteCoupon(id: string): Promise<ActionResult> {
  await requirePermission("marketing.manage");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_coupon", { p_id: id });
  if (error) return { ok: false, error: error.message };
  done();
  return { ok: true, message: "Coupon deleted." };
}
