import { Banknote, CheckCircle2, CircleDollarSign, Clock } from "lucide-react";
import { formatUsd } from "@fixnear/core";
import { Card, StatCard } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { COMMISSION_RATE } from "@/lib/analytics";
import { getTransactions } from "@/lib/modules";

export const metadata = { title: "Transactions" };

export default async function TransactionsPage() {
  const { rows, totals: t } = await getTransactions();
  return (
    <ModulePage title="Transactions" description={`Cash service payments recorded when technicians complete jobs · live from Supabase · commission estimated at ${COMMISSION_RATE}%`}>
      <Stats>
        <StatCard label="Completed payments" value={t.count} icon={<CheckCircle2 />} />
        <StatCard label="Service value" value={formatUsd(t.value)} icon={<CircleDollarSign />} tone="brand" />
        <StatCard label="Cash confirmed" value={`${t.cashConfirmed} of ${t.count}`} icon={<Banknote />} hint="Technician confirmed cash received" />
        <StatCard label="Awaiting customer" value={t.awaiting} icon={<Clock />} tone="warning" hint="Price sent, not confirmed yet" />
      </Stats>
      <Card className="min-w-0">
        <RecordTable
          searchPlaceholder="Search by job, customer or technician…"
          emptyTitle="No payments recorded yet"
          filters={[
            { label: "All", key: "status", values: null },
            { label: "Completed", key: "status", values: ["Completed"] },
            { label: "Awaiting confirmation", key: "status", values: ["Awaiting confirmation"] },
            { label: "Disputed", key: "status", values: ["Disputed"] },
          ]}
          tagFilter={{ key: "category", label: "Category" }}
          columns={[
            { key: "code", header: "Job", kind: "strong" },
            { key: "date", header: "Updated", kind: "date" },
            { key: "customer", header: "Customer" },
            { key: "technician", header: "Technician" },
            { key: "category", header: "Category" },
            { key: "status", header: "Status", kind: "badge" },
            { key: "value", header: "Value", kind: "usd", align: "end" },
            { key: "commission", header: "Commission", kind: "usd", align: "end" },
            { key: "cash", header: "Cash received", kind: "bool" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
