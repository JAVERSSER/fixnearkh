import { CircleDollarSign, Users, UserX } from "lucide-react";
import { formatUsd } from "@fixnear/core";
import { Card, StatCard } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { getCustomers } from "@/lib/modules";

export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const { rows, totals } = await getCustomers();
  return (
    <ModulePage title="Customers" description="Everyone who has sent a service request · live from Supabase">
      <Stats>
        <StatCard label="Customers" value={totals.customers.toLocaleString("en-US")} icon={<Users />} />
        <StatCard label="No spend yet" value={totals.noSpend.toLocaleString("en-US")} icon={<UserX />} hint="No completed job so far" />
        <StatCard label="Total spend" value={formatUsd(totals.spend)} icon={<CircleDollarSign />} tone="brand" hint="Completed jobs, paid in cash" />
      </Stats>
      <Card className="min-w-0">
        <RecordTable
          searchPlaceholder="Search customers…"
          emptyTitle="No customers yet"
          filters={[{ label: "All customers", key: "state", values: null }, { label: "No spend yet", key: "state", values: ["No spend yet"] }, { label: "Paying", key: "state", values: ["Paying"] }]}
          tagFilter={{ key: "categories", label: "Category" }}
          columns={[
            { key: "name", header: "Customer", kind: "strong" },
            { key: "categories", header: "Categories", kind: "tags" },
            { key: "requests", header: "Requests", kind: "number", align: "end" },
            { key: "open", header: "Open", kind: "number", align: "end" },
            { key: "completed", header: "Completed", kind: "number", align: "end" },
            { key: "cancelled", header: "Cancelled", kind: "number", align: "end" },
            { key: "spend", header: "Spend", kind: "usd", align: "end" },
            { key: "districts", header: "Districts", kind: "tags" },
            { key: "lastRequest", header: "Last request", kind: "date" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
