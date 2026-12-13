import { AlertTriangle, Clock, Hourglass, UserPlus } from "lucide-react";
import { StatCard } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { AttentionList, type AttentionSection } from "@/components/attention-list";
import { ATTENTION_LIMITS, getAttentionItems, type AttentionKind } from "@/lib/attention";

export const metadata = { title: "Needs attention" };
export const dynamic = "force-dynamic";

const SECTIONS: AttentionSection[] = [
  { kind: "dispute", title: "Disputes", description: "The customer didn't confirm the work. Call both sides." },
  { kind: "unaccepted", title: "Requests nobody accepted", description: `Waiting over ${ATTENTION_LIMITS.pendingMinutes} min. Find an online technician or call the customer.` },
  { kind: "stuck", title: "Jobs with no progress", description: `No status change for ${ATTENTION_LIMITS.stuckHours}h (${ATTENTION_LIMITS.confirmHours}h when waiting for the customer to confirm).` },
  { kind: "join_request", title: "Technicians waiting to join", description: `Join requests older than ${ATTENTION_LIMITS.joinRequestHours}h.` },
];

export default async function AttentionPage() {
  const { items, hidden, actionsReady } = await getAttentionItems();
  const count = (k: AttentionKind) => items.filter((i) => i.kind === k).length;

  return (
    <ModulePage
      title="Needs attention"
      description="Everything that needs an admin, most urgent first · live. Snooze an item to look again later, or mark it handled once you've dealt with it."
    >
      <Stats>
        <StatCard label="Disputes" value={count("dispute")} icon={<AlertTriangle />} tone="danger" />
        <StatCard label="Not accepted" value={count("unaccepted")} icon={<Hourglass />} tone="danger" />
        <StatCard label="No progress" value={count("stuck")} icon={<Clock />} tone="warning" />
        <StatCard label="Waiting to join" value={count("join_request")} icon={<UserPlus />} tone="warning" />
      </Stats>
      <AttentionList sections={SECTIONS} items={items} hidden={hidden} actionsReady={actionsReady} now={Date.now()} />
    </ModulePage>
  );
}
