import { getCurrentTechnician, getMySubscription, getTechnicianJobs } from "@/lib/data";
import { JobsProvider } from "@/components/jobs/jobs-provider";
import { LiveJobs } from "@/components/jobs/live-jobs";
import { SubscriptionProvider } from "@/components/subscription-banner";
import { WorkStatusProvider } from "@/components/work-status-provider";

/**
 * Every page in this group belongs to the signed-in technician. Signed-out
 * visitors go to /sign-in; accounts not linked to a technician go to /not-linked.
 */
export default async function TechnicianLayout({ children }: { children: React.ReactNode }) {
  const [me, jobs, subscription] = await Promise.all([getCurrentTechnician(), getTechnicianJobs(), getMySubscription()]);
  return (
    <WorkStatusProvider verification={me.verificationStatus} initialStatus={me.workStatus}>
      <SubscriptionProvider value={subscription}>
      {/* key: switching accounts starts with a fresh board. */}
      <JobsProvider key={me.id} initial={jobs}>
        <LiveJobs technicianId={me.id} />
        {children}
      </JobsProvider>
      </SubscriptionProvider>
    </WorkStatusProvider>
  );
}
