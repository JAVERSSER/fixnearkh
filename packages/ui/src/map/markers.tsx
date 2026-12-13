"use client";

import type { WorkStatus } from "@fixnear/core";
import { Star } from "lucide-react";
import { cn } from "../lib/cn";
import { Avatar } from "../components/avatar";

type Props = {
  name: string;
  /** Omit to show just the avatar (e.g. tracking a booked technician). */
  rating?: number;
  status: WorkStatus;
  selected?: boolean;
  highlighted?: boolean;
  /** Showing the technician's live GPS position: adds a pulsing "live" dot. */
  live?: boolean;
  onClick?: () => void;
};

/** Pill marker: avatar + rating. Unavailable technicians are muted. */
export function TechnicianMarker({ name, rating, status, selected, highlighted, live, onClick }: Props) {
  const muted = status === "offline" || status === "away";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name}${rating != null ? `, rated ${rating.toFixed(1)}` : ""}, ${status}${live ? ", live location" : ""}`}
      aria-pressed={selected}
      className={cn("group relative flex flex-col items-center transition-transform duration-150", (selected || highlighted) && "z-10 -translate-y-0.5 scale-110", muted && !selected && "opacity-70")}
    >
      <span
        className={cn(
          "flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs font-semibold shadow-float transition-colors",
          selected ? "border-brand-deep bg-brand-deep text-white" : "border-white bg-surface text-ink group-hover:bg-mint-soft",
        )}
      >
        <Avatar name={name} size="xs" status={status} className="[&>span:last-child]:ring-1" />
        {rating != null ? (
          <>
            <Star className={cn("size-3", selected ? "fill-mint text-mint" : "fill-[#e8a317] text-[#e8a317]")} aria-hidden />
            <span className="tabular">{rating.toFixed(1)}</span>
          </>
        ) : (
          <span className="max-w-24 truncate">{name.split(" ")[0]}</span>
        )}
        {live && (
          <span aria-hidden className="absolute -right-1 -top-1 flex size-3">
            <span className="absolute inset-0 animate-ping rounded-full bg-success/60" />
            <span className="relative size-3 rounded-full border-2 border-white bg-success" />
          </span>
        )}
      </span>
      <span aria-hidden className={cn("-mt-[5px] size-2.5 rotate-45 border-b border-r", selected ? "border-brand-deep bg-brand-deep" : "border-white bg-surface")} />
    </button>
  );
}

export function UserLocationMarker() {
  return (
    <span className="relative flex size-5 items-center justify-center" aria-label="Your location" role="img">
      <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand/40" />
      <span className="relative size-3.5 rounded-full border-[2.5px] border-white bg-brand shadow-float" />
    </span>
  );
}
