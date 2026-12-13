"use server";

import { createClient } from "@fixnear/supabase/server";
import { getCurrentAdmin } from "./data";

const BUCKET = "job-photos";

/**
 * A job's work photos with short-lived links, oldest first. The database
 * decides access (0011_job_completion_report.sql): admins without jobs.manage,
 * or before that migration, get an empty list instead of an error.
 */
export async function getJobPhotos(jobId: string): Promise<{ path: string; url: string }[]> {
  await getCurrentAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("job_photos").select("storage_path").eq("job_id", jobId).order("created_at");
  if (error || !data?.length) return [];
  const paths = (data as { storage_path: string }[]).map((r) => r.storage_path);
  const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  return (signed ?? []).flatMap((s) => (s.path && s.signedUrl ? [{ path: s.path, url: s.signedUrl }] : []));
}
