import { MessagesLoading } from "@fixnear/comms";
import { CustomerShell } from "@/components/customer-shell";

/** Shown at once when Messages is opened, while the page renders on the server. */
export default function Loading() {
  return (
    <CustomerShell fullBleed>
      <div className="mx-auto h-full max-w-6xl pb-[calc(4rem+env(safe-area-inset-bottom))] md:px-6 md:py-6">
        <MessagesLoading />
      </div>
    </CustomerShell>
  );
}
