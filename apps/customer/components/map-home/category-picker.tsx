"use client";

import { DEFAULT_CATEGORIES, type CategorySlug } from "@fixnear/core";
import { CategoryIcon, Chip, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { LayoutGrid } from "lucide-react";

type Value = CategorySlug | "all";

/** Horizontal chip rail (mobile floating). */
export function CategoryRail({ value, onChange, className }: { value: Value; onChange: (v: Value) => void; className?: string }) {
  const { t, locale } = useLocale();
  return (
    <div className={cn("scrollbar-none flex gap-2 overflow-x-auto px-4 pb-1 [&_button]:shadow-xs", className)}>
      <Chip active={value === "all"} onClick={() => onChange("all")} icon={<LayoutGrid />}>{t("filter.all")}</Chip>
      {DEFAULT_CATEGORIES.map((c) => (
        <Chip key={c.slug} active={value === c.slug} onClick={() => onChange(c.slug)} icon={<CategoryIcon slug={c.slug} />}>
          {locale === "km" ? c.km : c.en}
        </Chip>
      ))}
    </div>
  );
}

/** Two-column tile grid (desktop sidebar). */
export function CategoryGrid({ value, onChange }: { value: Value; onChange: (v: Value) => void }) {
  const { locale } = useLocale();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {DEFAULT_CATEGORIES.map((c) => {
        const active = value === c.slug;
        return (
          <button
            key={c.slug}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? "all" : c.slug)}
            className={cn(
              "flex h-10 items-center gap-2 rounded-[10px] border px-2.5 text-left text-xs font-medium transition-colors",
              active ? "border-brand bg-mint-soft text-brand-deep" : "border-line bg-surface text-ink-muted hover:border-line-strong hover:text-ink",
            )}
          >
            <CategoryIcon slug={c.slug} className={cn("size-4 shrink-0", active ? "text-brand" : "text-ink-subtle")} />
            <span className="truncate">{locale === "km" ? c.km : c.en}</span>
          </button>
        );
      })}
    </div>
  );
}
