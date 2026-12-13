"use client";

import { EmptyState, Select, TechnicianCard } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { SearchX } from "lucide-react";
import type { RankedTechnician } from "@/lib/discovery";

type Props = {
  results: RankedTechnician[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
  onReset?: () => void;
};

export function ResultsList({ results, selectedId, onSelect, onHover, onReset }: Props) {
  const { t } = useLocale();
  if (!results.length) {
    return (
      <EmptyState
        icon={<SearchX />}
        title={t("empty.noTechs")}
        description={t("empty.noTechsHint")}
        action={onReset && <button type="button" onClick={onReset} className="text-sm font-medium text-brand enabled:hover:underline disabled:cursor-not-allowed disabled:opacity-50">{t("map.resetFilters")}</button>}
      />
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {results.map(({ technician, distanceKm }) => (
        <li key={technician.id}>
          <TechnicianCard
            technician={technician}
            distanceKm={distanceKm}
            selected={selectedId === technician.id}
            onSelect={() => onSelect(technician.id)}
            onHover={onHover ? (h) => onHover(h ? technician.id : null) : undefined}
          />
        </li>
      ))}
    </ul>
  );
}

export function ResultsHeader({ count, radiusKm, sort, onSort }: { count: number; radiusKm: number; sort: "distance" | "rating"; onSort: (s: "distance" | "rating") => void }) {
  const { t } = useLocale();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-ink">{t("search.nearby")}</h2>
        <p className="text-xs text-ink-muted tabular">{t("search.results", { n: count, r: radiusKm })}</p>
      </div>
      <Select
        aria-label="Sort"
        size="sm"
        wrapperClassName="shrink-0"
        className="w-auto"
        value={sort}
        onChange={(e) => onSort(e.target.value as "distance" | "rating")}
      >
        <option value="distance">{t("sort.distance")}</option>
        <option value="rating">{t("sort.rating")}</option>
      </Select>
    </div>
  );
}
