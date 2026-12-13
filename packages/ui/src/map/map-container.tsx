"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MLMap, Marker as MLMarker } from "maplibre-gl";
import type { LatLng } from "@fixnear/core";
import { cn } from "../lib/cn";
import { ErrorState, Skeleton } from "../components/states";

export type MapMarker = { id: string; position: LatLng; content: ReactNode; zIndex?: number };
export type MapApi = {
  flyTo: (center: LatLng, zoom?: number) => void;
  zoomBy: (delta: number) => void;
  fitTo: (points: LatLng[], padding?: number | { top: number; bottom: number; left: number; right: number }) => void;
  getCenter: () => LatLng;
};

type Props = {
  center: LatLng;
  zoom?: number;
  markers?: MapMarker[];
  /** Draws the search-radius circle around `radiusCenter` (defaults to `center`). */
  radiusKm?: number;
  radiusCenter?: LatLng;
  styleUrl?: string;
  onReady?: (api: MapApi) => void;
  /** Fires on clicks that did not hit a marker. */
  onBackgroundClick?: () => void;
  /** Fires after the user pans or zooms, with the new centre (e.g. for a pin-in-the-middle picker). */
  onMoveEnd?: (center: LatLng) => void;
  className?: string;
  ariaLabel?: string;
};

const WORKER_URL = "/maplibre/maplibre-gl-worker.mjs";
const DEFAULT_STYLE = process.env.NEXT_PUBLIC_MAP_STYLE_URL || "https://tiles.openfreemap.org/styles/positron";

function circlePolygon(center: LatLng, km: number, steps = 72) {
  const coords: [number, number][] = [];
  const dLat = km / 110.574;
  const dLng = km / (111.32 * Math.cos((center.lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    coords.push([center.lng + dLng * Math.cos(a), center.lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [coords] } };
}

/**
 * MapLibre GL wrapper. MapLibre is the open-source fork of Mapbox GL JS, so a
 * Mapbox-hosted style can be swapped in via NEXT_PUBLIC_MAP_STYLE_URL.
 * Markers are real React trees rendered through portals into map-anchored nodes.
 */
export function MapContainer({ center, zoom = 13.5, markers = [], radiusKm, radiusCenter, styleUrl = DEFAULT_STYLE, onReady, onBackgroundClick, onMoveEnd, className, ariaLabel = "Map" }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const libRef = useRef<typeof import("maplibre-gl") | null>(null);
  const nodes = useRef(new Map<string, HTMLDivElement>());
  const mlMarkers = useRef(new Map<string, MLMarker>());
  const bgClick = useRef(onBackgroundClick);
  bgClick.current = onBackgroundClick;
  const moveEnd = useRef(onMoveEnd);
  moveEnd.current = onMoveEnd;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const nodeFor = useCallback((id: string) => {
    let el = nodes.current.get(id);
    if (!el && typeof document !== "undefined") {
      el = document.createElement("div");
      nodes.current.set(id, el);
    }
    return el;
  }, []);

  // Create the map once (per retry).
  useEffect(() => {
    let cancelled = false;
    let map: MLMap | undefined;
    setError(false);
    (async () => {
      const lib = await import("maplibre-gl");
      if (cancelled || !container.current) return;
      // Served from each app's public/ — see packages/ui/scripts/copy-map-worker.mjs
      lib.setWorkerUrl(WORKER_URL);
      libRef.current = lib;
      map = new lib.Map({
        container: container.current,
        style: styleUrl,
        center: [center.lng, center.lat],
        zoom,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
      });
      map.touchZoomRotate.disableRotation();
      mapRef.current = map;
      map.on("load", () => {
        if (cancelled) return;
        setReady(true);
        onReady?.({
          flyTo: (c, z) => map!.flyTo({ center: [c.lng, c.lat], zoom: z ?? map!.getZoom(), essential: false, duration: 700 }),
          zoomBy: (d) => map!.easeTo({ zoom: map!.getZoom() + d, duration: 250 }),
          fitTo: (pts, padding = 64) => {
            if (!pts.length) return;
            const b = new lib.LngLatBounds();
            pts.forEach((p) => b.extend([p.lng, p.lat]));
            map!.fitBounds(b, { padding, maxZoom: 15, duration: 700 });
          },
          getCenter: () => { const c = map!.getCenter(); return { lat: c.lat, lng: c.lng }; },
        });
      });
      map.on("moveend", () => { const c = map!.getCenter(); moveEnd.current?.({ lat: c.lat, lng: c.lng }); });
      map.on("error", () => { if (!map!.isStyleLoaded()) setError(true); });
      map.on("click", (e) => {
        if ((e.originalEvent.target as HTMLElement).closest(".maplibregl-marker")) return;
        bgClick.current?.();
      });
    })();
    return () => {
      cancelled = true;
      mlMarkers.current.forEach((m) => m.remove());
      mlMarkers.current.clear();
      map?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleUrl, attempt]);

  // Sync marker positions with the map.
  useEffect(() => {
    const map = mapRef.current, lib = libRef.current;
    if (!ready || !map || !lib) return;
    const ids = new Set(markers.map((m) => m.id));
    for (const [id, mk] of mlMarkers.current) if (!ids.has(id)) { mk.remove(); mlMarkers.current.delete(id); nodes.current.delete(id); }
    for (const m of markers) {
      const el = nodeFor(m.id)!;
      el.style.zIndex = String(m.zIndex ?? 1);
      const existing = mlMarkers.current.get(m.id);
      if (existing) existing.setLngLat([m.position.lng, m.position.lat]);
      else mlMarkers.current.set(m.id, new lib.Marker({ element: el, anchor: "bottom" }).setLngLat([m.position.lng, m.position.lat]).addTo(map));
    }
  }, [markers, ready, nodeFor]);

  // Search-radius overlay.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const data = radiusKm ? circlePolygon(radiusCenter ?? center, radiusKm) : { type: "FeatureCollection" as const, features: [] };
    const src = map.getSource("fn-radius") as import("maplibre-gl").GeoJSONSource | undefined;
    if (src) { src.setData(data); return; }
    map.addSource("fn-radius", { type: "geojson", data });
    map.addLayer({ id: "fn-radius-fill", type: "fill", source: "fn-radius", paint: { "fill-color": "#176B46", "fill-opacity": 0.05 } });
    map.addLayer({ id: "fn-radius-line", type: "line", source: "fn-radius", paint: { "line-color": "#176B46", "line-opacity": 0.45, "line-width": 1.5, "line-dasharray": [2, 2] } });
  }, [ready, radiusKm, radiusCenter, center]);

  return (
    <div className={cn("relative overflow-hidden bg-[#eef2ef]", className)}>
      <div ref={container} className="h-full w-full" role="region" aria-label={ariaLabel} />
      {!ready && !error && <Skeleton className="absolute inset-0 rounded-none" />}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-bg">
          <ErrorState title="Map couldn't load" description="Check your connection. The technician list still works." onRetry={() => setAttempt((a) => a + 1)} />
        </div>
      )}
      {ready && markers.map((m) => createPortal(m.content, nodeFor(m.id)!, m.id))}
    </div>
  );
}
