"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LocateFixed, MapPin, Save, Undo2 } from "lucide-react";
import type { LatLng } from "@fixnear/core";
import { Button, Card, CardHeader, useToast } from "@fixnear/ui";
import { MapContainer, type MapApi } from "@fixnear/ui/map";
import { useLocale } from "@fixnear/ui/i18n";
import { saveLocation } from "@/lib/profile-actions";

const same = (a: LatLng, b: LatLng) => Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lng - b.lng) < 1e-6;

/**
 * Pin-in-the-middle picker: the pin stays at the centre and the technician
 * drags the map under it (easier on a phone than dragging a small marker).
 */
export function LocationPicker({ location }: { location: LatLng }) {
  const { t } = useLocale();
  const toast = useToast();
  const router = useRouter();
  const api = useRef<MapApi | null>(null);
  const [saved, setSaved] = useState(location);
  const [center, setCenter] = useState(location);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const dirty = !same(center, saved);

  function locate() {
    if (!navigator.geolocation) return toast({ tone: "error", title: t("loc.noGps"), description: t("loc.noGpsBody") });
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const here = { lat: p.coords.latitude, lng: p.coords.longitude };
        api.current?.flyTo(here, 16);
        setCenter(here);
      },
      () => { setLocating(false); toast({ tone: "error", title: t("loc.noGps"), description: t("loc.noGpsBody") }); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function save() {
    setSaving(true);
    const r = await saveLocation(center.lat, center.lng);
    setSaving(false);
    if (!r.ok) return toast({ tone: "error", title: t("loc.failed"), description: r.error });
    setSaved(center);
    toast({ tone: "success", title: t("loc.saved"), description: t("loc.savedBody") });
    router.refresh();
  }

  function undo() {
    api.current?.flyTo(saved);
    setCenter(saved);
  }

  return (
    <Card>
      <CardHeader title={t("loc.title")} description={t("loc.body")} />
      <div className="relative h-72 sm:h-80">
        <MapContainer
          center={location}
          zoom={15}
          className="h-full w-full"
          ariaLabel={t("loc.title")}
          onReady={(a) => { api.current = a; }}
          onMoveEnd={setCenter}
        />
        {/* The fixed pin: its tip marks the map's centre. */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full">
          <MapPin className="size-10 fill-brand text-white drop-shadow-md" strokeWidth={1.5} />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={locating}
          leftIcon={<LocateFixed className="size-4" />}
          onClick={locate}
          className="absolute left-3 top-3 shadow-sm"
        >
          {t("loc.useMine")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
        <p className="tabular text-xs text-ink-muted">
          {center.lat.toFixed(5)}, {center.lng.toFixed(5)}
          {dirty && <span className="ml-2 font-medium text-warning">· {t("loc.unsaved")}</span>}
        </p>
        <div className="flex gap-2">
          {dirty && <Button size="sm" variant="ghost" leftIcon={<Undo2 className="size-4" />} onClick={undo}>{t("loc.reset")}</Button>}
          <Button size="sm" loading={saving} disabled={!dirty} leftIcon={<Save className="size-4" />} onClick={save}>{t("loc.save")}</Button>
        </div>
      </div>
    </Card>
  );
}
