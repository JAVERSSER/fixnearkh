"use client";

import { createClient } from "@fixnear/supabase/client";

/** Private bucket made by supabase/migrations/0011_job_completion_report.sql. */
export const JOB_PHOTOS_BUCKET = "job-photos";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

/**
 * Uploads work photos to <job id>/<random id>.<ext> and returns their paths.
 * The bucket only accepts them from the job's own technician while the job
 * is "working", so call this before submitting the completion.
 */
export async function uploadJobPhotos(jobId: string, files: File[]): Promise<string[]> {
  if (files.length === 0) return [];
  const supabase = createClient();
  return Promise.all(
    files.map(async (file) => {
      const ext = EXTENSIONS[file.type];
      if (!ext) throw new Error(`${file.name}: only photos (JPG, PNG, WebP, HEIC…) can be uploaded.`);
      const path = `${jobId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(JOB_PHOTOS_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(`${file.name}: ${error.message}`);
      return path;
    }),
  );
}

/** Paths and short-lived links of a job's work photos, oldest first. Empty if none (or no access). */
export async function loadJobPhotos(jobId: string): Promise<{ path: string; url: string }[]> {
  const supabase = createClient();
  const { data, error } = await supabase.from("job_photos").select("storage_path").eq("job_id", jobId).order("created_at");
  if (error || !data?.length) return [];
  const paths = (data as { storage_path: string }[]).map((r) => r.storage_path);
  const { data: signed } = await supabase.storage.from(JOB_PHOTOS_BUCKET).createSignedUrls(paths, 3600);
  return (signed ?? []).flatMap((s) => (s.path && s.signedUrl ? [{ path: s.path, url: s.signedUrl }] : []));
}
