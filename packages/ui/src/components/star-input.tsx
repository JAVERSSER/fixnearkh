"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { cn } from "../lib/cn";

/**
 * Tap 1–5 stars. Arrow keys work too (it's a radio group).
 * `labels` (5 strings, 1★ first) are read out and shown under the stars.
 */
export function StarInput({
  value,
  onChange,
  labels,
  disabled,
  className,
  "aria-label": ariaLabel = "Rating",
}: {
  value: number;
  onChange: (stars: number) => void;
  labels?: string[];
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className={cn("flex flex-col items-center gap-1.5", className)}>
      <div role="radiogroup" aria-label={ariaLabel} className="flex items-center gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={labels?.[n - 1] ? `${n} – ${labels[n - 1]}` : `${n}`}
            tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
            disabled={disabled}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); onChange(Math.min(5, (value || 0) + 1)); }
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); onChange(Math.max(1, (value || 2) - 1)); }
            }}
            className="rounded-lg p-1 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60"
          >
            <Star className={cn("size-9 transition-colors", n <= shown ? "fill-[#e8a317] text-[#e8a317]" : "text-line-strong fill-transparent")} aria-hidden />
          </button>
        ))}
      </div>
      {labels && <p className="h-5 text-sm font-medium text-ink-muted" aria-live="polite">{shown ? labels[shown - 1] : ""}</p>}
    </div>
  );
}

/** Read-only row of 5 stars, e.g. "the customer gave 4★". */
export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cn("size-3.5", n <= Math.round(value) ? "fill-[#e8a317] text-[#e8a317]" : "fill-transparent text-line-strong")} aria-hidden />
      ))}
    </span>
  );
}
