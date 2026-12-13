"use client";

import { createContext, useContext, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, CircleAlert } from "lucide-react";
import { SUBSCRIPTION_PRICE_USD, formatDate, formatUsd, subscriptionState } from "@fixnear/core";
import { buttonClasses, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

type Subscription = { known: boolean; paidUntil: string | null };
const Ctx = createContext<Subscription>({ known: false, paidUntil: null });

/** "!" when the technician should renew (expired, never paid or in the last 7 days); undefined when paid up or unknown. */
export function useSubscriptionAlert(): string | undefined {
  const { known, paidUntil } = useContext(Ctx);
  if (!known) return undefined;
  return subscriptionState(paidUntil).state === "active" ? undefined : "!";
}

/** The technician's subscription as loaded for this session. */
export function useSubscriptionInfo(): Subscription {
  return useContext(Ctx);
}

export function SubscriptionProvider({ value, children }: { value: Subscription; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Red when the technician can't accept jobs (expired or never paid), amber in
 * the last 7 days. Nothing when paid up. The database enforces the block (0014).
 */
export function SubscriptionBanner() {
  const { known, paidUntil } = useContext(Ctx);
  const { t, locale } = useLocale();
  const pathname = usePathname();
  if (!known || pathname === "/subscription") return null;
  const { state, daysLeft } = subscriptionState(paidUntil);
  if (state === "active") return null;

  const price = formatUsd(SUBSCRIPTION_PRICE_USD);
  const blocked = state === "expired" || state === "never";
  const title = state === "never" ? t("sub.neverTitle")
    : state === "expired" ? t("sub.expiredTitle")
    : daysLeft === 1 ? t("sub.expiringTitleOne") : t("sub.expiringTitle", { days: String(daysLeft) });
  const body = blocked ? t("sub.blockedBody", { price }) : t("sub.expiringBody", { price, date: formatDate(paidUntil!, locale) });

  return (
    <div
      role={blocked ? "alert" : "status"}
      className={cn("mb-4 flex gap-3 rounded-xl border px-4 py-3 sm:mb-5", blocked ? "border-danger/30 bg-danger-soft text-danger" : "border-warning/30 bg-warning-soft text-warning")}
    >
      {blocked ? <CircleAlert className="mt-0.5 size-5 shrink-0" /> : <AlertTriangle className="mt-0.5 size-5 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-xs text-ink-muted sm:text-[13px]">{body}</p>
      </div>
      <Link href="/subscription" className={cn(buttonClasses({ variant: blocked ? "danger" : "primary", size: "sm" }), "self-center")}>{t("sub.payNow")}</Link>
    </div>
  );
}
