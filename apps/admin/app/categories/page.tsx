import { Card } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { DEMAND_PER_TECHNICIAN, getCategories } from "@/lib/modules";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const { rows } = await getCategories();
  return (
    <ModulePage title="Categories" description={`Service categories with technician coverage and demand · counts live from Supabase · "More demand than supply" means over ${DEMAND_PER_TECHNICIAN} requests in 30 days per approved technician`}>
      <Card className="min-w-0">
        <RecordTable
          searchPlaceholder="Search categories…"
          filters={[
            { label: "All", key: "coverage", values: null },
            { label: "Needs technicians", key: "coverage", values: ["No approved technician"] },
            { label: "Nobody online", key: "nobodyOnline", values: ["yes"] },
            { label: "More demand than supply", key: "overDemand", values: ["yes"] },
            { label: "No requests yet", key: "noRequests", values: ["yes"] },
          ]}
          columns={[
            { key: "name", header: "Category", kind: "strong" },
            { key: "km", header: "Khmer" },
            { key: "coverage", header: "Coverage", kind: "badge" },
            { key: "technicians", header: "Technicians", kind: "number", align: "end" },
            { key: "approved", header: "Approved", kind: "number", align: "end" },
            { key: "online", header: "Online now", kind: "number", align: "end" },
            { key: "recent", header: "Requests (30 days)", kind: "number", align: "end" },
            { key: "requests", header: "Requests (all time)", kind: "number", align: "end" },
            { key: "completed", header: "Completed", kind: "number", align: "end" },
            { key: "value", header: "Service value", kind: "usd", align: "end" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
