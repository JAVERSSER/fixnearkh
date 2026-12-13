"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import type { JobStatus } from "@fixnear/core";
import { useLocale } from "@fixnear/ui/i18n";
import { loadJobPhotos } from "@/lib/job-photos";
import type { BoardJob } from "./jobs-provider";

const FINISHED: readonly JobStatus[] = ["awaiting_confirmation", "completed", "disputed"];

/** What the technician wrote and photographed in the "Job done" form. */
export function CompletionReport({ job }: { job: BoardJob }) {
  const { t } = useLocale();
  const finished = FINISHED.includes(job.status);
  const [photos, setPhotos] = useState<{ path: string; url: string }[]>([]);

  useEffect(() => {
    if (!finished) return;
    let live = true;
    void loadJobPhotos(job.id).then((p) => { if (live) setPhotos(p); });
    return () => { live = false; };
  }, [job.id, finished]);

  if (!finished || (!job.completionSummary && photos.length === 0)) return null;

  return (
    <div className="border-t border-line px-4 py-3">
      <p className="mb-1.5 inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-ink-subtle">
        <ClipboardCheck className="size-3.5" aria-hidden /> {t("tj.workDone")}
      </p>
      {job.completionSummary && <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-ink">{job.completionSummary}</p>}
      {photos.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {photos.map((p) => (
            <li key={p.path}>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-line">
                {/* Signed, short-lived URLs: next/image can't cache them, so a plain img. */}
                <img src={p.url} alt="" className="size-16 object-cover" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
