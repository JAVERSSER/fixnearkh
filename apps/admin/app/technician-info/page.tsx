import Link from "next/link";
import { BadgeCheck, Clock, MapPinned, Radio, UserPlus, Wrench } from "lucide-react";
import { Card, StatCard, buttonClasses } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { TechnicianTable } from "@/components/technician-table";
import { getTechnicians } from "@/lib/modules";

export const metadata = { title: "Technician info" };

export default async function TechnicianInfoPage() {
  const { rows, totals } = await getTechnicians();
  return (
    <ModulePage
      title="Technician info"
      description="Every technician's district, categories, verification, availability, rating and job history · live from Supabase. Filter by status and category to see how many technicians are in each."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/technicians" className={buttonClasses({ size: "sm", variant: "outline" })}><MapPinned className="size-4" /> Technician map</Link>
          <Link href="/join-requests" className={buttonClasses({ size: "sm" })}><UserPlus className="size-4" /> Join requests</Link>
        </div>
      }
    >
      <Stats>
        <StatCard label="Technicians" value={totals.total} icon={<Wrench />} />
        <StatCard label="Approved" value={totals.approved} icon={<BadgeCheck />} tone="brand" />
        <StatCard label="Open for work now" value={totals.online} icon={<Radio />} tone="brand" hint="Online or busy" />
        <StatCard label="Waiting for review" value={totals.waiting} icon={<Clock />} tone="warning" />
      </Stats>
      <Card className="min-w-0">
        <TechnicianTable rows={rows} pageSize={15} />
      </Card>
    </ModulePage>
  );
}
