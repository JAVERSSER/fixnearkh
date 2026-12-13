import { MessagesLoading } from "@fixnear/comms";
import { TechnicianShell } from "@/components/technician-shell";

/** Shown at once when Messages is opened, while the page renders on the server. */
export default function Loading() {
  return (
    <TechnicianShell title="Messages">
      <div className="-mx-4 -mt-4 flex h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] flex-col sm:-mx-6 md:mx-auto md:mt-0 md:h-[calc(100dvh-7.5rem)] md:max-w-6xl">
        <div className="min-h-0 flex-1"><MessagesLoading /></div>
      </div>
    </TechnicianShell>
  );
}
