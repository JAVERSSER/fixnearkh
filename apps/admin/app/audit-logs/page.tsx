import { Card, CardHeader } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { AUDIT_GROUPS, getActivity, getAdminAudit } from "@/lib/modules";

export const metadata = { title: "Audit logs" };

export default async function AuditLogsPage() {
  const [{ rows }, admin] = await Promise.all([getActivity(), getAdminAudit()]);
  return (
    <ModulePage title="Audit logs" description="Who did what, newest first · live from Supabase (latest 500 of each)">
      <Card className="mb-5 min-w-0">
        <CardHeader title="Admin actions" description="Sign-ins and changes to admin access" />
        <RecordTable
          searchPlaceholder="Search admins or actions…"
          emptyTitle="No admin actions yet"
          pageSize={10}
          filters={[
            { label: "All", key: "group", values: null },
            ...AUDIT_GROUPS.filter((g) => admin.rows.some((r) => r.group === g)).map((g) => ({ label: g, key: "group", values: [g] })),
          ]}
          tagFilter={{ key: "actor", label: "Admin" }}
          columns={[
            { key: "when", header: "When", kind: "date" },
            { key: "actor", header: "Admin", kind: "strong" },
            { key: "action", header: "Action" },
            { key: "target", header: "Target" },
            { key: "detail", header: "Detail" },
          ]}
          rows={admin.rows}
        />
      </Card>
      <Card className="min-w-0">
        <CardHeader title="Marketplace activity" description="Requests, status changes and cancellations" />
        <RecordTable
          searchPlaceholder="Search people, jobs or actions…"
          emptyTitle="No activity yet"
          pageSize={20}
          filters={[
            { label: "All", key: "role", values: null },
            { label: "Customers", key: "role", values: ["Customer"] },
            { label: "Technicians", key: "role", values: ["Technician"] },
          ]}
          tagFilter={{ key: "category", label: "Category" }}
          columns={[
            { key: "when", header: "When", kind: "date" },
            { key: "actor", header: "Who", kind: "strong" },
            { key: "role", header: "Role" },
            { key: "action", header: "Action" },
            { key: "target", header: "Job" },
            { key: "category", header: "Category" },
            { key: "detail", header: "Detail" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
