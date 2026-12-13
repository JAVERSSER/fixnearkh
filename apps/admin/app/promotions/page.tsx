import { CalendarClock, Megaphone, PauseCircle, Sparkles } from "lucide-react";
import { formatUsd } from "@fixnear/core";
import { Card, CardHeader, StatCard } from "@fixnear/ui";
import { PromotionsManager } from "@/components/marketing";
import { ModulePage, Stats } from "@/components/module-page";
import { requirePermission } from "@/lib/data";
import { getPromotions, getRedemptions, usageById } from "@/lib/marketing";
import { RecordTable } from "@/components/record-table";

export const metadata = { title: "Promotions" };

export default async function Page() {
  await requirePermission("marketing.manage");
  const [promotions, redemptions] = await Promise.all([getPromotions(), getRedemptions("promotion")]);
  const given = redemptions.reduce((a, r) => a + r.discount, 0);
  const t = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" });
  const ended = (p: { ends_on: string | null }) => !!p.ends_on && p.ends_on < t;
  const live = promotions.filter((p) => p.active && !ended(p) && p.starts_on <= t).length;
  const scheduled = promotions.filter((p) => p.active && !ended(p) && p.starts_on > t).length;
  const paused = promotions.filter((p) => !p.active && !ended(p)).length;
  return (
    <ModulePage title="Promotions" description="Automatic discounts, no code needed: on customer jobs when the customer confirms the price, and on technicians' subscriptions month by month · live from Supabase">
      <Stats>
        <StatCard label="Live now" value={live} icon={<Sparkles />} tone="brand" />
        <StatCard label="Scheduled" value={scheduled} icon={<CalendarClock />} />
        <StatCard label="Paused" value={paused} icon={<PauseCircle />} tone="warning" />
        <StatCard label="All promotions" value={promotions.length} icon={<Megaphone />} />
      </Stats>
      <PromotionsManager promotions={promotions} usage={usageById(redemptions, "promotion_id")} />
      <Card className="mt-5 min-w-0">
        <CardHeader
          title="Discounts given"
          description={`${redemptions.length.toLocaleString("en-US")} discount${redemptions.length === 1 ? "" : "s"} used · ${formatUsd(given)} in total. On customer jobs the customer paid the technician less, so FixNear owes the technician the discount (Subscriptions → Discounts owed). On subscriptions it is simply money FixNear didn't charge.`}
        />
        <RecordTable
          searchPlaceholder="Search by job, technician or promotion…"
          emptyTitle="No discounts used yet"
          columns={[
            { key: "when", header: "Confirmed", kind: "date" },
            { key: "for", header: "For", kind: "badge" },
            { key: "job", header: "Job", kind: "strong" },
            { key: "technician", header: "Technician" },
            { key: "label", header: "Promotion" },
            { key: "price", header: "Price", kind: "usd", align: "end" },
            { key: "discount", header: "Discount", kind: "usd", align: "end" },
            { key: "paid", header: "Paid", kind: "usd", align: "end" },
          ]}
          filters={[
            { label: "All", key: "for", values: null },
            { label: "Customer jobs", key: "for", values: ["Customer job"] },
            { label: "Subscriptions", key: "for", values: ["Subscription"] },
          ]}
          rows={redemptions.map((r) => ({ id: r.id, for: r.audience === "customer" ? { label: "Customer job", tone: "info" as const } : { label: "Subscription", tone: "progress" as const }, when: r.created_at, job: r.jobCode, technician: r.technician, label: r.label, price: r.job_amount, discount: r.discount, paid: Math.round((r.job_amount - r.discount) * 100) / 100 }))}
        />
      </Card>
    </ModulePage>
  );
}
