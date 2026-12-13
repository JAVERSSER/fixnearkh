"use client";

import { Trophy } from "lucide-react";
import { REWARD_MIN_RATINGS, monthLabel, type LeaderboardEntry } from "@fixnear/core";
import { Avatar, Card, CardHeader, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

const MEDAL = ["bg-[#f5c542] text-[#5c4500]", "bg-[#cfd6dc] text-[#37444f]", "bg-[#d99a6c] text-[#4d2a10]"];
/** Winners after #3 (when the admin rewards the top 5, 10, …). */
const WINNER = "bg-mint text-brand-deep";

/** This month's top technicians by customer stars, and where the signed-in technician stands. */
/** `topN`: how many get a reward this month, set by an admin. */
export function TopTechniciansCard({ month, topN, entries, meId }: { month: string; topN: number; entries: LeaderboardEntry[]; meId: string }) {
  const { t, locale } = useLocale();
  const top = entries.filter((e) => e.rank != null && e.rank <= topN);
  const me = entries.find((e) => e.technicianId === meId);

  return (
    <Card>
      <CardHeader
        title={t("top.title", { month: monthLabel(month, locale) })}
        description={t("top.body", { n: REWARD_MIN_RATINGS, top: topN })}
      />
      <div className="border-t border-line px-4 py-3 sm:px-5">
        {top.length === 0 ? (
          <p className="text-sm text-ink-muted">{t("top.empty")}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {top.map((e) => (
              <li key={e.technicianId} className={cn("flex items-center gap-3 rounded-xl px-2 py-1.5", e.technicianId === meId && "bg-mint-soft")}>
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold", MEDAL[e.rank! - 1] ?? WINNER)}>{e.rank}</span>
                <Avatar name={e.name} src={e.photoUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.name}{e.technicianId === meId && <span className="ml-1.5 text-xs font-normal text-brand">({t("top.you")})</span>}</p>
                  <p className="text-2xs text-ink-subtle">{e.district} · {t("top.ratings", { n: e.ratings })}</p>
                </div>
                <span className="tabular text-sm font-semibold">{e.avgRating.toFixed(2)} ★</span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
          <Trophy className="size-3.5 shrink-0 text-[#e8a317]" />
          {me?.rank != null
            ? t("top.yourRank", { rank: me.rank, avg: me.avgRating.toFixed(2), n: me.ratings })
            : t("top.needMore", { have: me?.ratings ?? 0, n: REWARD_MIN_RATINGS, left: REWARD_MIN_RATINGS - (me?.ratings ?? 0) })}
        </p>
      </div>
    </Card>
  );
}
