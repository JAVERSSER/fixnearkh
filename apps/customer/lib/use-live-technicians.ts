"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@fixnear/supabase/client";
import { liveFix, type LatLng, type Technician, type TechnicianRow, type WorkStatus } from "@fixnear/core";

type LiveRow = Pick<TechnicianRow, "id" | "lat" | "lng" | "work_status" | "live_lat" | "live_lng" | "live_at">;
const LIVE_COLUMNS = "id, lat, lng, work_status, live_lat, live_lng, live_at";
const POLL_MS = 30_000;

/**
 * The search results' technicians with their latest position and status:
 * Realtime pushes each live GPS fix (0020); a 30 s poll is the fallback when
 * Realtime isn't on. A fix older than 10 minutes falls back to the base pin.
 */
export function useLiveTechnicians(initial: Technician[]): Technician[] {
  const [rows, setRows] = useState<Record<string, LiveRow>>({});
  const [now, setNow] = useState(() => Date.now());
  const ids = useMemo(() => initial.map((t) => t.id), [initial]);

  useEffect(() => {
    if (ids.length === 0) return;
    const known = new Set(ids);
    const supabase = createClient();
    let stopped = false;
    let liveColumns = true;

    const merge = (list: LiveRow[]) => {
      setRows((cur) => {
        const next = { ...cur };
        for (const r of list) if (known.has(r.id)) next[r.id] = r;
        return next;
      });
      setNow(Date.now());
    };

    const poll = async () => {
      if (stopped || !liveColumns || document.visibilityState !== "visible") return;
      const { data, error } = await supabase.from("technicians").select(LIVE_COLUMNS).in("id", ids);
      if (error) { if (error.code === "42703") liveColumns = false; return; } // 42703: 0020 not run yet
      if (!stopped) merge(data as LiveRow[]);
    };

    const channel = supabase
      .channel("technicians:live")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "technicians" }, (payload) => {
        const r = payload.new as LiveRow;
        if (r?.id) merge([r]);
      })
      .subscribe();

    void poll();
    const pollId = setInterval(poll, POLL_MS);
    // Re-check freshness even when nothing arrives, so a silent phone drops back to its base pin.
    const tick = setInterval(() => setNow(Date.now()), POLL_MS);
    const onVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      clearInterval(pollId);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [ids]);

  return useMemo(
    () =>
      initial.map((t) => {
        const r = rows[t.id];
        if (!r) return t;
        const fix = liveFix(r, now);
        const base = { lat: r.lat, lng: r.lng };
        return { ...t, workStatus: r.work_status as WorkStatus, baseLocation: base, location: fix?.location ?? base, liveAt: fix?.at };
      }),
    [initial, rows, now],
  );
}

export type LiveTechnicianState = {
  /** Where to show them: the live fix while fresh, otherwise their profile pin. */
  location: LatLng | null;
  /** Time of the live fix, or null when they aren't sharing (or it's older than 10 min). */
  liveAt: string | null;
  workStatus: WorkStatus | null;
  /** False before 0020 is run: there's no live data to show. */
  supported: boolean;
};

/** One technician's live position (booking page). Realtime filtered to that row, plus a 15 s poll. */
export function useLiveTechnician(technicianId: string | null): LiveTechnicianState {
  const [row, setRow] = useState<LiveRow | null>(null);
  const [supported, setSupported] = useState(true);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!technicianId) return;
    const supabase = createClient();
    let stopped = false;
    const poll = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const { data, error } = await supabase.from("technicians").select(LIVE_COLUMNS).eq("id", technicianId).maybeSingle();
      if (error) { if (error.code === "42703") setSupported(false); return; }
      if (!stopped && data) { setRow(data as LiveRow); setNow(Date.now()); }
    };
    const channel = supabase
      .channel(`technician:${technicianId}:live:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "technicians", filter: `id=eq.${technicianId}` }, (payload) => {
        if (!stopped) { setRow(payload.new as LiveRow); setNow(Date.now()); }
      })
      .subscribe();
    void poll();
    const pollId = setInterval(poll, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => { stopped = true; clearInterval(pollId); clearInterval(tick); void supabase.removeChannel(channel); };
  }, [technicianId]);

  if (!row) return { location: null, liveAt: null, workStatus: null, supported };
  const fix = liveFix(row, now);
  return { location: fix?.location ?? { lat: row.lat, lng: row.lng }, liveAt: fix?.at ?? null, workStatus: row.work_status, supported };
}
