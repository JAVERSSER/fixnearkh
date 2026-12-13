"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { RotateCw } from "lucide-react";

/** Show the top loading bar only if a navigation takes longer than this. */
const SHOW_BAR_MS = 150;
/** Offer a manual "Reload" once a navigation takes this long. */
const OFFER_RELOAD_MS = 6_000;
/** Reload the page by itself once a navigation takes this long. */
const AUTO_RELOAD_MS = 15_000;

type Phase = "idle" | "loading" | "slow";

/**
 * Watches client-side page changes in the admin. While a page loads it shows a
 * thin bar at the top; if loading is slow it offers a reload, and if it is very
 * slow it reloads the target page by itself (a full load, which gets past a
 * stuck client navigation).
 */
function Guard() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [phase, setPhase] = useState<Phase>("idle");
  const [left, setLeft] = useState(0);
  const target = useRef<string | null>(null);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const reload = () => {
    const url = target.current ?? window.location.href;
    clear();
    if (url === window.location.href) window.location.reload();
    else window.location.assign(url);
  };

  // The URL changed: the navigation finished.
  useEffect(() => {
    clear();
    target.current = null;
    setPhase("idle");
  }, [pathname, search]);

  useEffect(() => {
    const start = (url: string) => {
      clear();
      target.current = url;
      const started = Date.now();
      timers.current.push(
        window.setTimeout(() => setPhase((p) => (p === "idle" ? "loading" : p)), SHOW_BAR_MS),
        window.setTimeout(() => setPhase("slow"), OFFER_RELOAD_MS),
        window.setTimeout(reload, AUTO_RELOAD_MS),
      );
      const tick = () => {
        setLeft(Math.max(0, Math.ceil((AUTO_RELOAD_MS - (Date.now() - started)) / 1000)));
        timers.current.push(window.setTimeout(tick, 1000));
      };
      tick();
    };

    // Same-tab clicks on internal links that go to a different page.
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start(url.href);
    };
    const onPop = () => start(window.location.href);

    document.addEventListener("click", onClick);
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("popstate", onPop);
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === "idle") return null;

  return (
    <>
      <div role="progressbar" aria-label="Loading page" className="fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden bg-brand/15">
        <div className="h-full w-1/3 animate-[slow-nav_1.1s_ease-in-out_infinite] bg-brand" />
      </div>
      {phase === "slow" && (
        <div role="status" className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px] shadow-lg">
          <span className="text-ink-muted">
            This page is slow to load. Reloading in <span className="tabular font-medium text-ink">{left}s</span>…
          </span>
          <button type="button" onClick={reload} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:opacity-90">
            <RotateCw className="size-3.5" /> Reload now
          </button>
        </div>
      )}
    </>
  );
}

/** useSearchParams needs a Suspense boundary; nothing shows while it resolves. */
export function SlowNavigationGuard() {
  return (
    <Suspense fallback={null}>
      <Guard />
    </Suspense>
  );
}
