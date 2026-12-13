"use client";

import { AlertTriangle, LocateFixed, Lock, Power } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { WORK_STATUS_META, type WorkStatus } from "@fixnear/core";
import { cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import { useWorkStatus } from "./work-status-provider";

const dot: Record<WorkStatus, string> = { online: "bg-online", busy: "bg-busy", away: "bg-away", offline: "bg-offline" };

function timeAgo(ts: number, t: ReturnType<typeof useLocale>["t"]) {
  const m = Math.round((Date.now() - ts) / 60_000);
  return m < 1 ? t("avail.justNow") : t("avail.minAgo", { n: m });
}

/** The big OPEN / CLOSE FOR WORK control (not currently shown; the top bar uses StatusPill). */
export function AvailabilityCard({ workingHours }: { workingHours: string }) {
  const { status, setStatus, verification, lastLocationAt, locationDenied, stale, refreshLocation, locating, sharing } = useWorkStatus();
  const { t, locale } = useLocale();
  const label = (s: WorkStatus) => (locale === "km" ? WORK_STATUS_META[s].labelKm : WORK_STATUS_META[s].label);
  const open = status !== "offline";
  const locked = verification !== "approved";

  return (
    <section aria-label={t("avail.title")} className={cn("relative overflow-hidden rounded-2xl border p-5 transition-colors sm:p-6", open ? "border-brand-deep bg-brand-deep text-white" : "border-line bg-surface")}>
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className={cn("text-xs font-medium uppercase tracking-wider", open ? "text-mint" : "text-ink-subtle")}>{t("avail.title")}</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{open ? (status === "online" ? t("avail.open") : `${t("avail.open")} · ${label(status)}`) : t("avail.closed")}</h2>
          <p className={cn("mt-1 text-sm", open ? "text-white/75" : "text-ink-muted")}>{locale === "km" ? WORK_STATUS_META[status].descriptionKm : WORK_STATUS_META[status].description}</p>
        </div>
        <WorkSwitch
          open={open}
          locked={locked}
          onChange={(next) => setStatus(next ? "online" : "offline")}
          ariaLabel={locked ? t("avail.locked") : undefined}
          onLabel={t("avail.close")}
          offLabel={t("avail.openAction")}
        />
      </div>

      {open && (
        <div className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-white/10 p-1" role="radiogroup" aria-label={t("avail.status")}>
          {(["online", "busy", "away"] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={status === s} disabled={locked} onClick={() => status !== s && setStatus(s)} className={cn("flex h-9 items-center justify-center gap-2 rounded-lg text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60", status === s ? "bg-white text-brand-deep" : "text-white/80 enabled:hover:bg-white/10")}>
              <span className={cn("size-2 rounded-full", dot[s])} />
              {label(s)}
            </button>
          ))}
        </div>
      )}

      <div className={cn("mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-xs", open ? "border-white/15 text-white/75" : "border-line text-ink-muted")}>
        <span>{t("avail.hours")} · {workingHours}</span>
        {open && !locationDenied && !stale && lastLocationAt && (
          <span className="inline-flex items-center gap-1.5"><LocateFixed className="size-3.5" /> {t("avail.located", { ago: timeAgo(lastLocationAt, t) })}</span>
        )}
        {open && sharing && (
          <span className="inline-flex items-center gap-1.5 font-medium"><span aria-hidden className="size-2 animate-pulse rounded-full bg-mint" />{t("avail.live")}</span>
        )}
        {open && (locationDenied || stale) && (
          <button type="button" onClick={refreshLocation} disabled={locating} aria-busy={locating || undefined} className="inline-flex items-center gap-1.5 rounded-md bg-warning-soft px-2 py-1 font-medium text-warning transition-opacity enabled:hover:bg-warning-soft/70 disabled:cursor-wait disabled:opacity-60">
            <AlertTriangle className={cn("size-3.5", locating && "animate-pulse")} />
            {locating ? t("avail.locating") : locationDenied ? t("avail.denied") : t("avail.stale")}
          </button>
        )}
        {locked && <span className="inline-flex items-center gap-1.5 text-warning"><Lock className="size-3.5" /> {t("avail.locked")}</span>}
      </div>
    </section>
  );
}

const SIZES = {
  lg: {
    knob: 40, pad: 8,
    track: "h-14 w-full sm:w-60 text-sm",
    knobCls: "size-10", icon: "size-5", labelInset: "5",
  },
  sm: {
    knob: 24, pad: 4,
    track: "h-8 w-[6.5rem] border text-xs sm:w-[7.5rem]",
    knobCls: "size-6", icon: "size-3.5", labelInset: "3",
  },
} as const;
const spring = { type: "spring", stiffness: 500, damping: 35 } as const;

type SwitchProps = {
  open: boolean;
  locked: boolean;
  onChange: (open: boolean) => void;
  onLabel: string;
  offLabel: string;
  ariaLabel?: string;
  title?: string;
  size?: keyof typeof SIZES;
  /** "dark" sits on the brand card; "light" sits on the plain top bar. */
  tone?: "dark" | "light";
  /** Optional content for the knob (defaults to a power icon). */
  knobContent?: React.ReactNode;
};

/**
 * Toggle switch whose knob can be tapped OR dragged (touch / mouse).
 * Drag past the middle and release to switch; otherwise it snaps back.
 */
function WorkSwitch({ open, locked, onChange, onLabel, offLabel, ariaLabel, title, size = "lg", tone = "dark", knobContent }: SwitchProps) {
  const S = SIZES[size];
  const trackRef = useRef<HTMLButtonElement>(null);
  const dragged = useRef(false);
  const [max, setMax] = useState(0);
  const x = useMotionValue(0);

  // Measure how far the knob can travel (track can be full-width on phones).
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const measure = () => setMax(Math.max(0, el.clientWidth - S.pad * 2 - S.knob));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [S.pad, S.knob]);

  // Keep the knob in the right place when status changes (tap, drag, or elsewhere).
  useEffect(() => {
    const controls = animate(x, open ? max : 0, spring);
    return () => controls.stop();
  }, [open, max, x]);

  const progress = useTransform(x, [0, Math.max(max, 1)], [0, 1]);
  const offOpacity = useTransform(progress, [0, 0.5], [1, 0]);
  const onOpacity = useTransform(progress, [0.5, 1], [0, 1]);
  const rotate = useTransform(progress, [0, 1], [0, 360]);
  const fill = useTransform(x, (v) => v + S.knob + S.pad); // mint trail behind the knob

  const dark = tone === "dark";
  const inset = S.labelInset === "5" ? { off: "right-5", on: "left-5" } : { off: "right-3", on: "left-3" };

  return (
    <button
      ref={trackRef}
      type="button"
      role="switch"
      aria-checked={open}
      aria-label={ariaLabel ?? (open ? onLabel : offLabel)}
      title={title}
      disabled={locked}
      onClick={() => {
        if (dragged.current) { dragged.current = false; return; } // a drag isn't a tap
        onChange(!open);
      }}
      className={cn(
        "relative shrink-0 select-none overflow-hidden rounded-full font-semibold transition-colors duration-300",
        S.track,
        dark
          ? open ? "bg-white/15" : "bg-sunken"
          : open ? "border-brand bg-mint-soft" : "border-line-strong bg-surface",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-mint",
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      {/* Mint trail that grows as the knob slides */}
      <motion.span aria-hidden style={{ width: fill, opacity: progress }} className={cn("absolute inset-y-0 left-0 rounded-full", dark ? "bg-mint/25" : "bg-mint/60")} />

      <motion.span aria-hidden style={{ opacity: offOpacity }} className={cn("pointer-events-none absolute inset-y-0 flex items-center", inset.off, dark ? "text-ink" : "text-ink-muted")}>{offLabel}</motion.span>
      <motion.span aria-hidden style={{ opacity: onOpacity }} className={cn("pointer-events-none absolute inset-y-0 flex items-center", inset.on, dark ? "text-white" : "text-brand-deep")}>{onLabel}</motion.span>

      <motion.span
        drag={locked ? false : "x"}
        dragConstraints={{ left: 0, right: max }}
        dragElastic={0.08}
        dragMomentum={false}
        onDragStart={() => { dragged.current = true; }}
        onDragEnd={() => {
          const next = x.get() > max / 2;
          if (next !== open) onChange(next);
          else animate(x, open ? max : 0, spring); // not far enough: snap back
          // Reset in case no click event follows the drag (e.g. released outside the track).
          setTimeout(() => { dragged.current = false; }, 0);
        }}
        whileTap={locked ? undefined : { scale: 0.92 }}
        style={{ x, left: S.pad, top: "50%", translateY: "-50%" }}
        className={cn(
          "absolute z-10 flex items-center justify-center rounded-full shadow-float transition-colors duration-300",
          S.knobCls,
          locked ? "" : "cursor-grab active:cursor-grabbing",
          open ? (dark ? "bg-mint text-brand-deep" : "bg-brand text-white") : (dark ? "bg-surface text-ink-muted" : "bg-sunken text-ink-muted"),
        )}
      >
        {knobContent ?? (
          <motion.span style={{ rotate }} className="flex">
            {locked ? <Lock className={S.icon} /> : <Power className={S.icon} />}
          </motion.span>
        )}
      </motion.span>
    </button>
  );
}

/** Compact draggable switch for the top bar. */
export function StatusPill() {
  const { status, setStatus, verification } = useWorkStatus();
  const { t, locale } = useLocale();
  const open = status !== "offline";
  const locked = verification !== "approved" && !open;
  const label = (s: WorkStatus) => (locale === "km" ? WORK_STATUS_META[s].labelKm : WORK_STATUS_META[s].label);
  return (
    <WorkSwitch
      size="sm"
      tone="light"
      open={open}
      locked={locked}
      onChange={(next) => setStatus(next ? "online" : "offline")}
      onLabel={label(open ? status : "online")}
      offLabel={label("offline")}
      ariaLabel={locked ? t("avail.locked") : open ? t("avail.close") : t("avail.openAction")}
      title={locked ? t("avail.locked") : undefined}
      knobContent={
        locked ? <Lock className="size-3" /> : <span className={cn("size-2 rounded-full ring-2 ring-white", dot[status], status === "online" && "animate-pulse")} />
      }
    />
  );
}
