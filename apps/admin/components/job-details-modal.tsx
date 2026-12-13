"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClipboardCheck, ExternalLink, ImageOff, Navigation } from "lucide-react";
import { JOB_STATUS_META, formatCreatedAt, formatUsd, getCategory, type JobWithDetails } from "@fixnear/core";
import { Modal, Skeleton, StatusBadge } from "@fixnear/ui";
import { MapContainer, TechnicianMarker, type MapApi, type MapMarker } from "@fixnear/ui/map";
import { getJobPhotos } from "@/lib/job-report";
import { agoShort, useOneTechnicianLive } from "@/lib/use-technician-live";

/** Jobs where the technician's whereabouts matter: accepted until they finish. */
const UNDER_WAY = ["accepted", "on_the_way", "arrived", "working"];
const WORK = { online: ["Online", "success"], busy: ["Busy", "warning"], away: ["Away", "neutral"], offline: ["Offline", "neutral"] } as const;

/** The assigned technician on a map: live GPS (0020) while fresh, otherwise their profile pin. */
function TechnicianLocation({ job }: { job: JobWithDetails }) {
  const live = useOneTechnicianLive(job.technicianId);
  const api = useRef<MapApi | null>(null);
  const lat = live?.location.lat, lng = live?.location.lng;
  // Follow the technician as new fixes arrive.
  useEffect(() => {
    if (lat != null && lng != null) api.current?.flyTo({ lat, lng });
  }, [lat, lng]);
  const markers: MapMarker[] = useMemo(
    () => (live ? [{ id: "tech", position: live.location, content: <TechnicianMarker name={job.technicianName} status={live.workStatus} live={!!live.liveAt} selected /> }] : []),
    [live, job.technicianName],
  );

  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-bg px-4 py-2.5">
        <h3 className="inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-ink-subtle">
          <Navigation className="size-3.5" aria-hidden /> Technician location
        </h3>
        {live && (
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={WORK[live.workStatus][1]} dot={false}>{WORK[live.workStatus][0]}</StatusBadge>
            {live.liveAt ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-2xs font-medium text-success">
                <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success" />Live · {agoShort(live.liveAt)}
              </span>
            ) : (
              <span className="text-2xs text-ink-subtle">No live GPS · showing profile pin</span>
            )}
          </span>
        )}
      </div>
      <div className="relative h-56">
        {live ? (
          <MapContainer key={job.id} center={live.location} zoom={14} markers={markers} onReady={(a) => { api.current = a; }} className="h-full w-full" ariaLabel={`${job.technicianName}'s location`} />
        ) : (
          <Skeleton className="h-full w-full rounded-none" />
        )}
      </div>
      {live && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-xs text-ink-muted">
          <span className="tabular">
            {live.location.lat.toFixed(5)}, {live.location.lng.toFixed(5)}
            {job.district ? ` · job in ${job.district}` : ""}
          </span>
          <a href={`https://www.google.com/maps?q=${live.location.lat},${live.location.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
            Open in Google Maps <ExternalLink className="size-3" aria-hidden />
          </a>
        </div>
      )}
    </section>
  );
}

/** Statuses after the technician pressed "Job done". */
const FINISHED = ["awaiting_confirmation", "completed", "disputed"];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-[13px]">
      <dt className="text-ink-subtle">{label}</dt>
      <dd className="text-right font-medium text-ink">{children}</dd>
    </div>
  );
}

/** One job's details, including the technician's work summary and photos. */
export function JobDetailsModal({ job, onClose }: { job: JobWithDetails | null; onClose: () => void }) {
  const [photos, setPhotos] = useState<{ path: string; url: string }[] | null>(null);
  const finished = !!job && FINISHED.includes(job.status);

  useEffect(() => {
    setPhotos(null);
    if (!job || !finished) return;
    let live = true;
    getJobPhotos(job.id).then((p) => { if (live) setPhotos(p); }, () => { if (live) setPhotos([]); });
    return () => { live = false; };
  }, [job, finished]);

  const meta = job ? JOB_STATUS_META[job.status] : null;

  return (
    <Modal open={!!job} onClose={onClose} title={job ? `${job.code} · ${job.title}` : ""} description={job ? `${job.customerName} → ${job.technicianName}` : undefined} size="lg">
      {job && meta && (
        <div className="flex flex-col gap-5">
          <dl className="divide-y divide-line">
            <Row label="Status"><StatusBadge tone={meta.tone}>{meta.en}</StatusBadge></Row>
            <Row label="Category">{getCategory(job.category).en}</Row>
            <Row label="Final price">{job.amount !== null ? formatUsd(job.amount) : <span className="font-normal text-ink-subtle">—</span>}</Row>
            {job.quote !== undefined && <Row label="Quote">{formatUsd(job.quote)}</Row>}
            <Row label="Cash received">{job.cashReceived ? "Yes" : "No"}</Row>
            <Row label="Created">{formatCreatedAt(job.createdAt)}</Row>
            {job.rejectReason && <Row label="Reason">{job.rejectReason}</Row>}
            {job.confirmedAt && <Row label="Customer confirmed">{formatCreatedAt(job.confirmedAt)}</Row>}
            {job.disputeReason && <Row label="Customer's problem"><span className="text-danger">{job.disputeReason}</span></Row>}
          </dl>

          {UNDER_WAY.includes(job.status) && <TechnicianLocation job={job} />}

          {job.description && (
            <section>
              <h3 className="mb-1 text-2xs font-medium uppercase tracking-wide text-ink-subtle">Customer&apos;s request</h3>
              <p className="whitespace-pre-line break-words text-[13px] leading-relaxed">{job.description}</p>
            </section>
          )}

          {finished && (
            <section className="rounded-xl border border-line p-4">
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-ink-subtle">
                <ClipboardCheck className="size-3.5" aria-hidden /> Work done (from the technician)
              </h3>
              {job.completionSummary
                ? <p className="whitespace-pre-line break-words text-[13px] leading-relaxed">{job.completionSummary}</p>
                : <p className="text-[13px] italic text-ink-subtle">No summary written.</p>}

              <div className="mt-3">
                {photos === null ? (
                  <div className="flex gap-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="size-24 rounded-lg" />)}</div>
                ) : photos.length === 0 ? (
                  <p className="inline-flex items-center gap-1.5 text-xs text-ink-subtle"><ImageOff className="size-3.5" aria-hidden /> No photos</p>
                ) : (
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {photos.map((p, i) => (
                      <li key={p.path}>
                        <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-line" title="Open full size">
                          <img src={p.url} alt={`Work photo ${i + 1}`} className="aspect-square w-full object-cover" loading="lazy" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}
