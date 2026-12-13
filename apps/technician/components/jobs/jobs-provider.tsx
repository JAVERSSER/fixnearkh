"use client";

import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { canTransition, type Job, type JobStatus, type JobWithDetails } from "@fixnear/core";
import { useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { completeJob, transitionJob, updateJobDetails } from "@/lib/actions";
import { useWorkStatus } from "@/components/work-status-provider";
import { uploadJobPhotos } from "@/lib/job-photos";

export type BoardJob = JobWithDetails;

type Action =
  | { type: "transition"; id: string; to: JobStatus; patch?: Partial<BoardJob> }
  | { type: "patch"; id: string; patch: Partial<BoardJob> }
  | { type: "replace"; job: BoardJob }
  | { type: "reset"; jobs: BoardJob[] }
  | { type: "closed"; id: string; by: "customer" | "system"; reason?: string };

function reducer(state: BoardJob[], a: Action): BoardJob[] {
  if (a.type === "reset") return a.jobs;
  if (a.type === "closed") {
    return state.map((j) => (j.id === a.id ? { ...j, status: "cancelled", cancelledBy: a.by, cancelledAt: new Date().toISOString(), rejectReason: a.reason ?? j.rejectReason } : j));
  }
  if (a.type === "replace") return state.map((j) => (j.id === a.job.id ? a.job : j));
  return state.map((j) => {
    if (j.id !== a.id) return j;
    if (a.type === "transition") {
      // Mirrors the server rule; an invalid move is a programming error.
      if (!canTransition(j.status, a.to)) throw new Error(`Invalid job transition ${j.status} → ${a.to}`);
      return { ...j, ...a.patch, status: a.to };
    }
    return { ...j, ...a.patch };
  });
}

type Ctx = {
  jobs: BoardJob[];
  transition: (id: string, to: JobStatus, patch?: Partial<BoardJob>) => void;
  patch: (id: string, patch: Partial<BoardJob>) => void;
  /**
   * "Job done": uploads the photos, then saves price, summary and photos.
   * Not optimistic (uploads take a while): resolves true once saved.
   */
  complete: (id: string, input: { amount: number; summary?: string; photos: File[] }) => Promise<boolean>;
  /**
   * Marks a job closed from outside: "customer" = the customer cancelled,
   * "system" = another technician accepted first. It moves to the Cancelled tab.
   */
  markClosed: (id: string, by: "customer" | "system", reason?: string) => void;
  /** The job the technician just moved to another tab (accepted or finished), so the board can follow it. */
  lastMoved: { id: string; tab: BoardTab; at: number } | null;
};

const JobsContext = createContext<Ctx | null>(null);

/**
 * Job store backed by Supabase. Each change is shown immediately, then saved
 * through a server action (the database re-validates the transition). If the
 * save fails the job is rolled back and an error toast is shown.
 */
export function JobsProvider({ initial, children }: { initial: Job[]; children: ReactNode }) {
  const toast = useToast();
  const { goBusyForJob, goOnlineAfterJob } = useWorkStatus();
  const { t } = useLocale();
  const [jobs, dispatch] = useReducer(reducer, initial as BoardJob[]);
  const [lastMoved, setLastMoved] = useState<Ctx["lastMoved"]>(null);
  const jobsRef = useRef(jobs);
  useEffect(() => { jobsRef.current = jobs; }, [jobs]);

  // Fresh server data (after revalidation / navigation) replaces local state.
  useEffect(() => dispatch({ type: "reset", jobs: initial as BoardJob[] }), [initial]);

  const save = useCallback(
    async (before: BoardJob | undefined, run: () => ReturnType<typeof transitionJob>): Promise<boolean> => {
      const result = await run();
      if (result.ok) {
        dispatch({ type: "replace", job: { ...result.data, technicianName: before?.technicianName ?? result.data.technicianName } });
      } else if (result.code === "cancelled" && before) {
        dispatch({ type: "closed", id: before.id, by: "customer" });
        toast({ tone: "info", title: t("tj.customerCancelled", { name: before.customerName, code: before.code }), description: t("tj.movedToCancelled") });
      } else if (result.code === "taken" && before) {
        dispatch({ type: "closed", id: before.id, by: "system" });
        toast({ tone: "info", title: t("tj.takenToast", { code: before.code }), description: t("tj.takenBody") });
      } else {
        if (before) dispatch({ type: "replace", job: before });
        toast({ tone: "error", title: t("tj.saveFailed"), description: result.error });
      }
      return result.ok;
    },
    [toast, t],
  );

  const transition = useCallback(
    (id: string, to: JobStatus, p?: Partial<BoardJob>) => {
      const before = jobsRef.current.find((j) => j.id === id);
      dispatch({ type: "transition", id, to, patch: p });
      if (to === "accepted") setLastMoved({ id, tab: "mine", at: Date.now() });
      void save(before, () => transitionJob(id, to, { amount: p?.amount ?? undefined, rejectReason: p?.rejectReason })).then((ok) => {
        // On the way: go Busy and share live GPS so the customer can track the trip.
        if (ok && to === "on_the_way") goBusyForJob();
      });
    },
    [save, goBusyForJob],
  );

  const patch = useCallback(
    (id: string, p: Partial<BoardJob>) => {
      const before = jobsRef.current.find((j) => j.id === id);
      dispatch({ type: "patch", id, patch: p });
      void save(before, () => updateJobDetails(id, { quote: p.quote, cashReceived: p.cashReceived }));
    },
    [save],
  );

  const complete = useCallback(
    async (id: string, { amount, summary, photos }: { amount: number; summary?: string; photos: File[] }) => {
      const before = jobsRef.current.find((j) => j.id === id);
      let photoPaths: string[];
      try {
        photoPaths = await uploadJobPhotos(id, photos);
      } catch (e) {
        toast({ tone: "error", title: t("dlg.photoUploadFailed"), description: e instanceof Error ? e.message : undefined });
        return false;
      }
      const ok = await save(before, () => completeJob(id, { amount, summary, photoPaths }));
      if (ok) {
        setLastMoved({ id, tab: "done", at: Date.now() });
        // Job done: back to Online unless another job is still under way.
        const stillBusy = jobsRef.current.some((j) => j.id !== id && (j.status === "on_the_way" || j.status === "arrived" || j.status === "working"));
        if (!stillBusy) goOnlineAfterJob();
      }
      return ok;
    },
    [save, toast, t, goOnlineAfterJob],
  );

  const markClosed = useCallback((id: string, by: "customer" | "system", reason?: string) => dispatch({ type: "closed", id, by, reason }), []);

  return <JobsContext.Provider value={{ jobs, transition, patch, complete, markClosed, lastMoved }}>{children}</JobsContext.Provider>;
}

export function useJobs() {
  const ctx = useContext(JobsContext);
  if (!ctx) throw new Error("useJobs must be used inside <JobsProvider>");
  return ctx;
}

export const JOB_GROUPS = {
  incoming: ["pending"],
  accepted: ["accepted"],
  active: ["on_the_way", "arrived", "working", "awaiting_confirmation"],
  completed: ["completed"],
  cancelled: ["cancelled", "disputed"],
} as const satisfies Record<string, readonly JobStatus[]>;
export type JobGroup = keyof typeof JOB_GROUPS;

export function inGroup(job: Job, g: JobGroup) {
  return (JOB_GROUPS[g] as readonly JobStatus[]).includes(job.status);
}

/**
 * The Jobs board has four tabs:
 * New → My jobs (when accepted) → Done (after "Job done", waiting for the
 * customer to confirm and pay) → History (confirmed, disputed or cancelled).
 * "My jobs" holds only work the technician still has to do.
 */
export const BOARD_TABS = {
  incoming: ["pending"],
  mine: ["accepted", "on_the_way", "arrived", "working"],
  done: ["awaiting_confirmation"],
  history: ["completed", "cancelled", "disputed"],
} as const satisfies Record<string, readonly JobStatus[]>;
export type BoardTab = keyof typeof BOARD_TABS;

export function inTab(job: Job, tab: BoardTab) {
  return (BOARD_TABS[tab] as readonly JobStatus[]).includes(job.status);
}
