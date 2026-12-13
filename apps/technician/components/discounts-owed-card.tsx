"use client";

import { Banknote } from "lucide-react";
import { formatDate, formatUsd } from "@fixnear/core";
import { Card, CardHeader, StatusBadge } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import type { DiscountOwed } from "@/lib/data";

/**
 * Earnings page: customer discounts on this technician's jobs. The customer paid
 * them less, so FixNear owes the difference; they collect it at the office anytime.
 */
export function DiscountsOwedCard({ data }: { data: DiscountOwed }) {
  const { t, locale } = useLocale();
  if (data.items.length === 0) return null;
  return (
    <Card>
      <CardHeader
        title={data.owed > 0 ? t("owed.title", { amount: formatUsd(data.owed) }) : t("owed.titleShort")}
        description={data.owed > 0 ? t("owed.body", { n: String(data.owedJobs) }) : t("owed.none")}
        action={<Banknote className="size-5 text-brand" aria-hidden />}
      />
      {data.collected > 0 && <p className="px-4 pb-2 text-xs text-ink-muted sm:px-5">{t("owed.collected", { amount: formatUsd(data.collected) })}</p>}
      <ul className="divide-y divide-line border-t border-line">
        {data.items.slice(0, 20).map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{i.jobCode} <span className="font-normal text-ink-muted">· {i.label}</span></p>
              <p className="text-2xs text-ink-subtle">{formatDate(i.createdAt, locale)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="tabular text-sm font-semibold">{formatUsd(i.discount)}</span>
              <StatusBadge tone={i.paidOutAt ? "success" : "warning"}>{i.paidOutAt ? t("owed.paid") : t("owed.owed")}</StatusBadge>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
