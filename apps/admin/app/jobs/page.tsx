import { AlertTriangle, BriefcaseBusiness, CheckCircle2, Clock, Inbox, XCircle } from "lucide-react";
import { Card, StatCard } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecentJobsTable } from "@/components/recent-jobs-table";
import { getAllJobs } from "@/lib/modules";

export const metadata = { title: "Jobs" };

export default async function JobsPage() {
  const { jobs, technicianLive, totals: t } = await getAllJobs();
  return (
    <ModulePage title="Jobs" description="Every service request and where it stands · live from Supabase. Jobs under way show the technician's status and live GPS, updating by itself.">
      <section aria-label="Summary" className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="All jobs" value={t.total} icon={<BriefcaseBusiness />} />
        <StatCard label="Pending" value={t.pending} icon={<Inbox />} tone="warning" />
        <StatCard label="In progress" value={t.active} icon={<Clock />} tone="brand" />
        <StatCard label="Completed" value={t.completed} icon={<CheckCircle2 />} />
        <StatCard label="Cancelled" value={t.cancelled} icon={<XCircle />} />
        <StatCard label="Disputed" value={t.disputed} icon={<AlertTriangle />} tone="danger" />
      </section>
      <Card className="min-w-0">
        <RecentJobsTable jobs={jobs} pageSize={15} technicianLive={technicianLive} categoryFilter />
      </Card>
    </ModulePage>
  );
}
