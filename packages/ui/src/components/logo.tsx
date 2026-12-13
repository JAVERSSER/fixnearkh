import { cn } from "../lib/cn";

/** FixNear KH mark: a location pin whose head is a hex nut. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} aria-hidden>
      <rect width="32" height="32" rx="9" fill="#0F3D2E" />
      <path d="M16 26.5c-.4 0-.8-.2-1-.5l-5.6-7.7A8 8 0 1 1 22.6 18.3L17 26c-.2.3-.6.5-1 .5Z" fill="#176B46" />
      <path d="m16 8.6 4.6 2.7v5.3L16 19.3l-4.6-2.7v-5.3L16 8.6Z" fill="#B9F3D0" />
      <circle cx="16" cy="14" r="1.9" fill="#0F3D2E" />
    </svg>
  );
}

export function Logo({ suffix, className, compact }: { suffix?: string; className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <LogoMark />
      {!compact && (
        <span className="flex items-baseline gap-1.5 leading-none">
          <span className="text-[15px] font-semibold tracking-tight text-ink">
            FixNear<span className="text-brand"> KH</span>
          </span>
          {suffix && <span className="rounded-md bg-sunken px-1.5 py-0.5 text-2xs font-medium text-ink-muted">{suffix}</span>}
        </span>
      )}
    </span>
  );
}
