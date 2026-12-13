import type { ReactNode } from "react";
import { AlertTriangle, FlaskConical, Inbox } from "lucide-react";
import { cn } from "../lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-sunken text-ink-subtle [&_svg]:size-5">{icon ?? <Inbox />}</div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", description, onRetry, className }: { title?: string; description?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-danger-soft text-danger"><AlertTriangle className="size-5" /></div>
      <p className="text-sm font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-[10px] border border-line-strong bg-surface px-4 py-2 text-sm font-medium hover:bg-sunken">
          Try again
        </button>
      )}
    </div>
  );
}

/** Marks any surface that renders @fixnear/mock-data. */
export function PreviewBadge({ label = "Preview data", className }: { label?: string; className?: string }) {
  return (
    <span title="Fictional data for design preview — not connected to Supabase yet" className={cn("inline-flex items-center gap-1 rounded-full border border-dashed border-warning/40 bg-warning-soft px-2 py-0.5 text-2xs font-medium text-warning", className)}>
      <FlaskConical className="size-3" aria-hidden />
      {label}
    </span>
  );
}
