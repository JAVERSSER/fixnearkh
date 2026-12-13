"use client";

import { Check } from "lucide-react";
import { cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { RADIUS_OPTIONS, type DiscoveryFilters } from "@/lib/discovery";

type Props = { filters: DiscoveryFilters; onChange: (patch: Partial<DiscoveryFilters>) => void };

function Segmented<T extends string | number | null>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-xs font-medium text-ink-muted">{label}</legend>
      <div className="grid gap-1 rounded-[10px] bg-sunken p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn("h-8 rounded-md text-xs font-medium tabular transition-colors", value === o.value ? "bg-surface text-ink shadow-xs" : "text-ink-muted enabled:hover:text-ink")}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** On/off switch. The whole row is the control, so tapping the label text works too. */
function Toggle({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group flex w-full items-center justify-between gap-3 rounded-lg px-1 py-1.5 text-left text-[13px] text-ink transition-colors enabled:hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={cn("font-medium", checked ? "text-ink" : "text-ink-muted")}>{label}</span>
      <span
        aria-hidden
        className={cn(
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors",
          checked ? "border-brand bg-brand" : "border-line-strong bg-line-strong/70 group-enabled:group-hover:bg-line-strong",
        )}
      >
        <span
          className={cn(
            "absolute left-0.5 top-1/2 flex size-[18px] -translate-y-1/2 items-center justify-center rounded-full bg-white shadow-xs transition-transform",
            checked ? "translate-x-4" : "translate-x-0",
          )}
        >
          {checked && <Check className="size-3 text-brand" strokeWidth={3} />}
        </span>
      </span>
    </button>
  );
}

export function FilterControls({ filters, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div className="flex flex-col gap-4">
      <Segmented label={t("filter.radius")} value={filters.radiusKm} onChange={(radiusKm) => onChange({ radiusKm })} options={RADIUS_OPTIONS.map((r) => ({ value: r, label: `${r} km` }))} />
      <Segmented label={t("filter.rating")} value={filters.minRating} onChange={(minRating) => onChange({ minRating })} options={[{ value: 0, label: t("filter.any") }, { value: 4, label: "4.0+" }, { value: 4.5, label: "4.5+" }, { value: 4.8, label: "4.8+" }]} />
      <Segmented label={t("filter.maxPrice")} value={filters.maxPrice} onChange={(maxPrice) => onChange({ maxPrice })} options={[{ value: null, label: t("filter.any") }, { value: 5, label: "≤ $5" }, { value: 10, label: "≤ $10" }, { value: 15, label: "≤ $15" }]} />
      <div className="-mx-1 flex flex-col">
        <Toggle label={t("filter.availableOnly")} checked={filters.availableOnly} onChange={(availableOnly) => onChange({ availableOnly })} />
        <Toggle label={t("filter.verifiedOnly")} checked={filters.verifiedOnly} onChange={(verifiedOnly) => onChange({ verifiedOnly })} />
      </div>
    </div>
  );
}
