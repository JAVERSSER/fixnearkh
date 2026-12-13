"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { canGoOnline, haversineKm, isLocationStale, type LatLng, type VerificationStatus, type WorkStatus } from "@fixnear/core";
import { useComms } from "@fixnear/comms";
import { useToast } from "@fixnear/ui";

type Ctx = {
  status: WorkStatus;
  setStatus: (s: WorkStatus) => void;
  verification: VerificationStatus;
  lastLocationAt: number | null;
  locationDenied: boolean;
  stale: boolean;
  refreshLocation: () => void;
  /** True while a location fix is in flight. */
  locating: boolean;
  /** True while customers see this technician's live position. */
  sharing: boolean;
  /** Latest GPS fix on this phone (whether or not it was sent), or null. */
  position: LatLng | null;
  /** "On the way" pressed: switch to Busy (pauses new requests) and start sharing live GPS. */
  goBusyForJob: () => void;
  /** "Job done" pressed and no other job under way: Busy → Online, so new requests come in again. */
  goOnlineAfterJob: () => void;
};

const WorkStatusContext = createContext<Ctx | null>(null);

/** Send a fix at least this often while sharing, and sooner after moving this far. */
const SEND_EVERY_MS = 20_000;
const SEND_AFTER_KM = 0.03;
const MIN_GAP_MS = 5_000;

const sharingStatus = (s: WorkStatus) => s === "online" || s === "busy";

/**
 * The technician's work mode, saved with set_my_work_status (0020). While Online
 * or Busy the phone's GPS is watched and sent with update_my_live_location, so
 * customers see the pin move. Away/Offline stops sharing and clears the live position.
 * Browsers only report location while this page is open.
 */
export function WorkStatusProvider({ verification, initialStatus = "offline", children }: { verification: VerificationStatus; initialStatus?: WorkStatus; children: ReactNode }) {
  const toast = useToast();
  const { supabase } = useComms();
  const [status, setStatusState] = useState<WorkStatus>(initialStatus);
  const [lastLocationAt, setLast] = useState<number | null>(null);
  const [locationDenied, setDenied] = useState(false);
  const [locating, setLocating] = useState(false);
  const [position, setPosition] = useState<LatLng | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const lastSent = useRef<{ at: number; pos: LatLng } | null>(null);
  const missingMigration = useRef(false);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  /** Sends one fix if enough time has passed or the technician has moved. */
  const send = useCallback(async (pos: LatLng, force = false) => {
    if (missingMigration.current) return;
    const prev = lastSent.current;
    const t = Date.now();
    if (!force && prev) {
      const age = t - prev.at;
      if (age < MIN_GAP_MS) return;
      if (age < SEND_EVERY_MS && haversineKm(prev.pos, pos) < SEND_AFTER_KM) return;
    }
    lastSent.current = { at: t, pos };
    const { error } = await supabase.rpc("update_my_live_location", { p_lat: pos.lat, p_lng: pos.lng });
    if (error) {
      if (error.code === "PGRST202") missingMigration.current = true; // 0020 not run yet
      return;
    }
    setLast(t);
    setNow(t);
  }, [supabase]);

  const refreshLocation = useCallback(() => {
    if (!("geolocation" in navigator)) { setDenied(true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocating(false); setDenied(false); const here = { lat: p.coords.latitude, lng: p.coords.longitude }; setPosition(here); void send(here, true); },
      () => { setLocating(false); setDenied(true); },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }, [send]);

  // While Online/Busy: follow the GPS and share it.
  useEffect(() => {
    if (!sharingStatus(status) || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => { setDenied(false); const here = { lat: p.coords.latitude, lng: p.coords.longitude }; setPosition(here); void send(here); },
      () => setDenied(true),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
    );
    // watchPosition only fires on movement: a periodic fix keeps the pin "live" while standing still.
    const keepAlive = setInterval(refreshLocation, SEND_EVERY_MS * 3);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(keepAlive); };
  }, [status, send, refreshLocation]);

  const setStatus = useCallback(
    (s: WorkStatus) => {
      if (s !== "offline" && !canGoOnline(verification)) {
        toast({ tone: "error", title: "Verification required", description: "Only approved technicians can open for work." });
        return;
      }
      const before = status;
      setStatusState(s);
      lastSent.current = null;
      if (!sharingStatus(s)) setLast(null);
      void supabase.rpc("set_my_work_status", { p_status: s }).then(({ error }) => {
        if (!error || error.code === "PGRST202") return; // PGRST202: 0020 not run, keep the old browser-only behaviour
        setStatusState(before);
        toast({ tone: "error", title: "Couldn't change your status", description: error.message });
      });
      if (sharingStatus(s)) refreshLocation();
      toast({
        tone: s === "online" ? "success" : "info",
        title: s === "online" ? "You're open for work" : s === "offline" ? "You're offline" : `Status: ${s}`,
        description: sharingStatus(s) ? "Customers see your live location while this app is open." : "You've stopped sharing your location.",
      });
    },
    [verification, refreshLocation, toast, status, supabase],
  );

  const goBusyForJob = useCallback(() => {
    if (!canGoOnline(verification)) return;
    if (status === "busy") { refreshLocation(); return; }
    const before = status;
    setStatusState("busy");
    lastSent.current = null;
    // Also done by the jobs_busy_when_on_the_way trigger (0021); this makes it instant and works without it.
    void supabase.rpc("set_my_work_status", { p_status: "busy" }).then(({ error }) => {
      if (!error || error.code === "PGRST202") return;
      setStatusState(before);
    });
    refreshLocation();
    toast({ tone: "info", title: "Status set to Busy", description: "New requests are paused, and your customer can follow your live location until you arrive." });
  }, [verification, status, supabase, refreshLocation, toast]);

  const goOnlineAfterJob = useCallback(() => {
    if (status !== "busy" || !canGoOnline(verification)) return; // Away/Offline/Online: leave as chosen
    setStatusState("online");
    // Also done by the jobs_online_when_job_done trigger (0022); this makes it instant and works without it.
    void supabase.rpc("set_my_work_status", { p_status: "online" }).then(({ error }) => {
      if (!error || error.code === "PGRST202") return;
      setStatusState("busy");
    });
    toast({ tone: "success", title: "You're back online", description: "New requests can come in again." });
  }, [verification, status, supabase, toast]);

  const stale = sharingStatus(status) && isLocationStale(lastLocationAt, now);
  const sharing = sharingStatus(status) && !locationDenied && !stale;

  return (
    <WorkStatusContext.Provider value={{ status, setStatus, verification, lastLocationAt, locationDenied, stale, refreshLocation, locating, sharing, position, goBusyForJob, goOnlineAfterJob }}>
      {children}
    </WorkStatusContext.Provider>
  );
}

export function useWorkStatus() {
  const ctx = useContext(WorkStatusContext);
  if (!ctx) throw new Error("useWorkStatus must be used inside <WorkStatusProvider>");
  return ctx;
}
