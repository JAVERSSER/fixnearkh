"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@fixnear/supabase/client";

/**
 * Keeps "My jobs" in sync: when the technician accepts, quotes or moves a job
 * along, the change appears without a reload. Realtime needs
 * supabase/migrations/0003_realtime_jobs.sql; focus + 30 s polling is the fallback.
 */
export function LiveCustomerJobs({ customerId }: { customerId: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const refresh = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 300);
    };

    const supabase = createClient();
    const channel = supabase
      .channel(`jobs:customer:${customerId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `customer_id=eq.${customerId}` }, refresh)
      .subscribe();

    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 30_000);

    return () => {
      clearTimeout(timer.current);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [customerId, router]);

  return null;
}
