"use server";

import { revalidatePath } from "next/cache";
import { RATING_COMMENT_MAX, REQUEST_PLACEHOLDER, canCustomerCancel, getCategory, haversineKm, type CategorySlug, type JobRow } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { CURRENT_CUSTOMER, getDefaultOrigin, getOpenJobWithTechnician, getTechnicianProfile } from "./data";
import { serviceRequestSchema, type ServiceRequestInput } from "./request-schema";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Start hour (Phnom Penh, UTC+7) for each preferred-time slot. */
const SLOT_HOUR = { morning: 8, afternoon: 13, evening: 17 } as const;

function scheduledFor(date: string | undefined, time: NonNullable<ServiceRequestInput["time"]>) {
  const today = new Date().toISOString().slice(0, 10);
  if (!date || date < today) date = today;
  if (time === "asap") {
    return date <= today ? new Date().toISOString() : `${date}T08:00:00+07:00`;
  }
  return `${date}T${String(SLOT_HOUR[time]).padStart(2, "0")}:00:00+07:00`;
}

/** Saves a customer's service request as a new pending job. */
export async function createServiceRequest(technicianId: string, input: ServiceRequestInput): Promise<ActionResult<{ code: string }>> {
  const parsed = serviceRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request" };
  const data = parsed.data;

  const technician = await getTechnicianProfile(technicianId);
  if (!technician) return { ok: false, error: "Technician not found" };
  const open = await getOpenJobWithTechnician(technicianId);
  if (open) return { ok: false, error: `You already have an open request (${open.code}) with this technician. Cancel it or wait until it's finished.` };

  // Fields are optional for the customer, but the jobs table still needs a
  // title (5–80 chars), description (10+ chars) and address (3+ chars).
  const categoryName = getCategory(data.category as CategorySlug)?.en ?? data.category;
  const rawDescription = data.description ?? "";
  // No separate title field any more: use the first line of the description.
  const firstLine = rawDescription.split("\n")[0]!.trim();
  const rawTitle = data.title || (firstLine.length > 60 ? `${firstLine.slice(0, 59).trimEnd()}…` : firstLine);
  const title = rawTitle.length >= 5 ? rawTitle.slice(0, 80) : `${categoryName} request${rawTitle ? `: ${rawTitle}` : ""}`.slice(0, 80);
  const description = rawDescription.length >= 10
    ? rawDescription
    : rawDescription
      ? `Customer says: ${rawDescription}`
      : data.mediaInChat ? "See the photos or voice note the customer sent in chat." : REQUEST_PLACEHOLDER.description;
  const pinned = data.lat != null && data.lng != null;
  // No typed address: the GPS pin is the address (the database also stores it as the job's location).
  const address = data.address.length >= 3 ? data.address : `${data.lat!.toFixed(5)}, ${data.lng!.toFixed(5)}`;

  const origin = await getDefaultOrigin();
  const supabase = await createClient();
  const { data: job, error } = await supabase.rpc("create_service_request", {
    p_technician_id: technicianId,
    p_customer_id: CURRENT_CUSTOMER.id,
    p_customer_name: CURRENT_CUSTOMER.name,
    p_category: data.category,
    p_title: title,
    p_description: description,
    p_address: address,
    p_scheduled_for: scheduledFor(data.date, data.time),
    p_preferred_time: data.time,
    p_notes: data.notes?.trim() || null,
    p_distance_km: haversineKm(origin, technician.location),
  });
  if (error) return { ok: false, error: error.message };

  // Typed address + GPS: attach the pin too, so the technician sees the job on the map (0023).
  if (pinned && data.address.length >= 3) {
    const { error: pinError } = await supabase.rpc("set_job_location", { p_job_id: (job as JobRow).id, p_customer_id: CURRENT_CUSTOMER.id, p_lat: data.lat, p_lng: data.lng });
    if (pinError && pinError.code !== "PGRST202") console.error("set_job_location", pinError.message); // the request itself was sent
  }

  revalidatePath("/bookings");
  return { ok: true, data: { code: (job as JobRow).code } };
}

/** Why a coupon code didn't apply; the confirm screen translates these. */
export type CouponError = "invalid" | "expired" | "category" | "min_amount" | "max_amount" | "used_up" | "already_used" | "promotion_better";

export type DiscountQuote = {
  amount: number;
  /** The best live promotion for this job, even if a coupon beat it. */
  promotion: { title: string; discount: number } | null;
  coupon: { code: string; discount: number } | null;
  couponError: CouponError | null;
  /** For couponError "min_amount" / "max_amount": the job price limit of the code. */
  couponMinAmount: number | null;
  couponMaxAmount: number | null;
  applied: "promotion" | "coupon" | null;
  discount: number;
  total: number;
};

const cleanCode = (code?: string) => (code ?? "").trim().toUpperCase().slice(0, 32) || null;

/**
 * What the customer would pay: best promotion, or their coupon if it's bigger.
 * Only a preview; confirmJobCompletion works it out again in the database.
 */
export async function quoteJobDiscount(jobId: string, couponCode?: string): Promise<ActionResult<DiscountQuote>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("quote_job_discount", { p_job_id: jobId, p_customer_id: CURRENT_CUSTOMER.id, p_coupon_code: cleanCode(couponCode) })
    .single();
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Discounts aren't set up yet. Run supabase/migrations/0026_checkout_discounts.sql." };
    return { ok: false, error: error.message };
  }
  const q = data as Record<string, string | number | null>;
  const n = (v: string | number | null | undefined) => (v == null ? 0 : Number(v));
  return {
    ok: true,
    data: {
      amount: n(q.amount),
      promotion: q.promotion_id ? { title: String(q.promotion_title), discount: n(q.promotion_discount) } : null,
      coupon: q.coupon_id ? { code: String(q.coupon_code), discount: n(q.coupon_discount) } : null,
      couponError: (q.coupon_error as CouponError | null) ?? null,
      couponMinAmount: q.coupon_min_amount == null ? null : Number(q.coupon_min_amount),
      couponMaxAmount: q.coupon_max_amount == null ? null : Number(q.coupon_max_amount),
      applied: (q.applied as DiscountQuote["applied"]) ?? null,
      discount: n(q.discount),
      total: n(q.total),
    },
  };
}

/**
 * The customer confirms the finished job and its price → completed, with any
 * promotion or coupon. The database re-checks ownership, status and the discount.
 * A coupon that stopped working since the preview fails with error "coupon:<reason>".
 */
export async function confirmJobCompletion(jobId: string, couponCode?: string): Promise<ActionResult<{ discount: number; total: number }>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_job_completion", { p_job_id: jobId, p_customer_id: CURRENT_CUSTOMER.id, p_coupon_code: cleanCode(couponCode) });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Confirming isn't set up yet. Run supabase/migrations/0012_customer_confirm.sql and 0026_checkout_discounts.sql." };
    return { ok: false, error: error.message };
  }
  const job = data as JobRow;
  const discount = Number(job.discount_amount ?? 0);
  revalidatePath("/bookings");
  return { ok: true, data: { discount, total: Number(job.amount ?? 0) - discount } };
}

/** The customer reports a problem with a finished job instead of confirming → disputed. */
export async function disputeJobCompletion(jobId: string, reason: string): Promise<ActionResult> {
  const text = reason.trim();
  if (text.length < 3 || text.length > 300) return { ok: false, error: "Please give a reason (3–300 characters)." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("dispute_job_completion", { p_job_id: jobId, p_customer_id: CURRENT_CUSTOMER.id, p_reason: text });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Reporting a problem isn't set up yet. Run supabase/migrations/0012_customer_confirm.sql." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/bookings");
  return { ok: true, data: undefined };
}

/** Cancels one of the current customer's requests. The database re-checks ownership and status. */
export async function cancelServiceRequest(jobId: string, reason: string): Promise<ActionResult> {
  const text = reason.trim();
  if (text.length < 3 || text.length > 300) return { ok: false, error: "Please give a reason (3–300 characters)." };

  const supabase = await createClient();
  const { data: job, error: loadError } = await supabase
    .from("jobs")
    .select("id, status, customer_id")
    .eq("id", jobId)
    .maybeSingle();
  if (loadError) return { ok: false, error: loadError.message };
  if (!job || job.customer_id !== CURRENT_CUSTOMER.id) return { ok: false, error: "Job not found." };
  if (!canCustomerCancel(job.status)) return { ok: false, error: "This job can no longer be cancelled. The technician has already arrived." };

  const { error } = await supabase.rpc("cancel_service_request", {
    p_job_id: jobId,
    p_customer_id: CURRENT_CUSTOMER.id,
    p_reason: text,
  });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Cancelling isn't set up yet. Run supabase/migrations/0004_customer_cancel.sql." };
    return { ok: false, error: error.message };
  }

  revalidatePath("/bookings");
  return { ok: true, data: undefined };
}

/**
 * The customer rates the technician for a completed job (once): 1–5 stars and
 * an optional comment. The database checks ownership and status, adds it to the
 * technician's public reviews and updates their average (0030_job_ratings.sql).
 */
export async function rateJob(jobId: string, stars: number, comment?: string): Promise<ActionResult> {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: "Choose 1 to 5 stars." };
  const text = (comment ?? "").trim();
  if (text.length > RATING_COMMENT_MAX) return { ok: false, error: `Comment is too long (${RATING_COMMENT_MAX} characters max).` };
  const supabase = await createClient();
  const { error } = await supabase.rpc("rate_job", { p_job_id: jobId, p_customer_id: CURRENT_CUSTOMER.id, p_rating: stars, p_comment: text || null });
  if (error) {
    if (error.code === "PGRST202") return { ok: false, error: "Ratings aren't set up yet. Run supabase/migrations/0030_job_ratings.sql." };
    return { ok: false, error: error.message };
  }
  revalidatePath("/bookings");
  return { ok: true, data: undefined };
}
