"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { cn } from "../lib/cn";

/** Locks body scroll, closes on Escape and returns focus when closed. */
function useOverlay(open: boolean, onClose: () => void, panel: React.RefObject<HTMLElement | null>) {
  // Keep the latest onClose in a ref so a new callback identity on every parent render
  // (e.g. while typing in a form) doesn't re-run the effect and steal focus.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusable = panel.current?.querySelector<HTMLElement>("[autofocus], input, select, textarea, button:not([data-close])");
    (focusable ?? panel.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (e.key === "Tab" && panel.current) {
        const els = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!els.length) return;
        const first = els[0]!, last = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, panel]);
}

const noop = () => () => {};
/** Renders nothing during SSR and hydration, then portals into <body>. */
function Portal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? createPortal(children, document.body) : null;
}

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Body content; leave empty (e.g. a plain confirm) to show only the header and footer. */
  children?: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
  /**
   * How the dialog can be closed. "any" (default): close button, Escape or a tap
   * outside. "button": only the close button. "none": it can't be closed.
   */
  closeOn?: "any" | "button" | "none";
};

/** Centred dialog on ≥sm; bottom sheet on phones. */
export function Modal({ open, onClose, title, description, children, footer, size = "md", closeOn = "any" }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const close = closeOn === "any" ? onClose : () => {};
  useOverlay(open, close, panel);
  const width = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl" }[size];
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 flex touch-pan-y items-end justify-center overflow-hidden overscroll-none sm:items-center sm:p-6">
            <motion.div className="absolute inset-0 bg-brand-deep/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close} />
            <motion.div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
              initial={{ y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
              className={cn("relative flex max-h-[92dvh] w-full min-w-0 flex-col overflow-hidden rounded-t-2xl bg-surface shadow-float focus:outline-none sm:rounded-2xl", width)}
            >
              <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold text-ink">{title}</h2>
                  {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
                </div>
                {closeOn !== "none" && <button data-close type="button" aria-label="Close" onClick={onClose} className="-mr-1 rounded-md p-1 text-ink-subtle hover:bg-sunken hover:text-ink"><X className="size-5" /></button>}
              </div>
              {children != null && children !== false && <div className="min-w-0 flex-1 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4 [&_fieldset]:min-w-0">{children}</div>}
              {footer && <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">{footer}</div>}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Portal>
  );
}

export function Drawer({ open, onClose, title, side = "left", children, className }: { open: boolean; onClose: () => void; title: string; side?: "left" | "right"; children: ReactNode; className?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useOverlay(open, onClose, panel);
  const x = side === "left" ? "-100%" : "100%";
  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 touch-pan-y overflow-hidden overscroll-none">
            <motion.div className="absolute inset-0 bg-brand-deep/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
            <motion.div
              ref={panel}
              role="dialog"
              aria-modal="true"
              aria-label={title}
              tabIndex={-1}
              initial={{ x }}
              animate={{ x: 0 }}
              exit={{ x }}
              transition={{ type: "spring", stiffness: 420, damping: 40 }}
              className={cn("absolute inset-y-0 flex w-[min(86vw,320px)] min-w-0 flex-col overflow-x-hidden bg-surface shadow-float focus:outline-none", side === "left" ? "left-0" : "right-0", className)}
            >
              {children}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Portal>
  );
}
