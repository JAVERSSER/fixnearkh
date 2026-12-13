"use client";

import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { cn } from "../lib/cn";

export function FilterBar({ search, onSearch, placeholder = "Search…", children, actions, className }: { search?: string; onSearch?: (v: string) => void; placeholder?: string; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center", className)}>
      {onSearch && (
        <label className="relative block sm:w-72">
          <span className="sr-only">{placeholder}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-[10px] border border-line-strong bg-surface pl-9 pr-3 text-sm placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-3 focus:ring-mint/70" />
        </label>
      )}
      {children && <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-4 sm:mx-0 sm:flex-1 sm:flex-wrap sm:overflow-visible sm:px-0">{children}</div>}
      {actions && <div className="flex gap-2 sm:ml-auto">{actions}</div>}
    </div>
  );
}

export function Chip({ active, onClick, children, icon, count }: { active?: boolean; onClick?: () => void; children: ReactNode; icon?: ReactNode; count?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors [&_svg]:size-3.5",
        active ? "border-brand-deep bg-brand-deep text-white" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
      )}
    >
      {icon}
      {children}
      {count !== undefined && <span className={cn("tabular", active ? "text-mint" : "text-ink-subtle")}>{count}</span>}
    </button>
  );
}

/** Underlined tabs for page sections (jobs, settings). Scrolls on mobile. */
export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; className?: string }) {
  return (
    <div role="tablist" className={cn("scrollbar-none -mx-4 flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-line px-4 sm:mx-0 sm:px-0", className)}>
      {items.map((it) => {
        const active = it.value === value;
        return (
          <button
            key={it.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(it.value)}
            className={cn("relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors", active ? "text-ink" : "text-ink-subtle hover:text-ink")}
          >
            {it.label}
            {it.count !== undefined && <span className={cn("rounded-full px-1.5 text-2xs tabular", active ? "bg-brand text-white" : "bg-sunken text-ink-muted")}>{it.count}</span>}
            {active && <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand" />}
          </button>
        );
      })}
    </div>
  );
}
