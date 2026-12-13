"use client";

import type { ReactNode } from "react";
import { BriefcaseBusiness, CreditCard, MessageCircle, UserRound, Wallet } from "lucide-react";
import { Avatar, BottomNavigation, Logo, Sidebar, Topbar, type NavItem } from "@fixnear/ui";
import { LanguageSwitch, useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { useComms } from "@fixnear/comms";
import { StatusPill } from "./availability-control";
import { useJobs } from "./jobs/jobs-provider";
import { IncomingRequestPrompt } from "./jobs/incoming-request-prompt";
import { SubscriptionBanner, useSubscriptionAlert } from "./subscription-banner";
import { NotificationBell } from "./notification-bell";

function useNav(newRequests: number): NavItem[] {
  const { unread, missed } = useComms();
  const { t } = useLocale();
  const renew = useSubscriptionAlert();
  return [
    { href: "/jobs", label: t("nav.techJobs"), icon: <BriefcaseBusiness />, badge: newRequests || undefined },
    { href: "/messages", label: t("nav.messages"), icon: <MessageCircle />, badge: unread + missed || undefined },
    { href: "/earnings", label: t("nav.earnings"), icon: <Wallet /> },
    { href: "/subscription", label: t("sub.title"), icon: <CreditCard />, badge: renew },
    { href: "/profile", label: t("nav.profile"), icon: <UserRound /> },
  ];
}

/** Page titles come from server pages in English; show them in the user's language. */
const TITLE_KEY: Record<string, TranslationKey> = { Jobs: "nav.techJobs", Messages: "nav.messages", Earnings: "nav.earnings", Profile: "nav.profile", Subscription: "sub.title" };

/** `name` may be left out on loading screens, before the profile is known. */
export function TechnicianShell({ name = "", title, children }: { name?: string; title: string; children: ReactNode }) {
  const { t } = useLocale();
  const { jobs } = useJobs();
  const nav = useNav(jobs.filter((j) => j.status === "pending").length);
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh border-r border-line md:block">
        <Sidebar
          header={<Logo suffix="Pro" />}
          sections={[{ items: nav }]}
          footer={
            <div className="flex items-center gap-2.5">
              <Avatar name={name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium">{name}</p>
                <p className="text-2xs text-ink-subtle">Verified technician</p>
              </div>
            </div>
          }
        />
      </aside>
      <div className="flex min-w-0 flex-col">
        <Topbar
          left={<span className="md:hidden"><Logo compact /></span>}
          title={TITLE_KEY[title] ? t(TITLE_KEY[title]) : title}
          right={
            <>
              <StatusPill />
              <NotificationBell />
              <LanguageSwitch />
            </>
          }
        />
        <main className="min-w-0 flex-1 overflow-x-clip px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 md:pb-10 md:pt-6"><div className="mx-auto max-w-6xl"><SubscriptionBanner /></div>{children}</main>
      </div>
      <BottomNavigation items={nav} />
      <IncomingRequestPrompt />
    </div>
  );
}
