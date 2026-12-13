import { AlertTriangle, BadgeCheck, CircleDollarSign, UserX } from "lucide-react";
import { SUBSCRIPTION_PRICE_USD, can, formatUsd } from "@fixnear/core";
import { Card, CardHeader, StatCard } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { DiscountPayouts, RecordSubscriptionPayment } from "@/components/subscriptions";
import { getCurrentAdmin } from "@/lib/data";
import { getSubscriptions } from "@/lib/modules";

export const metadata = { title: "Subscriptions" };

export default async function SubscriptionsPage() {
  const [admin, { rows, history, technicians, totals: t, abaCheckouts, abaEnabled, discountBalances }] = await Promise.all([getCurrentAdmin(), getSubscriptions()]);
  return (
    <ModulePage title="Subscriptions" description={`Technicians pay FixNear a flat ${formatUsd(SUBSCRIPTION_PRICE_USD)} a month and keep the full price of every job · live from Supabase`}>
      <Stats>
        <StatCard label="Active subscriptions" value={t.active} icon={<BadgeCheck />} tone="brand" />
        <StatCard label="Expiring within 7 days" value={t.expiring} icon={<AlertTriangle />} tone="warning" />
        <StatCard label="Expired or not subscribed" value={t.lapsed} icon={<UserX />} />
        <StatCard label="Collected this month" value={formatUsd(t.thisMonth)} hint={`${formatUsd(t.thisMonthOnline)} paid online with ABA`} icon={<CircleDollarSign />} />
      </Stats>
      <RecordSubscriptionPayment technicians={technicians} canRecord={can(admin.role, "finance.settle")} />
      {discountBalances && <DiscountPayouts balances={discountBalances} canSettle={can(admin.role, "finance.settle")} />}
      <Card className="mb-5 min-w-0">
        <CardHeader title="Technicians" />
        <RecordTable
          searchPlaceholder="Search technicians…"
          emptyTitle="No technicians yet"
          filters={[
            { label: "All", key: "state", values: null },
            { label: "Active", key: "state", values: ["Active"] },
            { label: "Expiring", key: "state", values: rows.map((r) => (r.state as { label: string }).label).filter((l) => l.startsWith("Expires")) },
            { label: "Expired", key: "state", values: ["Expired"] },
            { label: "Not subscribed", key: "state", values: ["Not subscribed"] },
          ]}
          tagFilter={{ key: "categories", label: "Category" }}
          columns={[
            { key: "technician", header: "Technician", kind: "strong" },
            { key: "district", header: "District" },
            { key: "categories", header: "Categories", kind: "tags" },
            { key: "verification", header: "Verification" },
            { key: "state", header: "Subscription", kind: "badge" },
            { key: "paidUntil", header: "Paid until", kind: "day" },
            { key: "payments", header: "Payments", kind: "number", align: "end" },
            { key: "totalPaid", header: "Total paid", kind: "usd", align: "end" },
            { key: "lastPaid", header: "Last payment", kind: "date" },
          ]}
          rows={rows}
        />
      </Card>
      <Card className="min-w-0">
        <CardHeader title="Payment history" description="Latest 200 payments, whether staff recorded them or the technician paid online with ABA. Each one is also in the audit log." />
        <RecordTable
          searchPlaceholder="Search payments…"
          emptyTitle="No payments recorded yet"
          filters={[
            { label: "All", key: "source", values: null },
            { label: "Paid online · ABA", key: "source", values: ["Paid online · ABA"] },
            { label: "Recorded by staff", key: "source", values: ["Recorded by staff"] },
          ]}
          tagFilter={{ key: "categories", label: "Category" }}
          columns={[
            { key: "when", header: "Recorded", kind: "date" },
            { key: "technician", header: "Technician", kind: "strong" },
            { key: "months", header: "Months", kind: "number", align: "end" },
            { key: "amount", header: "Amount", kind: "usd", align: "end" },
            { key: "discount", header: "Discount", kind: "usd", align: "end" },
            { key: "discountLabel", header: "Promotion / coupon" },
            { key: "method", header: "Method" },
            { key: "source", header: "Source", kind: "badge" },
            { key: "period", header: "Covers" },
            { key: "note", header: "Note" },
          ]}
          rows={history}
        />
      </Card>
      {abaEnabled && (
        <Card className="mt-5 min-w-0">
          <CardHeader
            title="ABA online payments"
            description="Every time a technician opens the ABA KHQR to pay. Paid ones are already in the payment history above; the ABA transaction ID and APV match the merchant statement in ABA PayWay."
          />
          <RecordTable
            searchPlaceholder="Search by technician or transaction ID…"
            emptyTitle="No online payments yet"
            filters={[
              { label: "All", key: "status", values: null },
              { label: "Paid", key: "status", values: ["Paid"] },
              { label: "Waiting", key: "status", values: ["Waiting for payment"] },
              { label: "Expired", key: "status", values: ["Expired"] },
              { label: "Failed", key: "status", values: ["Failed"] },
            ]}
            tagFilter={{ key: "categories", label: "Category" }}
            columns={[
              { key: "when", header: "Started", kind: "date" },
              { key: "technician", header: "Technician", kind: "strong" },
              { key: "months", header: "Months", kind: "number", align: "end" },
              { key: "amount", header: "Amount", kind: "usd", align: "end" },
              { key: "status", header: "Status", kind: "badge" },
              { key: "tranId", header: "ABA transaction ID" },
              { key: "apv", header: "APV" },
              { key: "paidAt", header: "Paid at", kind: "date" },
            ]}
            rows={abaCheckouts}
          />
        </Card>
      )}
    </ModulePage>
  );
}
