import { MessagesScreen } from "@fixnear/comms";
import { TechnicianShell } from "@/components/technician-shell";
import { getCurrentTechnician } from "@/lib/data";

export const metadata = { title: "Messages" };

type Props = { searchParams: Promise<{ job?: string | string[] }> };

export default async function Page({ searchParams }: Props) {
  const [me, { job }] = await Promise.all([getCurrentTechnician(), searchParams]);

  return (
    <TechnicianShell name={me.name} title="Messages">
      <div className="-mx-4 -mt-4 flex h-[calc(100dvh-9rem-env(safe-area-inset-bottom))] flex-col sm:-mx-6 md:mx-auto md:mt-0 md:h-[calc(100dvh-7.5rem)] md:max-w-6xl">
        {/* Jobs aren't tied to customer accounts yet, so a job can't open its customer's chat. */}
        {job && <p role="status" className="shrink-0 bg-info-soft px-4 py-2 text-xs text-info md:mb-3 md:rounded-xl">This job isn&apos;t linked to a customer account yet. Customers who message you appear below.</p>}
        <div className="min-h-0 flex-1">
          <MessagesScreen profileBasePath="/customers/" signInHint="Use the account FixNear linked to your technician profile to answer customers." />
        </div>
      </div>
    </TechnicianShell>
  );
}
