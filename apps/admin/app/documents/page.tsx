import { Card } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { getDocuments } from "@/lib/modules";

export const metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const { rows } = await getDocuments();
  return (
    <ModulePage preview title="Documents" description="Identity and qualification files uploaded with verification applications. Open an application in Verification to view or decide on a file.">
      <Card className="min-w-0">
        <RecordTable
          searchPlaceholder="Search documents or technicians…"
          filters={[
            { label: "All", key: "status", values: null },
            { label: "Pending", key: "status", values: ["Pending"] },
            { label: "Accepted", key: "status", values: ["Accepted"] },
            { label: "Rejected", key: "status", values: ["Rejected"] },
          ]}
          tagFilter={{ key: "categories", label: "Category" }}
          columns={[
            { key: "technician", header: "Technician", kind: "strong" },
            { key: "categories", header: "Categories", kind: "tags" },
            { key: "requirement", header: "Requirement" },
            { key: "file", header: "File" },
            { key: "type", header: "Type" },
            { key: "status", header: "Status", kind: "badge" },
            { key: "uploaded", header: "Uploaded", kind: "date" },
            { key: "expires", header: "Expires", kind: "date" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
