"use client";

import { formatDistance, formatUsd, getCategory, type Technician } from "@fixnear/core";
import { ChevronRight, Clock } from "lucide-react";
import { cn } from "../lib/cn";
import { useLocale } from "../i18n/locale-provider";
import { Avatar } from "./avatar";
import { Rating } from "./rating";
import { VerifiedBadge } from "./verified-badge";

const statusText = { online: "text-online", busy: "text-busy", away: "text-away", offline: "text-ink-subtle" } as const;

type Props = {
  technician: Technician;
  distanceKm: number;
  selected?: boolean;
  onSelect?: () => void;
  onHover?: (hovering: boolean) => void;
  className?: string;
};

/** Compact, scannable discovery card. Whole card is one button. */
export function TechnicianCard({ technician: t, distanceKm, selected, onSelect, onHover, className }: Props) {
  const { locale, t: tr } = useLocale();
  const cat = getCategory(t.categories[0]!);
  const name = locale === "km" && t.nameKm ? t.nameKm : t.name;
  return (
    <button
      type="button"
      onClick={onSelect}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      aria-pressed={selected}
      className={cn(
        "group flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left transition-[border-color,box-shadow,background-color]",
        selected ? "border-brand shadow-[0_0_0_3px_var(--color-mint)]" : "border-line hover:border-line-strong hover:shadow-card",
        className,
      )}
    >
      <Avatar name={t.name} src={t.photoUrl} size="lg" status={t.workStatus} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-semibold text-ink">{name}</span>
          {t.verified && <VerifiedBadge iconOnly label={tr("tech.verified")} />}
        </div>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          {locale === "km" ? cat.km : cat.en} · {tr("tech.yearsExp", { n: t.yearsExperience })}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <Rating value={t.rating} count={t.reviewCount} />
          <span className="tabular text-ink-muted">{formatDistance(distanceKm)}</span>
          <span className={cn("inline-flex items-center gap-1 font-medium", statusText[t.workStatus])}>
            <Clock className="size-3" aria-hidden />
            {tr(`status.${t.workStatus}`)}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 self-stretch">
        <span className="whitespace-nowrap text-xs font-semibold text-brand-deep">
          {t.startingPrice !== null ? tr("tech.from", { p: formatUsd(t.startingPrice) }) : <span className="font-medium text-ink-subtle">{tr("tech.quote")}</span>}
        </span>
        <ChevronRight className="mt-auto size-4 text-ink-subtle transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
    </button>
  );
}
