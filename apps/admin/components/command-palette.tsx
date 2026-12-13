"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { CornerDownLeft, Search } from "lucide-react";
import { cn, type NavSection } from "@fixnear/ui";
import { SEARCH_EVENT } from "@/lib/use-url-search";

type Entry = { id: string; label: string; hint: string; icon: ReactNode; href: string; q?: string };

/** Pages whose table can be opened already searched (`?q=`). */
const SEARCHABLE: { href: string; label: string }[] = [
  { href: "/jobs", label: "jobs" },
  { href: "/technician-info", label: "technicians" },
  { href: "/customers", label: "customers" },
  { href: "/subscriptions", label: "subscriptions" },
  { href: "/transactions", label: "transactions" },
  { href: "/audit-logs", label: "audit logs" },
];

export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["⌘/Ctrl", "K"], label: "Search & go to page" },
  { keys: ["/"], label: "Search & go to page" },
  { keys: ["N"], label: "Open notifications" },
  { keys: ["G", "D"], label: "Go to Dashboard" },
  { keys: ["G", "J"], label: "Go to Jobs" },
  { keys: ["G", "T"], label: "Go to Technician info" },
  { keys: ["G", "R"], label: "Go to Join requests" },
  { keys: ["Esc"], label: "Close" },
];

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** True when a key press is meant for a text field, not a shortcut. */
function typing(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

/**
 * Global admin keyboard shortcuts plus the ⌘K palette: jump to any page the
 * admin's role can open, or search a table page for what was typed.
 */
export function useAdminShortcuts({ nav, onPalette, onNotifications }: { nav: NavSection[]; onPalette: () => void; onNotifications: () => void }) {
  const router = useRouter();
  const latest = useRef({ onPalette, onNotifications, nav });
  latest.current = { onPalette, onNotifications, nav };

  useEffect(() => {
    let gAt = 0;
    const allowed = (href: string) => latest.current.nav.some((s) => s.items.some((i) => i.href === href));
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        latest.current.onPalette();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e) || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const key = e.key.toLowerCase();
      if (Date.now() - gAt < 1000) {
        gAt = 0;
        const href = ({ d: "/", j: "/jobs", t: "/technician-info", r: "/join-requests" } as Record<string, string>)[key];
        if (href && allowed(href)) { e.preventDefault(); router.push(href); }
        return;
      }
      if (key === "g") { gAt = Date.now(); return; }
      if (e.key === "/") { e.preventDefault(); latest.current.onPalette(); return; }
      if (key === "n") { e.preventDefault(); latest.current.onNotifications(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router]);
}

/** The topbar's search field: a button that opens the palette, showing the right shortcut for this OS. */
export function PaletteTrigger({ onOpen }: { onOpen: () => void }) {
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(isMac()), []);
  return (
    <button type="button" onClick={onOpen} className="relative hidden h-9 w-56 min-w-0 items-center rounded-[10px] border border-line bg-bg pl-9 pr-14 text-left text-[13px] text-ink-subtle hover:border-line-strong md:flex lg:w-64 xl:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2" />
      <span className="truncate">Search…</span>
      <kbd className="absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line bg-surface px-1.5 text-2xs">{mac ? "⌘K" : "Ctrl K"}</kbd>
    </button>
  );
}

export function CommandPalette({ open, onClose, nav }: { open: boolean; onClose: () => void; nav: NavSection[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    const previous = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => input.current?.focus());
    return () => previous?.focus?.();
  }, [open]);

  const entries = useMemo<Entry[]>(() => {
    const q = query.trim().toLowerCase();
    const pages: Entry[] = nav.flatMap((s) => s.items.map((i) => ({ id: `page:${i.href}`, label: i.label, hint: s.title ?? "", icon: i.icon, href: i.href })));
    const matches = q ? pages.filter((p) => p.label.toLowerCase().includes(q) || p.hint.toLowerCase().includes(q)) : pages;
    if (!q) return matches;
    const allowed = new Set(pages.map((p) => p.href));
    const searches: Entry[] = SEARCHABLE.filter((s) => allowed.has(s.href)).map((s) => ({
      id: `search:${s.href}`, label: `Search ${s.label} for “${query.trim()}”`, hint: "Search", icon: <Search />, href: s.href, q: query.trim(),
    }));
    return [...matches, ...searches];
  }, [nav, query]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (e: Entry | undefined) => {
    if (!e) return;
    onClose();
    if (e.q == null) { router.push(e.href); return; }
    router.push(`${e.href}?q=${encodeURIComponent(e.q)}`);
    // Already on that page: the table stays mounted, so tell it directly.
    if (pathname === e.href) window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { detail: e.q }));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, entries.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(entries[active]); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex touch-pan-y items-start justify-center overflow-hidden overscroll-none p-4 pt-[12vh]" onKeyDown={onKeyDown}>
      <div className="absolute inset-0 bg-brand-deep/40" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Search" className="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-surface shadow-float">
        <div className="flex items-center gap-2 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-ink-subtle" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Go to a page, or type to search technicians, jobs, customers…"
            aria-label="Search"
            aria-controls="palette-list"
            aria-activedescendant={entries[active] ? `palette-${active}` : undefined}
            className="h-12 w-full bg-transparent text-sm placeholder:text-ink-subtle focus:outline-none"
          />
          <kbd className="rounded border border-line px-1.5 text-2xs text-ink-subtle">Esc</kbd>
        </div>
        <ul ref={list} id="palette-list" role="listbox" className="min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain p-2">
          {entries.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-muted">No matches.</li>}
          {entries.map((e, i) => (
            <li
              key={e.id}
              id={`palette-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => go(e)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-[13px] [&>svg]:size-4", i === active ? "bg-sunken text-ink" : "text-ink-muted")}
            >
              <span className="grid size-4 shrink-0 place-items-center [&>svg]:size-4">{e.icon}</span>
              <span className="min-w-0 flex-1 truncate">{e.label}</span>
              <span className="text-2xs text-ink-subtle">{e.hint}</span>
              {i === active && <CornerDownLeft className="size-3.5 text-ink-subtle" />}
            </li>
          ))}
        </ul>
        <div className="hidden flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-2.5 text-2xs text-ink-subtle sm:flex">
          {SHORTCUTS.filter((s, i, all) => all.findIndex((x) => x.label === s.label) === i).map((s) => (
            <span key={s.label} className="inline-flex items-center gap-1">
              {s.keys.map((k) => <kbd key={k} className="rounded border border-line bg-bg px-1">{k}</kbd>)}
              {s.label}
            </span>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
