import "server-only";
import { cache } from "react";
import { JOB_SELECT, toJob, toTechnician, type Job, type JobRow, type TechnicianRow } from "@fixnear/core";
import { MOCK_CUSTOMER_LOCATION, MOCK_CUSTOMER_PROFILE } from "@fixnear/mock-data";
import { createClient } from "@fixnear/supabase/server";
import { createServiceClient } from "@fixnear/supabase/service";

/**
 * Data-access seam. Technicians and jobs come from Supabase; the profile
 * still uses DESIGN PREVIEW data from @fixnear/mock-data. Chat and calls load
 * in the browser through @fixnear/comms.
 */

/** Until jobs are tied to accounts, every visitor's jobs belong to this customer. */
export const CURRENT_CUSTOMER = { id: MOCK_CUSTOMER_PROFILE.id, name: MOCK_CUSTOMER_PROFILE.name };

function fail(what: string, error: { message: string }): never {
  throw new Error(`Supabase: could not load ${what} — ${error.message}. Did you run supabase/migrations/0001_init.sql and supabase/seed.sql?`);
}

/**
 * Technicians customers can find: only those with an active $5/month
 * subscription (0015_hide_unsubscribed_technicians.sql). Until that migration
 * is run (PGRST202: function not found), everyone is shown as before.
 */
export async function getDiscoveryTechnicians() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("discoverable_technicians");
  if (error?.code === "PGRST202") {
    const all = await supabase.from("technicians").select("*").order("rating", { ascending: false });
    if (all.error) fail("technicians", all.error);
    return (all.data as TechnicianRow[]).map(toTechnician);
  }
  if (error) fail("technicians", error);
  return (data as TechnicianRow[]).map(toTechnician);
}

export async function getDefaultOrigin() {
  return MOCK_CUSTOMER_LOCATION;
}

/** Cached per request: generateMetadata and the page share one query. */
export const getTechnicianProfile = cache(async (id: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.from("technicians").select("*, reviews(*)").eq("id", id).maybeSingle();
  if (error) fail("technician", error);
  return data ? toTechnician(data as TechnicianRow) : null;
});

export async function getCustomerJobs() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .eq("customer_id", CURRENT_CUSTOMER.id)
    .order("created_at", { ascending: false });
  if (error) fail("jobs", error);
  return (data as JobRow[]).map(toJob);
}

export type WorkPhoto = { path: string; url: string };

/** Statuses after the technician pressed "Job done". */
const FINISHED_STATUSES: readonly string[] = ["awaiting_confirmation", "completed", "disputed"];

/**
 * The technician's work photos for the current customer's finished jobs, with
 * links valid for an hour, keyed by job id.
 *
 * The job-photos bucket is private (0011_job_completion_report.sql) and
 * customers have no sign-in yet, so the database can't tell who is asking.
 * The server reads with the service key instead, and only for jobs it has
 * checked belong to CURRENT_CUSTOMER. Without SUPABASE_SERVICE_ROLE_KEY,
 * returns no photos (the summary still shows).
 */
export async function getWorkPhotos(jobs: Job[]): Promise<Record<string, WorkPhoto[]>> {
  const ids = jobs.filter((j) => FINISHED_STATUSES.includes(j.status)).map((j) => j.id);
  if (ids.length === 0) return {};
  const service = createServiceClient();
  if (!service) {
    if (process.env.NODE_ENV !== "production") console.warn("[customer] SUPABASE_SERVICE_ROLE_KEY not set: work photos are hidden.");
    return {};
  }

  // Re-check ownership on the server: never trust the list passed in.
  const { data: owned } = await service.from("jobs").select("id").in("id", ids).eq("customer_id", CURRENT_CUSTOMER.id);
  const ownedIds = (owned ?? []).map((r: { id: string }) => r.id);
  if (ownedIds.length === 0) return {};

  const { data: rows, error } = await service.from("job_photos").select("job_id, storage_path").in("job_id", ownedIds).order("created_at");
  if (error || !rows?.length) return {};
  const { data: signed } = await service.storage.from("job-photos").createSignedUrls(rows.map((r) => r.storage_path as string), 3600);
  const url = new Map((signed ?? []).flatMap((x) => (x.path && x.signedUrl ? [[x.path, x.signedUrl] as const] : [])));

  const out: Record<string, WorkPhoto[]> = {};
  for (const r of rows as { job_id: string; storage_path: string }[]) {
    const u = url.get(r.storage_path);
    if (u) (out[r.job_id] ??= []).push({ path: r.storage_path, url: u });
  }
  return out;
}

export async function getCustomerProfile() {
  return MOCK_CUSTOMER_PROFILE;
}

/** Statuses where a request is still open (not finished, cancelled or disputed). */
const OPEN_STATUSES = ["pending", "accepted", "on_the_way", "arrived", "working", "awaiting_confirmation"] as const;

/** The current customer's latest open request with one technician, if any. */
export async function getOpenJobWithTechnician(technicianId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .eq("customer_id", CURRENT_CUSTOMER.id)
    .eq("technician_id", technicianId)
    .in("status", OPEN_STATUSES)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail("jobs", error);
  return data ? toJob(data as JobRow) : null;
}

/** The current customer's open requests, newest first, at most one per technician. */
export async function getOpenRequests() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(JOB_SELECT)
    .eq("customer_id", CURRENT_CUSTOMER.id)
    .in("status", OPEN_STATUSES)
    .order("created_at", { ascending: false });
  if (error) fail("jobs", error);
  const seen = new Set<string>();
  return (data as JobRow[]).map(toJob).filter((j) => !seen.has(j.technicianId) && !!seen.add(j.technicianId));
}
