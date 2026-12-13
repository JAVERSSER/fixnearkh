import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "../lib/cn";

/** Pass `onSelect` to make the card a toggle button; `selected` marks it as the active one. */
export function StatCard({ label, value, icon, delta, hint, tone = "default", className, selected, onSelect }: { label: string; value: ReactNode; icon?: ReactNode; delta?: number; hint?: string; tone?: "default" | "brand" | "warning" | "danger"; className?: string; selected?: boolean; onSelect?: () => void }) {
  const iconTone = { default: "bg-sunken text-ink-muted", brand: "bg-mint-soft text-brand", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger" }[tone];
  const Root = onSelect ? "button" : "div";
  return (
    <Root
      {...(onSelect ? { type: "button" as const, onClick: onSelect, "aria-pressed": !!selected } : {})}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 text-left shadow-card",
        onSelect && "cursor-pointer transition-colors hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
        selected && "border-brand ring-1 ring-brand",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">{label}</span>
        {icon && <span className={cn("flex size-7 items-center justify-center rounded-lg [&_svg]:size-3.5", iconTone)}>{icon}</span>}
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="tabular text-xl font-semibold tracking-tight text-ink sm:text-2xl">{value}</span>
        {delta !== undefined && (
          <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium tabular", delta >= 0 ? "text-success" : "text-danger")}>
            {delta >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      {hint && <p className="-mt-1.5 text-xs text-ink-subtle">{hint}</p>}
    </Root>
  );
}
