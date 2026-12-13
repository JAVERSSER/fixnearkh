"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@fixnear/supabase/client";
import { useToast } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

type DoneJob = { id: string; code: string; technician: { name: string } | null };

const STORAGE_KEY = "fixnear:job-done-alerted";

function readAlerted(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

function saveAlerted(ids: Set<string>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids].slice(-100)));
  } catch {
    /* storage full or blocked: the alert may show again, which is harmless */
  }
}

/**
 * App-wide alert for the customer: when a technician presses "Job done", a
 * notification appears on every page with a "View" button that opens the job
 * in the Done tab. If the customer is already on My jobs, it switches there by
 * itself. Each job alerts once (remembered in localStorage).
 *
 * Realtime gives the instant alert; a check on load, on focus and every 30 s
 * covers missed events and jobs finished while the app was closed.
 */
export function JobDoneAlerts({ customerId }: { customerId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const { t } = useLocale();

  // Read the latest values inside long-lived callbacks without resubscribing.
  const latest = useRef({ router, pathname, toast, t });
  latest.current = { router, pathname, toast, t };

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    const check = async () => {
      const { data, error } = await supabase
        .from("jobs")
        .select("id, code, technician:technicians(name)")
        .eq("customer_id", customerId)
        .eq("status", "awaiting_confirmation");
      if (cancelled || error || !data) return;

      const alerted = readAlerted();
      const fresh = (data as unknown as DoneJob[]).filter((j) => !alerted.has(j.id));
      if (fresh.length === 0) return;
      fresh.forEach((j) => alerted.add(j.id));
      saveAlerted(alerted);

      const { router, pathname, toast, t } = latest.current;
      for (const job of fresh) {
        const href = `/bookings?tab=completed&job=${job.id}`;
        toast({
          tone: "success",
          title: t("alert.jobDone", { name: job.technician?.name || t("cancel.theTechnician"), code: job.code }),
          description: t("alert.jobDoneBody"),
          action: { label: t("alert.view"), onClick: () => router.push(href) },
        });
      }
      // Already on My jobs: move straight to the finished job.
      if (pathname.startsWith("/bookings")) router.replace(`/bookings?tab=completed&job=${fresh[0]!.id}`, { scroll: false });
    };

    void check();

    const channel = supabase
      .channel(`jobs:done-alerts:${customerId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "jobs", filter: `customer_id=eq.${customerId}` }, (payload) => {
        if ((payload.new as { status?: string }).status === "awaiting_confirmation") void check();
      })
      .subscribe();

    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(onVisible, 30_000);

    return () => {
      cancelled = true;
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [customerId]);

  return null;
}
