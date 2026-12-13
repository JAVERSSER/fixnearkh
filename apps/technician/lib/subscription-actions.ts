"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@fixnear/supabase/server";
import { createServiceClient } from "@fixnear/supabase/service";
import { getTechnicianSession } from "./data";
import { generateKhqr, paywayConfig } from "./payway";
import { settleCheckout, type SettleResult } from "./subscription-checkout";

export type StartResult =
  | { ok: true; free?: false; tranId: string; amount: number; months: number; qrImage: string | null; deeplink: string | null; appStore: string | null; playStore: string | null; expiresAt: number }
  /** A promotion/coupon made it $0: activated straight away, no ABA. */
  | { ok: true; free: true; paidUntil: string }
  /** coupon: why the code no longer works (see SubscriptionQuote.couponError). */
  | { ok: false; error: string; coupon?: string };

export type SubscriptionQuote = {
  amount: number;
  /** Months of this payment that get a promotion, and how much they save. */
  promotion: { title: string; discount: number; months: number } | null;
  coupon: { code: string; discount: number } | null;
  /** invalid · expired · category · min_amount · max_amount · used_up · already_used · promotion_better */
  couponError: string | null;
  couponMinAmount: number | null;
  couponMaxAmount: number | null;
  applied: "promotion" | "coupon" | null;
  discount: number;
  total: number;
};

const cleanCode = (code?: string) => (code ?? "").trim().toUpperCase().slice(0, 32) || null;

/** The price of `months` after technician promotions and the coupon (0027). Null when discounts aren't set up yet. */
export async function quoteSubscription(months: number, couponCode?: string): Promise<SubscriptionQuote | null> {
  const session = await getTechnicianSession();
  if (session.status !== "linked") return null;
  if (!Number.isInteger(months) || months < 1 || months > 12) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quote_subscription_discount", { p_months: months, p_coupon_code: cleanCode(couponCode) }).single();
  if (error) return null;
  const q = data as Record<string, string | number | null>;
  const n = (v: string | number | null | undefined) => (v == null ? 0 : Number(v));
  return {
    amount: n(q.amount),
    promotion: q.promotion_id ? { title: String(q.promotion_title), discount: n(q.promotion_discount), months: n(q.promotion_months) } : null,
    coupon: q.coupon_id ? { code: String(q.coupon_code), discount: n(q.coupon_discount) } : null,
    couponError: q.coupon_error == null ? null : String(q.coupon_error),
    couponMinAmount: q.coupon_min_amount == null ? null : Number(q.coupon_min_amount),
    couponMaxAmount: q.coupon_max_amount == null ? null : Number(q.coupon_max_amount),
    applied: (q.applied as SubscriptionQuote["applied"]) ?? null,
    discount: n(q.discount),
    total: n(q.total),
  };
}

const LIFETIME_MINUTES = 15;

/**
 * Opens a checkout for `months` (with any promotion, and the coupon code if given)
 * and returns an ABA KHQR to scan (or a deeplink on the phone). The database sets the price.
 * If the discount makes it $0, the subscription is activated straight away instead.
 */
export async function startAbaPayment(months: number, couponCode?: string): Promise<StartResult> {
  const session = await getTechnicianSession();
  if (session.status !== "linked") return { ok: false, error: "Please sign in with your technician account." };
  if (!Number.isInteger(months) || months < 1 || months > 12) return { ok: false, error: "Choose between 1 and 12 months." };
  const code = cleanCode(couponCode);
  const cfg = paywayConfig();
  if (!cfg) {
    // Without ABA only a free (fully discounted) payment can go through.
    const q = await quoteSubscription(months, code ?? undefined);
    if (!q || q.total > 0) return { ok: false, error: "ABA payments are not set up yet. Please contact FixNear." };
  }

  const supabase = await createClient();
  // Before 0027 the function has no coupon argument: only send it when there is a code.
  const { data, error } = await supabase.rpc("start_subscription_checkout", { p_months: months, ...(code ? { p_coupon_code: code } : {}) }).single();
  if (error) {
    const reason = error.message.match(/coupon:(\w+)/)?.[1];
    return reason ? { ok: false, error: error.message, coupon: reason } : { ok: false, error: error.message };
  }
  const co = data as { tran_id: string; name: string; months: number; amount: number };

  if (Number(co.amount) === 0) {
    // Fully discounted: nothing to pay at ABA. Complete it on the server (service role only).
    const service = createServiceClient();
    if (!service) return { ok: false, error: "This server can't activate free subscriptions. Please contact FixNear." };
    const { data: paidUntil, error: freeError } = await service.rpc("complete_subscription_checkout", { p_tran_id: co.tran_id, p_paid_amount: 0, p_apv: null });
    if (freeError) return { ok: false, error: freeError.message };
    revalidatePath("/", "layout");
    return { ok: true, free: true, paidUntil: String(paidUntil) };
  }
  if (!cfg) return { ok: false, error: "ABA payments are not set up yet. Please contact FixNear." };

  try {
    const qr = await generateKhqr(cfg, {
      tranId: co.tran_id,
      amount: Number(co.amount),
      description: `FixNear subscription ${co.months} month${co.months > 1 ? "s" : ""}`,
      firstName: co.name ?? "",
      lifetimeMinutes: LIFETIME_MINUTES,
    });
    return {
      ok: true,
      tranId: co.tran_id,
      amount: Number(co.amount),
      months: co.months,
      qrImage: qr.qrImage,
      deeplink: qr.deeplink,
      appStore: qr.appStore,
      playStore: qr.playStore,
      expiresAt: Date.now() + LIFETIME_MINUTES * 60_000,
    };
  } catch (e) {
    console.error(e);
    return { ok: false, error: "Couldn't reach ABA PayWay. Please try again." };
  }
}

/** Polled by the payment screen. Only checks checkouts that belong to the signed-in technician. */
export async function checkAbaPayment(tranId: string): Promise<SettleResult> {
  const session = await getTechnicianSession();
  if (session.status !== "linked") return { status: "failed", error: "Please sign in again." };
  const supabase = await createClient();
  // RLS: only returns the row if it's this technician's.
  const { data } = await supabase.from("subscription_checkouts").select("tran_id").eq("tran_id", tranId).maybeSingle();
  if (!data) return { status: "failed", error: "Payment not found." };

  try {
    const result = await settleCheckout(tranId);
    if (result.status === "paid") revalidatePath("/", "layout");
    return result;
  } catch (e) {
    console.error(e);
    return { status: "pending" };
  }
}
