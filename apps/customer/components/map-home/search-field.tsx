"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onOpenFilters?: () => void;
  filterCount?: number;
  floating?: boolean;
};

export function SearchField({ value, onChange, onOpenFilters, filterCount = 0, floating }: Props) {
  const { t } = useLocale();
  return (
    <div className={cn("flex h-12 items-center gap-1 rounded-xl border bg-surface pl-3.5 pr-1.5 focus-within:border-brand focus-within:ring-3 focus-within:ring-mint/60", floating ? "border-white shadow-float" : "border-line-strong")}>
      <Search className="size-[18px] shrink-0 text-ink-subtle" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("search.placeholder")}
        aria-label={t("search.placeholder")}
        enterKeyHint="search"
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" aria-label="Clear search" onClick={() => onChange("")} className="rounded-md p-1.5 text-ink-subtle hover:bg-sunken"><X className="size-4" /></button>
      )}
      {onOpenFilters && (
        <button type="button" aria-label="Filters" onClick={onOpenFilters} className="relative flex size-9 items-center justify-center rounded-[10px] border border-line text-ink hover:bg-sunken">
          <SlidersHorizontal className="size-4" />
          {filterCount > 0 && <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-white">{filterCount}</span>}
        </button>
      )}
    </div>
  );
}
