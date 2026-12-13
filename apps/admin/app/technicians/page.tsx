import Link from "next/link";
import { BadgeCheck, IdCard, UserPlus } from "lucide-react";
import { Card, CardHeader, buttonClasses } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { TechnicianMap } from "@/components/technician-map";
import { getTechnicians } from "@/lib/modules";

export const metadata = { title: "Technician map" };

export default async function TechniciansPage() {
  const { totals, locationUpdates, locationHistoryEnabled, mapPoints } = await getTechnicians();
  return (
    <ModulePage
      title="Technician map"
      description="Where every technician is, as customers see them · live from Supabase"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/technician-info" className={buttonClasses({ size: "sm", variant: "outline" })}><IdCard className="size-4" /> Technician info</Link>
          <Link href="/join-requests" className={buttonClasses({ size: "sm" })}><UserPlus className="size-4" /> Join requests</Link>
          <Link href="/verification" className={buttonClasses({ size: "sm", variant: "outline" })}><BadgeCheck className="size-4" /> Review applications</Link>
        </div>
      }
    >
      <TechnicianMap points={mapPoints} full categoryFilter />
      {locationHistoryEnabled && (
        <Card className="mt-5 min-w-0">
          <CardHeader
            title="Recent location updates"
            description={`Technicians move their own pin in the technician app (Profile → Location on the map). ${totals.movedThisWeek} moved in the last 7 days. Moves of 20 km or more are highlighted.`}
          />
          <RecordTable
            searchPlaceholder="Search technicians…"
            emptyTitle="No technician has moved their pin yet"
            columns={[
              { key: "when", header: "Updated", kind: "date" },
              { key: "technician", header: "Technician", kind: "strong" },
              { key: "from", header: "From", kind: "map" },
              { key: "to", header: "To", kind: "map" },
              { key: "distance", header: "Moved", kind: "badge", align: "end" },
            ]}
            rows={locationUpdates}
          />
        </Card>
      )}
    </ModulePage>
  );
}
