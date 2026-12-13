"use server";

import { revalidatePath } from "next/cache";
import { SUBSCRIPTION_METHODS, formatDate, formatUsd } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

export type SubscriptionQuote = {
  amount: number;
  promotion: { title: string; discount: number; months: number } | null;
  coupon: { code: string; discount: number } | null;
  couponError: string | null;
  applied: "promotion" | "coupon" | null;
  discount: number;
  total: number;
};

const COUPON_ERRORS: Record<string, string> = {
  invalid: "That code isn't a valid technician coupon.",
  expired: "That code has expired.",
  category: "That code isn't for this technician's categories.",
  min_amount: "The payment is below that code's minimum.",
  max_amount: "The payment is above that code's maximum.",
  used_up: "That code has been used up.",
  already_used: "This technician has already used that code.",
  promotion_better: "The promotion already gives more, so the code won't be used.",
};

/** The price after promotions/coupon for a payment staff are about to record (0027). Null when discounts aren't set up. */
export async function quoteSubscriptionPayment(technicianId: string, months: number, couponCode: string): Promise<SubscriptionQuote | null> {
  await requirePermission("finance.settle");
  if (!technicianId || !Number.isInteger(months) || months < 1 || months > 12) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("admin_quote_subscription_discount", { p_technician_id: technicianId, p_months: months, p_coupon_code: couponCode.trim().toUpperCase() || null })
    .single();
  if (error) return null;
  const q = data as Record<string, string | number | null>;
  const n = (v: string | number | null | undefined) => (v == null ? 0 : Number(v));
  return {
    amount: n(q.amount),
    promotion: q.promotion_id ? { title: String(q.promotion_title), discount: n(q.promotion_discount), months: n(q.promotion_months) } : null,
    coupon: q.coupon_id ? { code: String(q.coupon_code), discount: n(q.coupon_discount) } : null,
    couponError: q.coupon_error ? COUPON_ERRORS[String(q.coupon_error)] ?? String(q.coupon_error) : null,
    applied: (q.applied as SubscriptionQuote["applied"]) ?? null,
    discount: n(q.discount),
    total: n(q.total),
  };
}

/** Pays a technician everything FixNear owes them for customer discounts, at the office (0028). */
export async function settleDiscountPayout(technicianId: string, note: string): Promise<ActionResult> {
  await requirePermission("finance.settle");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("settle_discount_payout", { p_technician_id: technicianId, p_note: note.trim().slice(0, 500) });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/subscriptions");
  revalidatePath("/audit-logs");
  return { ok: true, message: `Paid out ${formatUsd(Number(data))}.` };
}

/** Records a $5/month subscription payment, with any technician promotion or coupon. Priced, checked again and audit-logged in the database. */
export async function recordSubscriptionPayment(technicianId: string, months: number, method: string, note: string, couponCode = ""): Promise<ActionResult> {
  await requirePermission("finance.settle");
  if (!technicianId) return { ok: false, error: "Choose a technician." };
  if (!Number.isInteger(months) || months < 1 || months > 12) return { ok: false, error: "Choose between 1 and 12 months." };
  if (!SUBSCRIPTION_METHODS.some((m) => m.value === method)) return { ok: false, error: "Choose a payment method." };
  const supabase = await createClient();
  const code = couponCode.trim().toUpperCase();
  // Before 0027 the function has no coupon argument: only send it when there is a code.
  const { data, error } = await supabase.rpc("record_subscription_payment", {
    p_technician_id: technicianId, p_months: months, p_method: method, p_note: note.trim().slice(0, 500),
    ...(code ? { p_coupon_code: code } : {}),
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/subscriptions");
  revalidatePath("/audit-logs");
  revalidatePath("/promotions");
  revalidatePath("/coupons");
  return { ok: true, message: `Paid until ${formatDate(String(data))}.` };
}
