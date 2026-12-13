import { JobsBoard } from "@/components/jobs/jobs-board";
import type { BoardTab } from "@/components/jobs/jobs-provider";
import { TechnicianShell } from "@/components/technician-shell";
import { getCurrentTechnician } from "@/lib/data";

export const metadata = { title: "Jobs" };

// jobs-provider is a client module, so its BOARD_TABS can't be read here.
// Old tab names (accepted, active, completed, cancelled) still work in links.
// "completed" stays History filtered to confirmed jobs; "done" is the waiting-for-customer tab.
const TAB_ALIASES: Record<string, { tab: BoardTab; history?: "done" | "cancelled" }> = {
  incoming: { tab: "incoming" },
  mine: { tab: "mine" },
  accepted: { tab: "mine" },
  active: { tab: "mine" },
  done: { tab: "done" },
  awaiting: { tab: "done" },
  history: { tab: "history" },
  completed: { tab: "history", history: "done" },
  cancelled: { tab: "history", history: "cancelled" },
};

/** `/jobs?tab=cancelled` opens History filtered to cancelled; anything unknown opens New. */
export default async function JobsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const target = tab ? TAB_ALIASES[tab] : undefined;
  const me = await getCurrentTechnician();
  return (
    <TechnicianShell name={me.name} title="Jobs">
      <JobsBoard initialTab={target?.tab} initialHistory={target?.history} />
    </TechnicianShell>
  );
}
