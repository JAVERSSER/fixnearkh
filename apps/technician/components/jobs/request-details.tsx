"use client";

import type { ReactNode } from "react";
import { Clock3, ExternalLink, FileText, Lock, MapPin, MessageSquareText, Zap } from "lucide-react";
import { PREFERRED_TIME_LABEL, formatDistance, isPlaceholder, parseCoordinates, technicianCanSeeAddress } from "@fixnear/core";
import { cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import type { BoardJob } from "./jobs-provider";

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 shrink-0 text-ink-subtle [&>svg]:size-4" aria-hidden>{icon}</span>
      <div className="min-w-0 flex-1">
        <dt className="text-2xs font-medium uppercase tracking-wide text-ink-subtle">{label}</dt>
        <dd className="mt-0.5 whitespace-pre-line break-words text-[13px] leading-relaxed text-ink">{children}</dd>
      </div>
    </div>
  );
}

function NotGiven() {
  const { t } = useLocale();
  return <span className="italic text-ink-subtle">{t("rd.notGiven")}</span>;
}

/** A typed address (with a map link when the customer also sent GPS), or a GPS pin shown as a map link. */
function Address({ value, location }: { value: string; location?: { lat: number; lng: number } }) {
  const { t } = useLocale();
  const pin = parseCoordinates(value);
  if (!pin) {
    if (!location) return <>{value}</>;
    return (
      <>
        {value}{" "}
        <a href={`https://www.google.com/maps/search/?api=1&query=${location.lat},${location.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-brand hover:underline">
          {t("rd.pinned")} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </>
    );
  }
  return (
    <a href={`https://www.google.com/maps/search/?api=1&query=${pin.lat},${pin.lng}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
      {t("rd.pinned")} <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

/** What the customer asked for, shown on the technician's job card. */
export function RequestDetails({ job }: { job: BoardJob }) {
  const { t, locale } = useLocale();
  const noDescription = isPlaceholder("description", job.description);
  const addressHidden = !technicianCanSeeAddress(job.status);
  // While hidden the server doesn't send the address, so we can't tell whether one was given.
  const noAddress = !addressHidden && isPlaceholder("address", job.address);
  const asap = job.preferredTime === "asap";
  const quick = noDescription && !job.notes;

  return (
    <div className="border-t border-line px-4 py-3">
      {(asap || quick) && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {asap && (
            <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-2xs font-semibold text-warning">
              <Zap className="size-3" aria-hidden /> {t("rd.asap")}
            </span>
          )}
          {quick && (
            <span className="inline-flex items-center rounded-full bg-bg px-2 py-0.5 text-2xs font-medium text-ink-muted">
              {t("rd.quick")}
            </span>
          )}
        </div>
      )}
      <dl className="flex flex-col gap-3">
        <Row icon={<FileText />} label={t("rd.problem")}>
          {noDescription ? <NotGiven /> : job.description}
        </Row>
        <Row icon={<MapPin />} label={t("rd.address")}>
          {addressHidden ? (
            job.status === "pending" ? (
              <span className="inline-flex items-center gap-1.5 text-ink-muted">
                <Lock className="size-3.5" aria-hidden /> {t("rd.sharedOnAccept", { distance: formatDistance(job.distanceKm) })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-ink-subtle"><Lock className="size-3.5" aria-hidden /> {t("rd.notShared")}</span>
            )
          ) : noAddress ? <NotGiven /> : <Address value={job.address!} location={job.customerLocation} />}
        </Row>
        {job.preferredTime && !asap && (
          <Row icon={<Clock3 />} label={t("rd.time")}>{PREFERRED_TIME_LABEL[job.preferredTime][locale]}</Row>
        )}
        {job.notes && (
          <Row icon={<MessageSquareText />} label={t("rd.notes")}>
            <span className={cn("block rounded-lg bg-bg px-2.5 py-1.5")}>{job.notes}</span>
          </Row>
        )}
      </dl>
    </div>
  );
}
