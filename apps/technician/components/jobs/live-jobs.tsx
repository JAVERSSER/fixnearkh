"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { formatUsd } from "@fixnear/core";
import { useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { createClient } from "@fixnear/supabase/client";
import { useJobs } from "./jobs-provider";

const POLL_MS = 15_000;

type JobEvent = { id?: string; code?: string; title?: string; customer_name?: string; status?: string; cancelled_by?: string; reject_reason?: string; dispute_reason?: string; amount?: number | string | null; discount_amount?: number | string | null };

/**
 * Keeps the job board in sync with the database: new requests appear and
 * requests the customer cancels (or that another technician accepted first)
 * switch to "Cancelled", without a reload.
 *
 * 1. Supabase Realtime (needs supabase/migrations/0003_realtime_jobs.sql).
 * 2. Fallbacks that work without Realtime: re-fetch on every page change,
 *    when the tab regains focus, and every 15 seconds while visible.
 */
export function LiveJobs({ technicianId }: { technicianId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { t } = useLocale();
  const { jobs, markClosed } = useJobs();
  // Realtime sends only the new row (no previous status), so compare with the board's copy.
  const statusById = useRef(new Map<string, string>());
  useEffect(() => { statusById.current = new Map(jobs.map((j) => [j.id, j.status])); }, [jobs]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const first = useRef(true);

  // The layout (which loads jobs) isn't re-rendered on client navigation: refresh it.
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    router.refresh();
  }, [pathname, router]);

  useEffect(() => {
    // Several events in a row → one refresh.
    const refresh = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    };

    const supabase = createClient();
    const channel = supabase
      .channel(`jobs:technician:${technicianId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "jobs", filter: `technician_id=eq.${technicianId}` },
        (payload) => {
          const job = payload.new as JobEvent;
          const was = job.id ? statusById.current.get(job.id) : undefined;
          if (job.id && job.status) statusById.current.set(job.id, job.status);
          if (payload.eventType === "INSERT") {
            toast({ tone: "success", title: t("tj.newRequest"), description: [job.title, job.customer_name].filter(Boolean).join(" · ") });
          } else if (payload.eventType === "UPDATE" && job.status === "completed" && was === "awaiting_confirmation" && job.id) {
            toast({ tone: "success", title: t("tj.customerConfirmed", { name: job.customer_name ?? "", code: job.code ?? "" }), description: job.amount == null ? undefined : Number(job.discount_amount ?? 0) > 0
              ? t("tj.customerConfirmedDiscount", { amount: formatUsd(Number(job.amount) - Number(job.discount_amount)), discount: formatUsd(Number(job.discount_amount)) })
              : t("tj.customerConfirmedBody", { amount: formatUsd(Number(job.amount)) }) });
          } else if (payload.eventType === "UPDATE" && job.status === "disputed" && was === "awaiting_confirmation" && job.id) {
            toast({ tone: "error", title: t("tj.customerProblemToast", { name: job.customer_name ?? "", code: job.code ?? "" }), description: job.dispute_reason });
          } else if (payload.eventType === "UPDATE" && job.status === "cancelled" && job.cancelled_by === "system" && job.id) {
            markClosed(job.id, "system", job.reject_reason); // instantly: closes the pop-up too
            toast({ tone: "info", title: t("tj.takenToast", { code: job.code ?? "" }), description: t("tj.takenBody") });
          } else if (payload.eventType === "UPDATE" && job.status === "cancelled" && job.cancelled_by === "customer" && job.id) {
            markClosed(job.id, "customer", job.reject_reason); // instantly, before the refresh arrives
            toast({ tone: "info", title: t("tj.customerCancelled", { name: job.customer_name ?? "", code: job.code ?? "" }), description: job.reject_reason });
          }
          refresh();
        },
      )
      .subscribe((status, err) => {
        if (process.env.NODE_ENV !== "production" && status !== "SUBSCRIBED") {
          console.warn(`[LiveJobs] realtime ${status}${err ? `: ${err.message}` : ""} — falling back to refresh every ${POLL_MS / 1000}s`);
        }
      });

    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const poll = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, POLL_MS);

    return () => {
      clearTimeout(timer.current);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [technicianId, router, toast, markClosed, t]);

  return null;
}
