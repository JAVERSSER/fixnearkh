"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LocateFixed, Navigation } from "lucide-react";
import { formatDistance, haversineKm, type Job, type LatLng } from "@fixnear/core";
import { Button, cn } from "@fixnear/ui";
import { MapContainer, TechnicianMarker, UserLocationMarker, type MapApi, type MapMarker } from "@fixnear/ui/map";
import { useLocale } from "@fixnear/ui/i18n";
import { useLiveTechnician } from "@/lib/use-live-technicians";

/** Jobs where the technician is coming or at the customer's place. */
export const TRACKED_STATUSES: Job["status"][] = ["accepted", "on_the_way", "arrived", "working"];

/** Average city speed on a motorbike, for a rough ETA. */
const CITY_KMH = 22;

/**
 * Booking page: the assigned technician's live position (0020) next to the
 * customer, with distance and a rough ETA. Falls back to the technician's
 * profile pin when they aren't sharing.
 */
export function LiveTracking({ job, origin }: { job: Job; origin: LatLng }) {
  const { t } = useLocale();
  const live = useLiveTechnician(job.technicianId);
  const api = useRef<MapApi | null>(null);
  const [me, setMe] = useState<LatLng>(origin);
  const [precise, setPrecise] = useState(false);
  const [locating, setLocating] = useState(false);
  const fitted = useRef(false);
  const name = job.technicianName.split(" ")[0] || job.technicianName;
  const onSite = job.status === "arrived" || job.status === "working";

  // Use the customer's real position if they've already allowed it, without prompting.
  useEffect(() => {
    if (!("permissions" in navigator) || !("geolocation" in navigator)) return;
    navigator.permissions.query({ name: "geolocation" }).then((p) => {
      if (p.state === "granted") locate();
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function locate() {
    if (!("geolocation" in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setMe({ lat: p.coords.latitude, lng: p.coords.longitude }); setPrecise(true); fitted.current = false; },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  // Frame both pins once we know where the technician is (and again after "Use my location").
  useEffect(() => {
    if (!live.location || !api.current || fitted.current) return;
    fitted.current = true;
    api.current.fitTo([me, live.location], { top: 56, bottom: 40, left: 40, right: 40 });
  }, [live.location, me]);

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = [{ id: "me", position: me, zIndex: 1, content: <UserLocationMarker /> }];
    if (live.location) {
      list.push({
        id: "tech",
        position: live.location,
        zIndex: 2,
        content: <TechnicianMarker name={job.technicianName} status={live.workStatus ?? "busy"} live={!!live.liveAt} selected />,
      });
    }
    return list;
  }, [me, live.location, live.liveAt, live.workStatus, job.technicianName]);

  if (!live.supported) return null;

  const km = live.location ? haversineKm(me, live.location) : null;
  const eta = km != null ? Math.max(1, Math.round((km / CITY_KMH) * 60)) : null;
  const agoS = live.liveAt ? Math.max(0, Math.round((Date.now() - new Date(live.liveAt).getTime()) / 1000)) : null;
  const ago = agoS == null ? "" : agoS < 10 ? t("track.justNow") : agoS < 60 ? t("track.secAgo", { n: agoS }) : t("track.minAgo", { n: Math.round(agoS / 60) });

  return (
    <section aria-label={t("track.title")} className="overflow-hidden rounded-xl border border-line">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-bg px-3 py-2.5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Navigation className="size-4 text-brand" aria-hidden />
            {onSite
              ? (job.status === "arrived" ? t("track.arrived", { name }) : t("track.working", { name }))
              : km != null ? t("track.away", { name, distance: formatDistance(km) }) : t("track.title")}
          </p>
          {!onSite && eta != null && live.liveAt && <p className="text-xs text-ink-muted">{t("track.eta", { min: eta })}</p>}
        </div>
        {live.liveAt ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-0.5 text-2xs font-medium text-success">
            <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-success" />{t("track.live", { ago })}
          </span>
        ) : null}
      </div>

      <div className="relative h-56 sm:h-64">
        <MapContainer
          center={live.location ?? me}
          zoom={14}
          markers={markers}
          className="h-full w-full"
          ariaLabel={t("track.title")}
          onReady={(a) => {
            api.current = a;
            if (live.location && !fitted.current) { fitted.current = true; a.fitTo([me, live.location], { top: 56, bottom: 40, left: 40, right: 40 }); }
          }}
        />
        {!precise && (
          <Button size="sm" variant="outline" loading={locating} leftIcon={<LocateFixed className="size-4" />} onClick={locate} className="absolute left-2 top-2 shadow-sm">
            {t("track.useMine")}
          </Button>
        )}
      </div>

      {(!live.liveAt || !precise) && (
        <p className={cn("px-3 py-2 text-xs text-ink-muted", "border-t border-line")}>
          {!live.liveAt && live.location ? t("track.notLive", { name }) : null}
          {!live.liveAt && live.location && !precise ? " " : null}
          {!precise ? t("track.approx") : null}
        </p>
      )}
    </section>
  );
}
