import { CheckCircle2, Clock, UserPlus, XCircle } from "lucide-react";
import { StatCard } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { JoinRequests } from "@/components/join-requests";
import { getJoinRequests } from "@/lib/application-actions";

export const metadata = { title: "Join requests" };
export const dynamic = "force-dynamic";

export default async function JoinRequestsPage() {
  const { known, requests } = await getJoinRequests();
  const count = (s: string) => requests.filter((r) => r.status === s).length;
  return (
    <ModulePage
      title="Join requests"
      description="Technicians who created an account in the technician app. Call them, check their details, then approve — only approved technicians can use the app. Customers sign up free and need no approval."
    >
      <Stats>
        <StatCard label="Waiting for approval" value={count("pending")} icon={<Clock />} tone="warning" />
        <StatCard label="Approved" value={count("approved")} icon={<CheckCircle2 />} tone="brand" />
        <StatCard label="Rejected" value={count("rejected")} icon={<XCircle />} />
        <StatCard label="All requests" value={requests.length} icon={<UserPlus />} />
      </Stats>
      {known ? (
        <JoinRequests requests={requests} />
      ) : (
        <p className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
          Run supabase/migrations/0017_technician_applications.sql in Supabase to turn on technician sign-up.
        </p>
      )}
    </ModulePage>
  );
}
