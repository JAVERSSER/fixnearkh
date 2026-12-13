"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, MapPin, X } from "lucide-react";
import { formatCreatedAt, liveFix, type WorkStatus } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/client";
import { Card, CardHeader, Chip, IconButton, StatusBadge } from "@fixnear/ui";
import { MapContainer, TechnicianMarker, type MapApi, type MapMarker } from "@fixnear/ui/map";
import type { TechnicianMapPoint } from "@/lib/modules";
import { CategoryFilter, countCategories } from "./category-filter";

const PHNOM_PENH = { lat: 11.5564, lng: 104.9282 };

type LivePoint = TechnicianMapPoint & { live: { at: string } | null };
type LiveRow = { id: string; lat: number; lng: number; work_status: WorkStatus; live_lat: number | null; live_lng: number | null; live_at: string | null };
const POLL_MS = 30_000;

/** Applies a live fix (0020) to a point: fresh fix → pin at the fix, otherwise the profile pin. */
function withLive(p: TechnicianMapPoint, now: number): LivePoint {
  const fix = liveFix({ work_status: p.workStatus, live_lat: p.liveLat, live_lng: p.liveLng, live_at: p.liveAt }, now);
  return { ...p, lat: fix?.location.lat ?? p.base.lat, lng: fix?.location.lng ?? p.base.lng, live: fix ? { at: fix.at } : null };
}

/** Keeps the points' status and live position current: Realtime, with a 30 s poll as fallback. */
function useLivePoints(initial: TechnicianMapPoint[]): LivePoint[] {
  const [rows, setRows] = useState<Record<string, LiveRow>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const supabase = createClient();
    let stopped = false;
    let liveColumns = true;
    const merge = (list: LiveRow[]) => {
      setRows((cur) => { const next = { ...cur }; for (const r of list) next[r.id] = r; return next; });
      setNow(Date.now());
    };
    const poll = async () => {
      if (stopped || !liveColumns || document.visibilityState !== "visible") return;
      const { data, error } = await supabase.from("technicians").select("id, lat, lng, work_status, live_lat, live_lng, live_at");
      if (error) { if (error.code === "42703") liveColumns = false; return; } // 0020 not run yet
      if (!stopped) merge(data as LiveRow[]);
    };
    const channel = supabase
      .channel("admin:technicians:live")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "technicians" }, (payload) => {
        const r = payload.new as LiveRow;
        if (r?.id) merge([r]);
      })
      .subscribe();
    const pollId = setInterval(poll, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), POLL_MS);
    return () => { stopped = true; clearInterval(pollId); clearInterval(tick); void supabase.removeChannel(channel); };
  }, []);
  return useMemo(() => initial.map((p) => {
    const r = rows[p.id];
    const merged = r ? { ...p, workStatus: r.work_status, base: { lat: r.lat, lng: r.lng }, liveLat: r.live_lat, liveLng: r.live_lng, liveAt: r.live_at } : p;
    return withLive(merged, now);
  }), [initial, rows, now]);
}

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

const FILTERS: { label: string; test: (p: LivePoint) => boolean }[] = [
  { label: "All", test: () => true },
  { label: "Live now", test: (p) => !!p.live },
  { label: "Open for work", test: (p) => p.workStatus === "online" || p.workStatus === "busy" },
  { label: "Moved in last 7 days", test: (p) => p.movedRecently },
  { label: "Not approved", test: (p) => p.verification.label !== "Approved" },
];

const WORK = { online: ["Online", "success"], busy: ["Busy", "warning"], away: ["Away", "neutral"], offline: ["Offline", "neutral"] } as const;
const km = (d: number) => (d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`);

/** Every technician's pin, as customers see it. Click a pin for details and where it was before its last move. */
export function TechnicianMap({ points: initialPoints, categoryFilter = false, full = false }: {
  points: TechnicianMapPoint[];
  /** Adds a Category chip row with technician counts. */
  categoryFilter?: boolean;
  /** Fill the screen below the page header (Technician map page). */
  full?: boolean;
}) {
  const points = useLivePoints(initialPoints);
  const api = useRef<MapApi | null>(null);
  const [filter, setFilter] = useState(0);
  const [category, setCategory] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const byStatus = useMemo(() => points.filter(FILTERS[filter]!.test), [points, filter]);
  // Counts follow the status chip, so "Open for work" + "Plumbing" = plumbers open for work.
  const categoryCounts = useMemo(() => (categoryFilter ? countCategories(byStatus, (p) => p.categories) : []), [categoryFilter, byStatus]);
  const inCategory = (p: TechnicianMapPoint, c: string | null) => !c || p.categories.includes(c);
  const shown = useMemo(() => (category ? byStatus.filter((p) => p.categories.includes(category)) : byStatus), [byStatus, category]);
  const selected = points.find((p) => p.id === selectedId) ?? null;

  const markers: MapMarker[] = useMemo(() => {
    const list: MapMarker[] = shown.map((p) => ({
      id: p.id,
      position: { lat: p.lat, lng: p.lng },
      zIndex: p.id === selectedId ? 20 : 1,
      content: (
        <TechnicianMarker
          name={p.name}
          rating={p.rating}
          status={p.workStatus}
          selected={p.id === selectedId}
          highlighted={p.movedRecently}
          live={!!p.live}
          onClick={() => setSelectedId(p.id === selectedId ? null : p.id)}
        />
      ),
    }));
    // While live: the selected technician's profile pin, faded, for comparison.
    if (selected?.live) {
      list.push({
        id: `${selected.id}:base`,
        position: selected.base,
        zIndex: 0,
        content: (
          <span className="flex flex-col items-center opacity-60" title="Profile pin (where they say they work)">
            <span className="rounded-full border border-dashed border-ink-subtle bg-surface px-2 py-0.5 text-2xs font-medium text-ink-muted">Profile pin</span>
            <MapPin className="size-5 text-ink-subtle" aria-hidden />
          </span>
        ),
      });
    }
    // The selected technician's previous position, as a faded pin.
    if (selected?.previous && !selected.live) {
      list.push({
        id: `${selected.id}:previous`,
        position: selected.previous,
        zIndex: 0,
        content: (
          <span className="flex flex-col items-center opacity-60" title={`Before last move (${km(selected.previous.km)} away)`}>
            <span className="rounded-full border border-dashed border-ink-subtle bg-surface px-2 py-0.5 text-2xs font-medium text-ink-muted">Before</span>
            <MapPin className="size-5 text-ink-subtle" aria-hidden />
          </span>
        ),
      });
    }
    return list;
  }, [shown, selectedId, selected]);

  const fitAll = (list: TechnicianMapPoint[]) => {
    if (list.length) api.current?.fitTo(list.map((p) => ({ lat: p.lat, lng: p.lng })), 64);
  };

  return (
    <Card className={full ? "mb-5 flex h-[calc(100dvh-220px)] min-h-[460px] min-w-0 flex-col overflow-hidden sm:h-[calc(100dvh-190px)] lg:h-[calc(100dvh-200px)]" : "mb-5 min-w-0 overflow-hidden"}>
      {full ? (
        <p className="border-b border-line px-4 py-2.5 text-xs text-ink-muted sm:px-5">
          {shown.length} of {points.length} technicians · {points.filter((p) => p.live).length} sharing live GPS (green dot) · highlighted pins moved in the last 7 days
        </p>
      ) : (
        <CardHeader
          title="Technician map"
          description={`${shown.length} of ${points.length} technicians, at the location customers see. ${points.filter((p) => p.live).length} sharing live GPS (green dot, updates by itself). Highlighted pins moved their profile pin in the last 7 days.`}
        />
      )}
      <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:px-5">
        <div className="scrollbar-none -mx-4 flex min-w-0 gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 sm:mx-0 sm:flex-1 sm:px-0">
          {FILTERS.map((f, i) => (
            <Chip
              key={f.label}
              active={filter === i}
              count={points.filter(f.test).length}
              onClick={() => { setFilter(i); setSelectedId(null); fitAll(points.filter((p) => f.test(p) && inCategory(p, category))); }}
            >
              {f.label}
            </Chip>
          ))}
        </div>
        {categoryFilter && (
          <CategoryFilter
            counts={categoryCounts}
            total={byStatus.length}
            value={category}
            onChange={(c) => { setCategory(c); setSelectedId(null); fitAll(byStatus.filter((p) => inCategory(p, c))); }}
          />
        )}
      </div>
      <div className={full ? "relative min-h-0 flex-1" : "relative h-[420px] sm:h-[480px]"}>
        <MapContainer
          center={points[0] ? { lat: points[0].lat, lng: points[0].lng } : PHNOM_PENH}
          zoom={12}
          markers={markers}
          className="h-full w-full"
          ariaLabel="Technician locations"
          onReady={(a) => { api.current = a; fitAll(shown); }}
          onBackgroundClick={() => setSelectedId(null)}
        />
        {selected && (
          <div className="absolute inset-x-3 bottom-3 rounded-xl border border-line bg-surface p-4 shadow-float sm:inset-x-auto sm:right-3 sm:w-80">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold">{selected.name}</p>
                <p className="truncate text-xs text-ink-muted">{selected.district} · {selected.categories.join(", ")}</p>
              </div>
              <IconButton label="Close" icon={<X />} onClick={() => setSelectedId(null)} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StatusBadge tone={selected.verification.tone}>{selected.verification.label}</StatusBadge>
              <StatusBadge tone={WORK[selected.workStatus][1]}>{WORK[selected.workStatus][0]}</StatusBadge>
            </div>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
              {selected.live ? (
                <>
                  <dt className="text-ink-subtle">Live GPS</dt>
                  <dd className="tabular font-medium text-success">{selected.lat.toFixed(4)}, {selected.lng.toFixed(4)} · {ago(selected.live.at)}</dd>
                  <dt className="text-ink-subtle">Profile pin</dt>
                  <dd className="tabular">{selected.base.lat.toFixed(5)}, {selected.base.lng.toFixed(5)}</dd>
                </>
              ) : (
                <>
                  <dt className="text-ink-subtle">Location</dt>
                  <dd className="tabular">{selected.lat.toFixed(5)}, {selected.lng.toFixed(5)} <span className="text-ink-subtle">· profile pin, not live</span></dd>
                </>
              )}
              <dt className="text-ink-subtle">Pin updated</dt>
              <dd>{selected.locationUpdated ? formatCreatedAt(selected.locationUpdated) : "Never moved by the technician"}</dd>
              {selected.previous && !selected.live && (
                <>
                  <dt className="text-ink-subtle">Last move</dt>
                  <dd className={selected.previous.km >= 20 ? "font-medium text-warning" : undefined}>{km(selected.previous.km)} (faded pin)</dd>
                </>
              )}
            </dl>
            <a
              href={`https://www.google.com/maps?q=${selected.lat},${selected.lng}`}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
            >
              Open in Google Maps <ExternalLink className="size-3" aria-hidden />
            </a>
          </div>
        )}
      </div>
    </Card>
  );
}
