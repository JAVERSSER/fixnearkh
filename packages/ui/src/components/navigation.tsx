"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "../lib/cn";

export type NavItem = { href: string; label: string; icon: ReactNode; badge?: number | string; exact?: boolean };
export type NavSection = { title?: string; items: NavItem[] };

/**
 * A red count for a nav item (unread messages, new requests). Caps at 99+, pops
 * in again whenever the number changes, and is read out to screen readers.
 * Sits on the icon's corner by default (the icon's wrapper must be `relative`);
 * `inline` places it in the text flow instead.
 */
export function NavBadge({ value, inline, className }: { value?: number | string; inline?: boolean; className?: string }) {
  if (value === undefined || value === "" || value === 0) return null;
  const text = typeof value === "number" && value > 99 ? "99+" : String(value);
  return (
    <>
      <span
        key={text}
        aria-hidden
        className={cn(
          "pointer-events-none flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-none text-white tabular animate-pop-in motion-reduce:animate-none",
          !inline && "absolute -right-2 -top-1.5 ring-2 ring-surface",
          className,
        )}
      >
        {text}
      </span>
      <span className="sr-only"> ({text})</span>
    </>
  );
}

function useActive() {
  const pathname = usePathname();
  return (item: NavItem) => (item.exact || item.href === "/" ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
}

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
const SCROLL_KEY = "fixnear:sidebar-scroll";

/**
 * Keeps the sidebar's scroll position across page navigations (the sidebar is
 * remounted on each page), and makes sure the active item is visible.
 */
function useSidebarScroll() {
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const saved = Number(sessionStorage.getItem(SCROLL_KEY));
    if (saved) el.scrollTop = saved;
    el.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  const onScroll = () => {
    if (ref.current) sessionStorage.setItem(SCROLL_KEY, String(ref.current.scrollTop));
  };
  return { ref, onScroll };
}

export function Sidebar({ header, sections, footer, className, onNavigate }: { header?: ReactNode; sections: NavSection[]; footer?: ReactNode; className?: string; onNavigate?: () => void }) {
  const isActive = useActive();
  const scroll = useSidebarScroll();
  return (
    <nav aria-label="Main" className={cn("flex h-full flex-col bg-surface", className)}>
      {header && <div className="flex h-14 shrink-0 items-center px-4">{header}</div>}
      <div ref={scroll.ref} onScroll={scroll.onScroll} className="min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-2">
        {sections.map((section, i) => (
          <div key={section.title ?? i} className="mb-4">
            {section.title && <p className="mb-1 px-2 text-2xs font-semibold uppercase tracking-wider text-ink-subtle">{section.title}</p>}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors [&_svg]:size-4",
                        active ? "bg-mint-soft text-brand-deep [&_svg]:text-brand" : "text-ink-muted hover:bg-sunken hover:text-ink",
                      )}
                    >
                      {item.icon}
                      <span className="flex-1 truncate">{item.label}</span>
                      <NavBadge value={item.badge} inline />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {footer && <div className="shrink-0 border-t border-line p-3">{footer}</div>}
    </nav>
  );
}

export function Topbar({ left, title, right, className }: { left?: ReactNode; title?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <header className={cn("sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-md sm:px-6", className)}>
      {left}
      {title && <div className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">{title}</div>}
      {!title && <div className="flex-1" />}
      {right && <div className="flex items-center gap-2">{right}</div>}
    </header>
  );
}

/** Fixed mobile tab bar. Hidden from `md` up — pair with a Sidebar or top nav. */
export function BottomNavigation({ items, className }: { items: NavItem[]; className?: string }) {
  const isActive = useActive();
  return (
    <nav aria-label="Main" className={cn("pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md md:hidden", className)}>
      <ul className="mx-auto grid h-16 max-w-md" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
        {items.map((item) => {
          const active = isActive(item);
          return (
            <li key={item.href}>
              <Link href={item.href} aria-current={active ? "page" : undefined} className={cn("relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium [&_svg]:size-[22px]", active ? "text-brand" : "text-ink-subtle")}>
                {active && <span aria-hidden className="absolute top-0 h-0.5 w-8 rounded-full bg-brand" />}
                <span className="relative">
                  {item.icon}
                  <NavBadge value={item.badge} />
                </span>
                <span className="max-w-full truncate px-1">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
