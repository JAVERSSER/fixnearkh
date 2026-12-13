"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@fixnear/supabase/server";
import type { ActionResult } from "./admin-actions";
import { requirePermission } from "./data";

export type JoinRequest = {
  id: string; email: string; fullName: string; nameKm: string; phone: string; district: string; categories: string[];
  yearsExperience: number; bio: string; lat: number | null; lng: number | null;
  status: "pending" | "approved" | "rejected"; rejectReason: string | null; technicianId: string | null;
  reviewedAt: string | null; createdAt: string; updatedAt: string;
};

type Row = {
  id: string; email: string; full_name: string; name_km: string; phone: string; district: string; categories: string[]; years_experience: number; bio: string;
  lat: number | null; lng: number | null; status: JoinRequest["status"]; reject_reason: string | null; technician_id: string | null;
  reviewed_at: string | null; created_at: string; updated_at: string;
};

/** Technicians who signed up and are waiting for approval (0017). `known: false` before that migration is run. */
export async function getJoinRequests(): Promise<{ known: boolean; requests: JoinRequest[] }> {
  await requirePermission("verification.review");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_technician_applications");
  if (error) return { known: false, requests: [] };
  return {
    known: true,
    requests: (data as Row[]).map((r) => ({
      id: r.id, email: r.email, fullName: r.full_name, nameKm: r.name_km, phone: r.phone, district: r.district, categories: r.categories,
      yearsExperience: r.years_experience, bio: r.bio, lat: r.lat, lng: r.lng, status: r.status, rejectReason: r.reject_reason,
      technicianId: r.technician_id, reviewedAt: r.reviewed_at, createdAt: r.created_at, updatedAt: r.updated_at,
    })),
  };
}

/** Creates the technician profile and links the account. Checked again and audit-logged in the database. */
export async function approveJoinRequest(id: string): Promise<ActionResult> {
  await requirePermission("verification.review");
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_technician_application", { p_id: id });
  if (error) return { ok: false, error: error.message };
  for (const p of ["/join-requests", "/technicians", "/technician-info", "/subscriptions", "/audit-logs"]) revalidatePath(p);
  return { ok: true, message: "Approved. They can now sign in to the technician app; they need a subscription to accept jobs." };
}

export async function rejectJoinRequest(id: string, reason: string): Promise<ActionResult> {
  await requirePermission("verification.review");
  if (reason.trim().length < 5) return { ok: false, error: "Give the applicant a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reject_technician_application", { p_id: id, p_reason: reason.trim() });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/join-requests");
  revalidatePath("/audit-logs");
  return { ok: true, message: "Rejected. The applicant sees your reason and can resubmit." };
}
