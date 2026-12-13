"use client";

import Link from "next/link";
import { QrCode } from "lucide-react";
import { SUBSCRIPTION_PRICE_USD, formatDate, formatDateTime, formatUsd, subscriptionState } from "@fixnear/core";
import { Card, CardHeader, StatusBadge, buttonClasses } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import type { AbaPayment, AbaPaymentStatus } from "@/lib/data";

const STATUS: Record<AbaPaymentStatus, { key: TranslationKey; tone: "success" | "warning" | "neutral" | "danger" }> = {
  paid: { key: "sub.abaPaid", tone: "success" },
  waiting: { key: "sub.abaWaiting", tone: "warning" },
  expired: { key: "sub.abaExpired", tone: "neutral" },
  failed: { key: "sub.abaFailed", tone: "danger" },
};

/** Earnings page: subscription status plus the technician's latest ABA PayWay payments. */
export function AbaPaymentsCard({ paidUntil, payments }: { paidUntil: string | null; payments: AbaPayment[] }) {
  const { t, locale } = useLocale();
  const { state } = subscriptionState(paidUntil);
  const statusLabel = state === "never" ? t("sub.statusNever") : state === "expired" ? t("sub.statusExpired") : t("sub.statusActive", { date: formatDate(paidUntil!, locale) });
  const tone = state === "active" ? "success" : state === "expiring" ? "warning" : "danger";
  const months = (n: number) => (n === 1 ? t("sub.month") : t("sub.months", { n: String(n) }));

  return (
    <Card>
      <CardHeader
        className="flex-col gap-2 sm:flex-row sm:gap-3"
        title={t("sub.abaTitle")}
        description={t("sub.abaDesc", { price: formatUsd(SUBSCRIPTION_PRICE_USD) })}
        action={<StatusBadge tone={tone}>{statusLabel}</StatusBadge>}
      />
      {payments.length === 0 ? (
        <p className="px-4 py-4 text-sm text-ink-muted sm:px-5">{t("sub.abaEmpty")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {payments.map((p) => {
            const s = STATUS[p.status];
            return (
              <li key={p.tranId} className="flex items-start gap-3 px-4 py-3 sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{months(p.months)} · ABA KHQR</p>
                  <p className="truncate text-2xs text-ink-subtle">
                    {formatDateTime(p.paidAt ?? p.createdAt, locale)} · {p.tranId}{p.apv ? ` · APV ${p.apv}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <p className="tabular text-[13px] font-semibold">{formatUsd(p.amount)}</p>
                  <StatusBadge tone={s.tone}>{t(s.key)}</StatusBadge>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3 sm:px-5">
        <Link href="/subscription" className={buttonClasses({ variant: state === "active" ? "outline" : "primary", size: "sm" })}>
          <QrCode className="size-4" aria-hidden />{state === "active" ? t("sub.manage") : t("sub.renew")}
        </Link>
      </div>
    </Card>
  );
}
