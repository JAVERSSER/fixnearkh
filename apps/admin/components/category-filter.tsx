"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ListFilter, Search, X } from "lucide-react";

/**
 * Count rows per category: each row counts once per distinct category it has.
 * Returns [category, count] pairs, biggest first, then by label.
 */
export function countCategories<T>(rows: T[], categoriesOf: (row: T) => string[], labelOf: (c: string) => string = (c) => c) {
  const m = new Map<string, number>();
  for (const r of rows) for (const c of new Set(categoriesOf(r))) m.set(c, (m.get(c) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || labelOf(a[0]).localeCompare(labelOf(b[0])));
}

/** Show a search box once the list is longer than this. */
const SEARCH_FROM = 8;
const PANEL_W = 288;

/**
 * One "Category" button that opens a list of categories with their counts.
 * Stays the same size however many categories there are. The list is
 * fixed-positioned so cards and scrolling filter rows never clip it.
 */
export function CategoryFilter({ counts, total, value, onChange, labelOf = (c) => c, label = "Category", compact = false, className }: {
  counts: [string, number][];
  /** Count shown next to "All". */
  total: number;
  value: string | null;
  onChange: (v: string | null) => void;
  labelOf?: (c: string) => string;
  label?: string;
  /** Small filter icon for a table column header; shows the chosen category when one is set. */
  compact?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const place = () => {
    const b = buttonRef.current?.getBoundingClientRect();
    if (!b) return;
    const w = Math.min(PANEL_W, window.innerWidth - 16);
    const left = Math.max(8, Math.min(b.left, window.innerWidth - w - 8));
    const below = window.innerHeight - b.bottom - 12;
    setPos({ top: b.bottom + 6, left, maxH: Math.max(200, Math.min(420, below)) });
  };

  useLayoutEffect(() => { if (open) place(); }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => { setOpen(false); setQuery(""); };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); buttonRef.current?.focus(); } };
    // Scrolling the page would leave the list floating; scrolling inside it is fine.
    const onScroll = (e: Event) => { if (!panelRef.current?.contains(e.target as Node)) close(); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    searchRef.current?.focus();
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (counts.length === 0 && !value) return null;

  const pick = (c: string | null) => { onChange(c); setOpen(false); setQuery(""); buttonRef.current?.focus(); };
  const q = query.trim().toLowerCase();
  const list = q ? counts.filter(([c]) => labelOf(c).toLowerCase().includes(q)) : counts;
  const selectedCount = value ? (counts.find(([c]) => c === value)?.[1] ?? 0) : total;
  const active = value !== null;

  return (
    <div className={`inline-flex shrink-0 items-center gap-1 ${className ?? ""}`}>
      {compact ? (
        <button
          ref={buttonRef}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={active ? `${label}: ${labelOf(value)}. Change filter` : `Filter by ${label.toLowerCase()}`}
          title={active ? `${label}: ${labelOf(value)}` : `Filter by ${label.toLowerCase()}`}
          onClick={() => (open ? pick(value) : setOpen(true))}
          className={`inline-flex h-6 max-w-[160px] items-center gap-1 rounded-full border px-2 text-2xs font-medium normal-case transition-colors ${
            active
              ? "border-brand-deep bg-brand-deep text-white"
              : open
                ? "border-brand bg-mint-soft text-brand-deep"
                : "border-line-strong bg-surface text-ink-muted hover:border-brand hover:text-brand-deep"
          }`}
        >
          <ListFilter className="size-3 shrink-0" aria-hidden />
          <span className="truncate">{active ? labelOf(value) : "All"}</span>
          <span className={`tabular ${active ? "text-mint" : "text-ink-subtle"}`}>{selectedCount}</span>
          <ChevronDown className={`size-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      ) : (
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? pick(value) : setOpen(true))}
        className={`inline-flex h-8 max-w-[240px] items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors ${
          active ? "border-brand-deep bg-brand-deep text-white" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink"
        }`}
      >
        <span className={active ? "text-mint" : "text-ink-subtle"}>{label}:</span>
        <span className="truncate">{active ? labelOf(value) : "All"}</span>
        <span className={`tabular ${active ? "text-mint" : "text-ink-subtle"}`}>{selectedCount}</span>
        <ChevronDown className={`size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      )}
      {active && (
        <button
          type="button"
          onClick={() => pick(null)}
          aria-label={`Clear ${label.toLowerCase()} filter`}
          title="Clear"
          className={`inline-flex items-center justify-center text-ink-subtle hover:bg-sunken hover:text-ink ${compact ? "size-6 rounded-md" : "size-7 rounded-full"}`}
        >
          <X className="size-3.5" />
        </button>
      )}

      {open && pos && (
        <div
          ref={panelRef}
          style={{ top: pos.top, left: pos.left, width: Math.min(PANEL_W, window.innerWidth - 16), maxHeight: pos.maxH }}
          onKeyDown={(e) => {
            // ↑ / ↓ move between options, like the Select dropdown.
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const opts = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>("[data-option]") ?? [])];
            if (!opts.length) return;
            const i = opts.indexOf(document.activeElement as HTMLButtonElement);
            const next = e.key === "ArrowDown" ? (i + 1) % opts.length : i <= 0 ? opts.length - 1 : i - 1;
            opts[next]?.focus();
          }}
          className="fixed z-[1000] flex origin-top animate-fade-in flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-float motion-reduce:animate-none"
        >
          {counts.length > SEARCH_FROM && (
            <label className="relative block border-b border-line p-2">
              <span className="sr-only">Search {label.toLowerCase()}</span>
              <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle" aria-hidden />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && list.length === 1) pick(list[0]![0]); }}
                placeholder={`Search ${label.toLowerCase()}…`}
                className="h-8 w-full rounded-lg border border-line bg-bg pl-8 pr-2 text-xs placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
              />
            </label>
          )}
          <ul role="listbox" aria-label={label} className="min-h-0 min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain p-1">
            {!q && <Option label="All" count={total} selected={!active} onClick={() => pick(null)} />}
            {list.map(([c, n]) => (
              <Option key={c} label={labelOf(c)} count={n} selected={value === c} onClick={() => pick(c)} />
            ))}
            {/* Keep the selected category listed (with 0) when the status filter leaves none of it. */}
            {active && !q && !counts.some(([c]) => c === value) && (
              <Option label={labelOf(value)} count={0} selected onClick={() => pick(value)} />
            )}
            {q && list.length === 0 && <li className="px-3 py-6 text-center text-xs text-ink-subtle">No {label.toLowerCase()} matches “{query}”</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function Option({ label, count, selected, onClick }: { label: string; count: number; selected: boolean; onClick: () => void }) {
  return (
    <li role="option" aria-selected={selected}>
      <button
        type="button"
        data-option
        onClick={onClick}
        className={`flex w-full items-center gap-2 rounded-lg py-2 pl-2.5 pr-2 text-left text-[13px] hover:bg-mint-soft focus:bg-mint-soft focus:outline-none ${selected ? "font-semibold text-brand" : "text-ink"}`}
      >
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className={`tabular text-xs ${selected ? "text-brand" : "text-ink-subtle"}`}>{count}</span>
        <Check className={`size-4 shrink-0 text-brand ${selected ? "" : "invisible"}`} aria-hidden />
      </button>
    </li>
  );
}
