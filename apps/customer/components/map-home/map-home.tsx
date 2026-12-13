"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { LocateFixed, Minus, Plus } from "lucide-react";
import { haversineKm, type Job, type LatLng, type Technician } from "@fixnear/core";
import { IconButton, Modal, Button, useToast } from "@fixnear/ui";
import { MapContainer, TechnicianBottomSheet, TechnicianMarker, UserLocationMarker, type MapApi, type MapMarker, type SheetSnap } from "@fixnear/ui/map";
import { useLocale } from "@fixnear/ui/i18n";
import { useLiveTechnicians } from "@/lib/use-live-technicians";
import { DEFAULT_FILTERS, RADIUS_OPTIONS, activeFilterCount, discover, type DiscoveryFilters } from "@/lib/discovery";
import { SearchField } from "./search-field";
import { CategoryGrid, CategoryRail } from "./category-picker";
import { FilterControls } from "./filter-controls";
import { ResultsHeader, ResultsList } from "./results-list";
import { SelectedTechnician } from "./selected-technician";

/** Pilot area: customers further than this from the default origin see Phnom Penh. */
const PILOT_RADIUS_KM = 60;

export function MapHome({ technicians: initialTechnicians, defaultOrigin, openRequests }: { technicians: Technician[]; defaultOrigin: LatLng; openRequests: Job[] }) {
  const { t } = useLocale();
  const toast = useToast();
  // Live GPS positions and status (0020) on top of the server-rendered list.
  const technicians = useLiveTechnicians(initialTechnicians);
  const [filters, setFilters] = useState<DiscoveryFilters>(DEFAULT_FILTERS);
  const [origin, setOrigin] = useState<LatLng>(defaultOrigin);
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [snap, setSnap] = useState<SheetSnap>("peek");
  const map = useRef<MapApi | null>(null);

  const patch = useCallback((p: Partial<DiscoveryFilters>) => setFilters((f) => ({ ...f, ...p })), []);
  const results = useMemo(() => discover(technicians, origin, filters), [technicians, origin, filters]);
  const selected = results.find((r) => r.technician.id === selectedId) ?? null;

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setSnap("peek");
    const tech = technicians.find((x) => x.id === id);
    if (tech) map.current?.flyTo(tech.location);
  }, [technicians]);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      toast({ tone: "error", title: t("map.noGps") });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (haversineKm(here, defaultOrigin) > PILOT_RADIUS_KM) {
          toast({ tone: "info", title: t("map.outside"), description: t("map.outsideBody") });
          map.current?.flyTo(defaultOrigin, 13.5);
          return;
        }
        setOrigin(here);
        setLocated(true);
        map.current?.flyTo(here, 14);
        // Nobody within the current radius of the real location: widen it so the map is never empty.
        const nearestKm = Math.min(...technicians.map((tech) => haversineKm(here, tech.location)));
        if (nearestKm > filters.radiusKm) {
          const wider = RADIUS_OPTIONS.find((r) => r >= nearestKm) ?? 20;
          patch({ radiusKm: wider });
          map.current?.flyTo(here, wider > 10 ? 11.5 : 12.5);
        }
      },
      () => {
        setLocating(false);
        toast({ tone: "info", title: t("map.denied"), description: t("map.deniedBody") });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  };

  const markers: MapMarker[] = useMemo(
    () => [
      { id: "__me", position: origin, content: <UserLocationMarker />, zIndex: 0 },
      ...results.map(({ technician: tech }) => ({
        id: tech.id,
        position: tech.location,
        zIndex: tech.id === selectedId ? 30 : tech.id === hoverId ? 20 : tech.workStatus === "online" ? 2 : 1,
        content: <TechnicianMarker name={tech.name} rating={tech.rating} status={tech.workStatus} selected={tech.id === selectedId} highlighted={tech.id === hoverId} live={!!tech.liveAt} onClick={() => select(tech.id)} />,
      })),
    ],
    [results, origin, selectedId, hoverId, select],
  );

  const filterCount = activeFilterCount(filters);
  const anyFilterChanged = (Object.keys(DEFAULT_FILTERS) as (keyof DiscoveryFilters)[]).some((k) => filters[k] !== DEFAULT_FILTERS[k]);
  const header = <ResultsHeader count={results.length} radiusKm={filters.radiusKm} sort={filters.sort} onSort={(sort) => patch({ sort })} />;
  const list = <ResultsList results={results} selectedId={selectedId} onSelect={select} onHover={setHoverId} onReset={anyFilterChanged ? () => setFilters(DEFAULT_FILTERS) : undefined} />;

  return (
    <div className="absolute inset-0 md:grid md:grid-cols-[340px_minmax(0,1fr)] lg:grid-cols-[392px_minmax(0,1fr)]">
      {/* ── Desktop / tablet sidebar ───────────────────────────── */}
      <aside className="hidden min-h-0 flex-col border-r border-line bg-surface md:flex">
        <div className="flex flex-col gap-4 border-b border-line p-4">
          <SearchField value={filters.query} onChange={(query) => patch({ query })} />
          <section aria-label={t("filter.categories")}>
            <h2 className="mb-2 text-xs font-medium text-ink-muted">{t("filter.categories")}</h2>
            <CategoryGrid value={filters.category} onChange={(category) => patch({ category })} />
          </section>
          <details className="group rounded-xl border border-line px-3 open:pb-3">
            <summary className="flex h-10 cursor-pointer list-none items-center justify-between text-[13px] font-medium text-ink">
              Filters {filterCount > 0 && <span className="ml-1.5 rounded-full bg-brand px-1.5 text-2xs text-white">{filterCount}</span>}
              <span className="ml-auto text-xs text-ink-subtle group-open:hidden">{t("map.showList")}</span>
              <span className="ml-auto hidden text-xs text-ink-subtle group-open:inline">{t("map.hideList")}</span>
            </summary>
            <FilterControls filters={filters} onChange={patch} />
          </details>
        </div>
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center gap-2 px-4 pb-2 pt-3">
            <div className="flex-1">{header}</div>
          </div>
          <div className="min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-4">{list}</div>
        </div>
      </aside>

      {/* ── Map ─────────────────────────────────────────────────── */}
      <div className="absolute inset-0 md:relative md:inset-auto">
        <MapContainer
          className="h-full w-full"
          center={defaultOrigin}
          zoom={13.5}
          markers={markers}
          radiusKm={filters.radiusKm}
          radiusCenter={origin}
          onReady={(api) => (map.current = api)}
          onBackgroundClick={() => setSelectedId(null)}
          ariaLabel={t("map.aria")}
        />

        {/* Mobile: floating search + categories */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden">
          <div className="pointer-events-auto px-4">
            <SearchField floating value={filters.query} onChange={(query) => patch({ query })} onOpenFilters={() => setFiltersOpen(true)} filterCount={filterCount} />
          </div>
          <CategoryRail className="pointer-events-auto" value={filters.category} onChange={(category) => patch({ category })} />
        </div>

        {/* Map controls */}
        <div className="absolute right-4 z-20 flex flex-col gap-2 bottom-[calc(64px+148px+env(safe-area-inset-bottom))] md:bottom-auto md:top-4">
          <IconButton variant="floating" label={t("map.locate")} icon={<LocateFixed className={locating ? "animate-pulse text-brand" : located ? "text-brand" : ""} />} onClick={locate} disabled={locating} aria-busy={locating || undefined} />
          <div className="hidden flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-float md:flex">
            <IconButton label="Zoom in" icon={<Plus />} className="rounded-none" onClick={() => map.current?.zoomBy(1)} />
            <span className="h-px bg-line" />
            <IconButton label="Zoom out" icon={<Minus />} className="rounded-none" onClick={() => map.current?.zoomBy(-1)} />
          </div>
        </div>


        {/* Selected technician */}
        <AnimatePresence>
          {selected && (
            <SelectedTechnician
              key={selected.technician.id}
              technician={selected.technician}
              distanceKm={selected.distanceKm}
              activeJob={openRequests.find((j) => j.technicianId === selected.technician.id) ?? null}
              onClose={() => setSelectedId(null)}
              className="absolute inset-x-3 z-40 bottom-[calc(64px+12px+env(safe-area-inset-bottom))] md:inset-x-auto md:bottom-auto md:right-16 md:top-4 md:w-[352px]"
            />
          )}
        </AnimatePresence>
      </div>

      {/* Mobile: draggable list */}
      {!selected && (
        <TechnicianBottomSheet header={header} snap={snap} onSnapChange={setSnap}>
          {list}
        </TechnicianBottomSheet>
      )}

      <Modal
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t("map.filters")}
        footer={
          <>
            <Button variant="ghost" disabled={filterCount === 0} onClick={() => setFilters((f) => ({ ...DEFAULT_FILTERS, query: f.query, category: f.category }))}>{t("map.reset")}</Button>
            <Button disabled={results.length === 0} onClick={() => setFiltersOpen(false)}>{results.length === 0 ? t("map.noMatch") : t("map.show", { n: results.length })}</Button>
          </>
        }
      >
        <FilterControls filters={filters} onChange={patch} />
      </Modal>
    </div>
  );
}
