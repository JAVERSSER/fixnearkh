import { MessagesScreen } from "@fixnear/comms";
import { CustomerShell } from "@/components/customer-shell";

export const metadata = { title: "Messages" };

type Props = { searchParams: Promise<{ with?: string | string[] }> };

export default async function MessagesPage({ searchParams }: Props) {
  const withParam = (await searchParams).with;
  const technicianId = Array.isArray(withParam) ? withParam[0] : withParam;

  return (
    <CustomerShell fullBleed>
      <div className="mx-auto h-full max-w-6xl pb-[calc(4rem+env(safe-area-inset-bottom))] md:px-6 md:py-6">
        <MessagesScreen openTechnicianId={technicianId} profileBasePath="/technicians/" signInHint="Chat, send voice messages and call technicians. Browsing and requests work without an account." />
      </div>
    </CustomerShell>
  );
}
