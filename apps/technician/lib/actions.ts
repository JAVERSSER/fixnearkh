"use server";

import { revalidatePath } from "next/cache";
import { JOB_STATUS_META, TECHNICIAN_JOB_SELECT, canTransition, toTechnicianJob, type JobRow, type JobStatus, type JobWithDetails } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";
import { getTechnicianSession } from "./data";

/**
 * `cancelled` = the customer cancelled this job.
 * `taken` = another technician accepted the customer's request first (0007_first_accept_wins.sql).
 */
export type ClosedCode = "cancelled" | "taken";
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; code?: ClosedCode };

const CANCELLED_BY_CUSTOMER = "The customer cancelled this request.";
const TAKEN = "Another technician already accepted this request.";

/** transition_job raises with hint "taken" when it loses the race. */
const isTaken = (e: { hint?: string | null; message: string }) => e.hint === "taken" || /already accepted/i.test(e.message);

async function loadOwnJob(id: string) {
  const supabase = await createClient();
  const session = await getTechnicianSession();
  if (session.status !== "linked") return { supabase, error: "Please sign in with your technician account." } as const;
  const { data, error } = await supabase.from("jobs").select("id, status, technician_id, cancelled_by").eq("id", id).maybeSingle();
  if (error) return { supabase, error: error.message } as const;
  if (!data || data.technician_id !== session.technicianId) return { supabase, error: "Job not found" } as const;
  const job = data as Pick<JobRow, "id" | "status" | "technician_id" | "cancelled_by">;
  if (job.status === "cancelled" && job.cancelled_by === "customer") return { supabase, error: CANCELLED_BY_CUSTOMER, closed: "cancelled" } as const;
  if (job.status === "cancelled" && job.cancelled_by === "system") return { supabase, error: TAKEN, closed: "taken" } as const;
  return { supabase, job } as const;
}

/**
 * The write functions return the bare jobs row (no address). Re-read it with the
 * address join, so accepting a job shows the address straight away.
 */
async function reloadJob(supabase: Awaited<ReturnType<typeof createClient>>, row: JobRow): Promise<JobWithDetails> {
  const { data } = await supabase.from("jobs").select(TECHNICIAN_JOB_SELECT).eq("id", row.id).maybeSingle();
  return toTechnicianJob((data as JobRow | null) ?? row);
}

/** Moves a job to its next status. The database re-checks the transition. */
export async function transitionJob(
  id: string,
  to: JobStatus,
  extra: { amount?: number; rejectReason?: string } = {},
): Promise<ActionResult<JobWithDetails>> {
  if (!(to in JOB_STATUS_META)) return { ok: false, error: "Unknown status" };
  if (to === "completed" || to === "disputed") return { ok: false, error: "Only the customer can confirm a job or report a problem." };
  if (to === "awaiting_confirmation") return { ok: false, error: "Use the Job done form to finish a job." };
  const loaded = await loadOwnJob(id);
  if ("error" in loaded) return { ok: false, error: loaded.error!, code: "closed" in loaded ? loaded.closed : undefined };
  if (!canTransition(loaded.job.status, to)) return { ok: false, error: `Cannot move job from ${loaded.job.status} to ${to}` };

  const { data, error } = await loaded.supabase.rpc("transition_job", {
    p_job_id: id,
    p_to: to,
    p_amount: extra.amount ?? null,
    p_reject_reason: extra.rejectReason ?? null,
  });
  if (error) return isTaken(error) ? { ok: false, error: TAKEN, code: "taken" } : { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: await reloadJob(loaded.supabase, data as JobRow) };
}

/**
 * "Job done": final price plus the optional summary and work photos. The photos
 * are already in the job-photos bucket (uploaded from the browser); the database
 * checks they exist before moving the job to awaiting_confirmation.
 */
export async function completeJob(
  id: string,
  input: { amount: number; summary?: string; photoPaths?: string[] },
): Promise<ActionResult<JobWithDetails>> {
  const summary = input.summary?.trim() || null;
  const photoPaths = input.photoPaths ?? [];
  if (!(input.amount > 0)) return { ok: false, error: "Enter the final price." };
  if (summary && summary.length > 500) return { ok: false, error: "The summary is too long (500 characters max)." };
  if (photoPaths.length > 6) return { ok: false, error: "Up to 6 photos." };

  const loaded = await loadOwnJob(id);
  if ("error" in loaded) return { ok: false, error: loaded.error!, code: "closed" in loaded ? loaded.closed : undefined };
  if (!canTransition(loaded.job.status, "awaiting_confirmation")) return { ok: false, error: `Cannot finish a job that is ${loaded.job.status}` };

  const { data, error } = await loaded.supabase.rpc("submit_job_completion", {
    p_job_id: id,
    p_amount: input.amount,
    p_summary: summary,
    p_photo_paths: photoPaths,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: await reloadJob(loaded.supabase, data as JobRow) };
}

/** Saves a quote or a cash receipt on a job. */
export async function updateJobDetails(
  id: string,
  patch: { quote?: number; cashReceived?: boolean },
): Promise<ActionResult<JobWithDetails>> {
  const loaded = await loadOwnJob(id);
  if ("error" in loaded) return { ok: false, error: loaded.error!, code: "closed" in loaded ? loaded.closed : undefined };

  const { data, error } = await loaded.supabase.rpc("update_job_details", {
    p_job_id: id,
    p_quote: patch.quote ?? null,
    p_cash_received: patch.cashReceived ?? null,
  });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, data: await reloadJob(loaded.supabase, data as JobRow) };
}
