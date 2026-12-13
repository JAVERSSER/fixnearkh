import { cache } from "react";
import { redirect } from "next/navigation";
import { MOCK_REQUIREMENTS } from "@fixnear/mock-data";
import { JOB_SELECT, can, getCategory, splitCommission, toJob, type AdminRole, type CategorySlug, type JobRow, type Permission, type VerificationApplication, type VerificationStatus } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/server";

/**
 * Data-access seam. Dashboard numbers, charts, recent jobs and the
 * verification queue are live from Supabase, and so is the admin session.
 * Only the verification requirements (configuration, not records) are still preview.
 */
export type Admin = { id: string; email: string; name: string; role: AdminRole };
export type AdminSession =
  | { status: "signed_out" }
  | { status: "not_admin"; email: string; setupNeeded?: boolean }
  | { status: "admin"; admin: Admin };

/**
 * The signed-in account and its admin role, from Supabase Auth and
 * public.admin_users (migration 0008). Cached per request.
 */
export const getAdminSession = cache(async (): Promise<AdminSession> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error && error.name !== "AuthSessionMissingError") throw new Error(`Supabase: could not read your session — ${error.message}`);
  const claims = data?.claims;
  if (!claims?.sub) return { status: "signed_out" };
  const email = typeof claims.email === "string" ? claims.email : "";

  const { data: rows, error: roleError } = await supabase.rpc("current_admin");
  // PGRST202: the function doesn't exist yet → migration 0008 hasn't been run.
  if (roleError?.code === "PGRST202") return { status: "not_admin", email, setupNeeded: true };
  if (roleError) throw new Error(`Supabase: could not check your admin role — ${roleError.message}. Did you run supabase/migrations/0008_admin_auth.sql?`);
  const row = (rows as { user_id: string; email: string; display_name: string; role: AdminRole }[] | null)?.[0];
  if (!row) return { status: "not_admin", email };
  return { status: "admin", admin: { id: row.user_id, email: row.email, name: row.display_name, role: row.role } };
});

/** For pages: the signed-in admin, or a redirect to /sign-in or /no-access. */
export async function getCurrentAdmin(): Promise<Admin> {
  const session = await getAdminSession();
  if (session.status === "signed_out") redirect("/sign-in");
  if (session.status === "not_admin") redirect("/no-access");
  return session.admin;
}

/** Signed in, an admin, and allowed this permission; otherwise redirects. The database re-checks every write. */
export async function requirePermission(permission: Permission) {
  const admin = await getCurrentAdmin();
  if (!can(admin.role, permission)) redirect(`/no-access?need=${encodeURIComponent(permission)}`);
  return admin;
}

/** Platform commission rate in percent. Matches the technician app until commission_rules exists. */
const COMMISSION_RATE = 10;
const OPEN_STATUSES = ["accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"];
const PENDING_VERIFICATION = ["submitted", "under_review", "more_info_required"];

function fail(what: string, error: { message: string }): never {
  throw new Error(`Supabase: could not load ${what} — ${error.message}. Did you run the files in supabase/migrations?`);
}

type StatsJob = { status: string; category: string; customer_id: string; amount: number | string | null; cash_received: boolean; cancelled_by: "customer" | "technician" | "system" | null; created_at: string };
type StatsTech = { verified: boolean; verification_status: string; work_status: string };

/** Everything on the dashboard, live from Supabase (all time). No preview numbers. */
export async function getVerificationQueue(): Promise<VerificationApplication[]> {
  await requirePermission("verification.review");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technicians")
    .select("id, name, district, categories, years_experience, verification_status, skills, created_at")
    .in("verification_status", PENDING_VERIFICATION)
    .order("created_at", { ascending: true });
  if (error) fail("verification queue", error);
  return (data as { id: string; name: string; district: string; categories: string[]; years_experience: number; verification_status: VerificationStatus; skills: string[]; created_at: string }[]).map((t) => ({
    id: t.id,
    technicianName: t.name,
    phone: "",
    district: t.district,
    categories: t.categories as CategorySlug[],
    yearsExperience: t.years_experience,
    status: t.verification_status,
    submittedAt: t.created_at,
    skills: t.skills,
    documents: [],
  }));
}

export async function getVerificationRequirements() {
  await requirePermission("verification.review");
  return MOCK_REQUIREMENTS;
}
