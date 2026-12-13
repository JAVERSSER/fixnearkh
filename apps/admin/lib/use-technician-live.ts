"use client";

import { useEffect, useMemo, useState } from "react";
import { liveFix, type WorkStatus } from "@fixnear/core";
import { createClient } from "@fixnear/supabase/client";

/** The columns admins need to show a technician's live state (0020). */
export type TechnicianLiveRow = { id: string; work_status: WorkStatus; live_lat?: number | null; live_lng?: number | null; live_at?: string | null };
export type TechnicianLive = { workStatus: WorkStatus; liveAt: string | null };

const POLL_MS = 30_000;

/**
 * Every technician's work status and whether they're sharing live GPS right now,
 * kept current by Realtime with a 30 s poll as fallback. A fix older than
 * 10 minutes (or while Away/Offline) counts as not live.
 */
export function useTechnicianLive(initial: TechnicianLiveRow[], enabled = true): Record<string, TechnicianLive> {
  const [rows, setRows] = useState<Record<string, TechnicianLiveRow>>(() => Object.fromEntries(initial.map((r) => [r.id, r])));
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let stopped = false;
    let columns = "id, work_status, live_lat, live_lng, live_at";
    const merge = (list: TechnicianLiveRow[]) => {
      setRows((cur) => { const next = { ...cur }; for (const r of list) next[r.id] = { ...next[r.id], ...r }; return next; });
      setNow(Date.now());
    };
    const poll = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const { data, error } = await supabase.from("technicians").select(columns);
      if (error?.code === "42703" && columns !== "id, work_status") { columns = "id, work_status"; return poll(); } // 0020 not run yet
      if (!error && !stopped) merge(data as unknown as TechnicianLiveRow[]);
    };
    const channel = supabase
      .channel(`admin:technician-live:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "technicians" }, (payload) => {
        const r = payload.new as TechnicianLiveRow;
        if (r?.id && !stopped) merge([r]);
      })
      .subscribe();
    const pollId = setInterval(poll, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    return () => { stopped = true; clearInterval(pollId); clearInterval(tick); void supabase.removeChannel(channel); };
  }, [enabled]);

  return useMemo(() => {
    const out: Record<string, TechnicianLive> = {};
    for (const r of Object.values(rows)) out[r.id] = { workStatus: r.work_status, liveAt: liveFix(r, now)?.at ?? null };
    return out;
  }, [rows, now]);
}

/** "12s ago" / "3 min ago". */
export function agoShort(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

type OneRow = { id: string; lat: number; lng: number; work_status: WorkStatus; live_lat?: number | null; live_lng?: number | null; live_at?: string | null };
export type OneTechnicianLive = {
  workStatus: WorkStatus;
  /** Live fix while fresh, otherwise the profile pin. */
  location: { lat: number; lng: number };
  base: { lat: number; lng: number };
  liveAt: string | null;
};

/** One technician's status and position (job details). Realtime on that row plus a 15 s poll. Null until loaded. */
export function useOneTechnicianLive(technicianId: string | null): OneTechnicianLive | null {
  const [row, setRow] = useState<OneRow | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setRow(null);
    if (!technicianId) return;
    const supabase = createClient();
    let stopped = false;
    let columns = "id, lat, lng, work_status, live_lat, live_lng, live_at";
    const poll = async (): Promise<void> => {
      if (stopped) return;
      const { data, error } = await supabase.from("technicians").select(columns).eq("id", technicianId).maybeSingle();
      if (error?.code === "42703" && columns.includes("live_")) { columns = "id, lat, lng, work_status"; return poll(); } // 0020 not run yet
      if (!error && data && !stopped) { setRow(data as unknown as OneRow); setNow(Date.now()); }
    };
    const channel = supabase
      .channel(`admin:technician:${technicianId}:${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "technicians", filter: `id=eq.${technicianId}` }, (payload) => {
        if (!stopped) { setRow((cur) => ({ ...(cur ?? {}), ...(payload.new as OneRow) })); setNow(Date.now()); }
      })
      .subscribe();
    void poll();
    const pollId = setInterval(poll, 15_000);
    const tick = setInterval(() => setNow(Date.now()), 5_000);
    return () => { stopped = true; clearInterval(pollId); clearInterval(tick); void supabase.removeChannel(channel); };
  }, [technicianId]);

  if (!row) return null;
  const fix = liveFix(row, now);
  const base = { lat: row.lat, lng: row.lng };
  return { workStatus: row.work_status, base, location: fix?.location ?? base, liveAt: fix?.at ?? null };
}
