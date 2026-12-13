"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useDragControls, useMotionValue, useTransform } from "motion/react";
import { cn } from "../lib/cn";

export type SheetSnap = "peek" | "half" | "full";

type Props = {
  header: ReactNode;
  children: ReactNode;
  snap?: SheetSnap;
  onSnapChange?: (s: SheetSnap) => void;
  /** Space reserved below the sheet (e.g. bottom navigation), px. */
  bottomOffset?: number;
  /** Gap kept above the sheet when fully open, px. */
  topGap?: number;
  peekHeight?: number;
  className?: string;
};

const HEADER_H = 64;

/**
 * Draggable mobile sheet with three snap points. Dragging starts only from
 * the handle/header so the list inside can scroll natively.
 */
export function TechnicianBottomSheet({ header, children, snap: snapProp, onSnapChange, bottomOffset = 64, topGap = 76, peekHeight = 132, className }: Props) {
  const [internal, setInternal] = useState<SheetSnap>("peek");
  const snap = snapProp ?? internal;
  const setSnap = (s: SheetSnap) => { setInternal(s); onSnapChange?.(s); };
  const [vh, setVh] = useState(0);
  const controls = useDragControls();
  const y = useMotionValue(10000);
  const sheetH = Math.max(0, vh - topGap - bottomOffset);
  const snaps: Record<SheetSnap, number> = { full: 0, half: Math.round(sheetH * 0.45), peek: Math.max(0, sheetH - peekHeight) };
  const listH = useTransform(y, (v) => Math.max(0, sheetH - v - HEADER_H));
  const first = useRef(true);

  useEffect(() => {
    const measure = () => setVh(window.innerHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (!vh) return;
    if (first.current) { y.set(snaps[snap]); first.current = false; return; }
    const c = animate(y, snaps[snap], { type: "spring", stiffness: 380, damping: 40 });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, vh]);

  const cycle = () => setSnap(snap === "peek" ? "half" : snap === "half" ? "full" : "peek");

  return (
    <motion.section
      aria-label="Nearby technicians"
      drag="y"
      dragListener={false}
      dragControls={controls}
      dragConstraints={{ top: snaps.full, bottom: snaps.peek }}
      dragElastic={0.06}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        const projected = y.get() + info.velocity.y * 0.18;
        const nearest = (Object.keys(snaps) as SheetSnap[]).reduce((a, b) => (Math.abs(snaps[b] - projected) < Math.abs(snaps[a] - projected) ? b : a));
        if (nearest === snap) animate(y, snaps[nearest], { type: "spring", stiffness: 380, damping: 40 });
        else setSnap(nearest);
      }}
      style={{ y, height: sheetH, bottom: `calc(${bottomOffset}px + env(safe-area-inset-bottom, 0px))`, visibility: vh ? "visible" : "hidden" }}
      className={cn("fixed inset-x-0 z-30 flex flex-col rounded-t-[20px] border-t border-line bg-surface shadow-[0_-8px_32px_-12px_rgb(15_61_46/0.25)] md:hidden", className)}
    >
      <div className="shrink-0 cursor-grab touch-none active:cursor-grabbing" style={{ height: HEADER_H }} onPointerDown={(e) => controls.start(e)}>
        <button type="button" onClick={cycle} aria-label={snap === "full" ? "Collapse list" : "Expand list"} className="mx-auto mt-2 block h-5 w-16">
          <span className="mx-auto block h-1 w-10 rounded-full bg-line-strong" />
        </button>
        <div className="px-4">{header}</div>
      </div>
      <motion.div style={{ height: listH }} className={cn("min-w-0 touch-pan-y overflow-x-hidden overscroll-contain px-4 pb-4", snap === "peek" ? "overflow-hidden" : "overflow-y-auto")}>
        {children}
      </motion.div>
    </motion.section>
  );
}
