"use client";

import { useEffect, useMemo, useRef } from "react";
import { LocateFixed, MapPin, Navigation, Radio } from "lucide-react";
import { formatDistance, haversineKm } from "@fixnear/core";
import { Button, cn } from "@fixnear/ui";
import { MapContainer, UserLocationMarker, type MapApi, type MapMarker } from "@fixnear/ui/map";
import { useLocale } from "@fixnear/ui/i18n";
import { useWorkStatus } from "../work-status-provider";
import type { BoardJob } from "./jobs-provider";

/** Jobs where the technician is heading to, or at, the customer. */
export const LIVE_LOCATION_STATUSES: BoardJob["status"][] = ["accepted", "on_the_way", "arrived", "working"];
const CITY_KMH = 22;

/**
 * On a job under way: the technician's own live position, the customer's pin
 * (when they sent GPS instead of typing an address), the distance, and whether
 * the customer can currently see them (0020/0021).
 */
export function JobLiveLocation({ job }: { job: BoardJob }) {
  const { t } = useLocale();
  const { position, sharing, status, locationDenied, locating, refreshLocation, goBusyForJob } = useWorkStatus();
  const api = useRef<MapApi | null>(null);
  const fitted = useRef(false);
  const customer = job.customerLocation ?? null;
  const name = job.customerName.split(" ")[0] || job.customerName;
  const canShare = status === "online" || status === "busy";

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [];
    if (customer) {
      list.push({
        id: "customer",
        position: customer,
        zIndex: 1,
        content: (
          <span className="flex flex-col items-center">
            <span className="rounded-full bg-brand-deep px-2 py-0.5 text-2xs font-semibold text-white shadow-float">{t("jl.customerPin")}</span>
            <MapPin className="size-6 fill-brand-deep text-white" aria-hidden />
          </span>
        ),
      });
    }
    if (position) list.push({ id: "me", position, zIndex: 2, content: <UserLocationMarker /> });
    return list;
  }, [customer, position, t]);

  // Frame both once; afterwards follow the technician.
  useEffect(() => {
    if (!api.current || !position) return;
    if (!fitted.current && customer) { fitted.current = true; api.current.fitTo([position, customer], 48); return; }
    if (!customer) api.current.flyTo(position);
  }, [position, customer]);

  const km = position && customer ? haversineKm(position, customer) : null;
  const center = position ?? customer;
  const onTheWay = job.status === "accepted" || job.status === "on_the_way";

  return (
    <section aria-label={t("jl.title")} className="border-t border-line px-4 py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-2xs font-medium uppercase tracking-wide text-ink-subtle">
          <Navigation className="size-3.5" aria-hidden /> {t("jl.title")}
        </h3>
        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-2xs font-medium", sharing ? "bg-success-soft text-success" : "bg-warning-soft text-warning")}>
          {sharing ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success" /> : <Radio className="size-3" aria-hidden />}
          {sharing ? t("jl.sharing", { name }) : t("jl.notSharing", { name })}
        </span>
      </div>

      {center ? (
        <div className="relative h-48 overflow-hidden rounded-xl border border-line">
          <MapContainer
            center={center}
            zoom={14}
            markers={markers}
            className="h-full w-full"
            ariaLabel={t("jl.title")}
            onReady={(a) => {
              api.current = a;
              if (position && customer && !fitted.current) { fitted.current = true; a.fitTo([position, customer], 48); }
            }}
          />
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          {km != null && onTheWay ? t("jl.toCustomer", { distance: formatDistance(km), min: Math.max(1, Math.round((km / CITY_KMH) * 60)) }) : null}
          {!customer && onTheWay ? t("jl.noPin") : null}
          {locationDenied ? <span className="text-danger"> {t("jl.denied")}</span> : null}
        </span>
        {!canShare && onTheWay ? (
          <Button size="sm" leftIcon={<Radio className="size-4" />} onClick={goBusyForJob}>{t("jl.share")}</Button>
        ) : !position ? (
          <Button size="sm" variant="outline" loading={locating} leftIcon={<LocateFixed className="size-4" />} onClick={refreshLocation}>{t("jl.locate")}</Button>
        ) : null}
      </div>
      {!canShare && onTheWay && <p className="mt-1 text-xs text-ink-muted">{t("jl.notSharingBody")}</p>}
    </section>
  );
}
