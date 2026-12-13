"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BriefcaseBusiness, Map, MessageCircle, UserRound } from "lucide-react";
import { Avatar, BottomNavigation, Logo, NavBadge, cn, type NavItem } from "@fixnear/ui";
import { LanguageSwitch, useLocale } from "@fixnear/ui/i18n";
import { useComms } from "@fixnear/comms";
import { NotificationBell } from "./notification-bell";

const TECH_URL = process.env.NEXT_PUBLIC_TECHNICIAN_URL || "http://localhost:3001";

export function useCustomerNav(): NavItem[] {
  const { unread, missed } = useComms();
  const { t } = useLocale();
  return [
    { href: "/", label: t("nav.map"), icon: <Map /> },
    { href: "/messages", label: t("nav.messages"), icon: <MessageCircle />, badge: unread + missed || undefined },
    { href: "/bookings", label: t("nav.jobs"), icon: <BriefcaseBusiness /> },
    { href: "/profile", label: t("nav.profile"), icon: <UserRound /> },
  ];
}

function DesktopHeader() {
  const nav = useCustomerNav();
  const pathname = usePathname();
  return (
    <header className="z-40 hidden h-14 shrink-0 items-center gap-6 border-b border-line bg-surface px-5 md:flex">
      <Link href="/" aria-label="FixNear KH home"><Logo /></Link>
      <nav aria-label="Main" className="flex items-center gap-1">
        {nav.slice(0, 3).map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cn("flex h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-medium transition-colors [&_svg]:size-4", active ? "bg-mint-soft text-brand-deep" : "text-ink-muted hover:bg-sunken hover:text-ink")}>
              {item.icon}
              {item.label}
              <NavBadge value={item.badge} inline />
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        <a href={TECH_URL} className="hidden text-[13px] font-medium text-ink-muted hover:text-brand lg:block">Become a technician</a>
        <NotificationBell />
        <LanguageSwitch />
        <Link href="/profile" aria-label="Profile"><Avatar name="Preview Customer" size="sm" /></Link>
      </div>
    </header>
  );
}

/** Mobile top bar for non-map pages. */
export function MobilePageHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur-md md:hidden">
      <h1 className="flex-1 truncate text-base font-semibold">{title}</h1>
      <NotificationBell />
      {right ?? <LanguageSwitch />}
    </header>
  );
}

export function CustomerShell({ children, fullBleed, hideMobileNav }: { children: ReactNode; fullBleed?: boolean; hideMobileNav?: boolean }) {
  const nav = useCustomerNav();
  return (
    <div className={cn("flex min-w-0 flex-col", fullBleed ? "h-dvh overflow-hidden" : "min-h-dvh")}>
      <DesktopHeader />
      <main className={cn("min-w-0 flex-1 overflow-x-clip", fullBleed ? "relative min-h-0" : "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10")}>{children}</main>
      {!hideMobileNav && <BottomNavigation items={nav} />}
    </div>
  );
}
