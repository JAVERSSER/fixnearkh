import { BadgeCheck } from "lucide-react";
import { cn } from "../lib/cn";

export function VerifiedBadge({ label = "Verified", iconOnly, className }: { label?: string; iconOnly?: boolean; className?: string }) {
  if (iconOnly) return <BadgeCheck className={cn("size-4 shrink-0 fill-brand text-white", className)} aria-label={label} />;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full bg-mint-soft px-2 py-0.5 text-2xs font-semibold text-brand", className)}>
      <BadgeCheck className="size-3.5 fill-brand text-white" aria-hidden />
      {label}
    </span>
  );
}
