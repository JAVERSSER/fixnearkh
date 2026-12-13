import { cn } from "../lib/cn";
import type { WorkStatus } from "@fixnear/core";

const tints = ["bg-mint text-brand-deep", "bg-[#dbe8f3] text-[#24486b]", "bg-[#f3e6d2] text-[#6b4a17]", "bg-[#e6e0f3] text-[#43306b]", "bg-[#dcefe9] text-[#1f5547]"];
const statusColor: Record<WorkStatus, string> = { online: "bg-online", busy: "bg-busy", away: "bg-away", offline: "bg-offline" };
const sizes = { "2xs": "size-4 text-[7px]", xs: "size-6 text-[10px]", sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-lg", xl: "size-20 text-2xl" };

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}
function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function Avatar({ name, src, size = "md", status, className }: { name: string; src?: string; size?: keyof typeof sizes; status?: WorkStatus; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-fit w-fit shrink-0 self-start", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={cn("rounded-full object-cover", sizes[size])} />
      ) : (
        <span aria-hidden className={cn("inline-flex items-center justify-center rounded-full font-semibold", sizes[size], tints[hash(name) % tints.length])}>
          {initials(name)}
        </span>
      )}
      {status && <span className={cn("absolute bottom-0 right-0 size-[28%] min-h-2 min-w-2 rounded-full ring-2 ring-surface", statusColor[status])} />}
    </span>
  );
}
