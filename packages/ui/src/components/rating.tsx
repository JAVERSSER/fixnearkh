import { Star } from "lucide-react";
import { cn } from "../lib/cn";

export function Rating({ value, count, className, size = "sm" }: { value: number; count?: number; className?: string; size?: "sm" | "md" }) {
  return (
    <span className={cn("inline-flex items-center gap-1 tabular", size === "sm" ? "text-xs" : "text-sm", className)} aria-label={`Rated ${value.toFixed(1)} out of 5${count ? ` from ${count} reviews` : ""}`}>
      <Star className={cn("fill-[#e8a317] text-[#e8a317]", size === "sm" ? "size-3.5" : "size-4")} aria-hidden />
      <span className="font-semibold text-ink">{value.toFixed(1)}</span>
      {count !== undefined && <span className="text-ink-subtle">({count})</span>}
    </span>
  );
}
