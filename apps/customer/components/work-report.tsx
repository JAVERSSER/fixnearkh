"use client";

import { ClipboardCheck } from "lucide-react";
import type { JobWithDetails } from "@fixnear/core";
import { useLocale } from "@fixnear/ui/i18n";

type Photo = { path: string; url: string };

/** What the technician did, as they wrote and photographed it when finishing the job. */
export function WorkReport({ job, photos = [] }: { job: JobWithDetails; photos?: Photo[] }) {
  const { t } = useLocale();
  if (!job.completionSummary && photos.length === 0) return null;
  return (
    <div className="border-t border-line px-4 py-3">
      <p className="mb-1.5 inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-ink-subtle">
        <ClipboardCheck className="size-3.5" aria-hidden /> {t("cj.workDone")}
      </p>
      {job.completionSummary && <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-ink">{job.completionSummary}</p>}
      {photos.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <li key={p.path}>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-line">
                {/* Signed, short-lived URLs: next/image can't cache them, so a plain img. */}
                <img src={p.url} alt={t("cj.workPhoto", { n: i + 1 })} className="size-20 object-cover" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
