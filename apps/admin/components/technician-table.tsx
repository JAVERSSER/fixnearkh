import { RecordTable, type Row } from "@/components/record-table";

/** All technicians with status chips and a Category filter with counts. Used on Technicians and Technician information. */
export function TechnicianTable({ rows, pageSize }: { rows: Row[]; pageSize?: number }) {
  return (
    <RecordTable
      searchPlaceholder="Search technicians, districts, categories…"
      emptyTitle="No technicians match"
      pageSize={pageSize}
      filters={[
        { label: "All", key: "verification", values: null },
        { label: "Approved", key: "verification", values: ["Approved"] },
        { label: "Waiting", key: "verification", values: ["Submitted", "Under review", "More info required"] },
        { label: "Suspended", key: "verification", values: ["Suspended", "Rejected", "Expired"] },
      ]}
      tagFilter={{ key: "categories", label: "Category" }}
      columns={[
        { key: "name", header: "Technician", kind: "strong" },
        { key: "categories", header: "Categories", kind: "tags" },
        { key: "district", header: "District" },
        { key: "location", header: "Map location", kind: "map" },
        { key: "locationUpdated", header: "Location updated", kind: "date" },
        { key: "verification", header: "Verification", kind: "badge" },
        { key: "work", header: "Now", kind: "badge" },
        { key: "rating", header: "Rating", kind: "rating", align: "end" },
        { key: "reviews", header: "Reviews", kind: "number", align: "end" },
        { key: "requests", header: "Requests", kind: "number", align: "end" },
        { key: "completed", header: "Completed", kind: "number", align: "end" },
        { key: "value", header: "Service value", kind: "usd", align: "end" },
      ]}
      rows={rows}
    />
  );
}
