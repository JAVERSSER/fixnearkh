"use client";

import { cn } from "../lib/cn";
import { useLocale } from "./locale-provider";

export function LanguageSwitch({ className }: { className?: string }) {
  const { locale, setLocale } = useLocale();
  return (
    <div role="group" aria-label="Language" className={cn("inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs font-medium", className)}>
      {(["en", "km"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          className={cn(
            "rounded-md px-2.5 py-1 transition-colors",
            locale === l ? "bg-brand-deep text-white" : "text-ink-muted hover:text-ink",
          )}
        >
          {l === "en" ? "EN" : "ខ្មែរ"}
        </button>
      ))}
    </div>
  );
}
