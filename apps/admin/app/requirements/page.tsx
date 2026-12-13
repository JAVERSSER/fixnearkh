import { Card } from "@fixnear/ui";
import { ModulePage } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { getRequirements } from "@/lib/modules";

export const metadata = { title: "Requirements" };

export default async function RequirementsPage() {
  const { rows, categories } = await getRequirements();
  return (
    <ModulePage preview title="Requirements" description="Documents a technician must upload before approval, by category. Reviewers check these in Verification.">
      <Card className="min-w-0">
        <RecordTable
          searchPlaceholder="Search documents…"
          tagFilter={{ key: "categories", label: "Category", matchAll: "All categories", all: categories }}
          columns={[
            { key: "name", header: "Document", kind: "strong" },
            { key: "rule", header: "Rule", kind: "badge" },
            { key: "categories", header: "Applies to", kind: "tags" },
            { key: "note", header: "Condition" },
          ]}
          rows={rows}
        />
      </Card>
    </ModulePage>
  );
}
