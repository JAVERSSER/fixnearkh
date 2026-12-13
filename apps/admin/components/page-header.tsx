import type { ReactNode } from "react";
import { PreviewBadge } from "@fixnear/ui";

/** `preview` (default true) marks pages that still show design-preview data. */
export function PageHeader({ title, description, actions, preview = true }: { title: string; description?: string; actions?: ReactNode; preview?: boolean }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h1>
          {preview && <PreviewBadge />}
        </div>
        {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
      </div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
