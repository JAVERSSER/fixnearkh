"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Trophy } from "lucide-react";
import { REWARD_TOP_N_MAX, REWARD_TOP_N_MIN, REWARD_TOP_N_PRESETS, monthLabel } from "@fixnear/core";
import { Button, Card, Chip, Input, cn, useToast } from "@fixnear/ui";
import { setRewardTopN } from "@/lib/reward-actions";

export type RewardMonth = { month: string; topN: number };

/**
 * "How many technicians get a reward?" for this month, or next month in
 * advance. Quick picks (top 3 / 5 / 10) or any number 1–50.
 * Without `editable` (no settings.manage, a finished month, or migrations
 * not run) it only shows the number and `note`.
 */
export function RewardCount({ current, next, editable, note }: { current: RewardMonth; next?: RewardMonth; editable: boolean; note: string }) {
  const router = useRouter();
  const toast = useToast();
  const [which, setWhich] = useState<"current" | "next">("current");
  const target = which === "next" && next ? next : current;
  const [topN, setTopN] = useState(current.topN);
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(topN) && topN >= REWARD_TOP_N_MIN && topN <= REWARD_TOP_N_MAX;
  const changed = topN !== target.topN;

  function choose(w: "current" | "next") {
    setWhich(w);
    setTopN((w === "next" && next ? next : current).topN);
  }

  async function save() {
    setBusy(true);
    const r = await setRewardTopN(topN, target.month);
    setBusy(false);
    toast(r.ok ? { tone: "success", title: r.message } : { tone: "error", title: "Couldn't save", description: r.error });
    if (r.ok) router.refresh();
  }

  return (
    <Card className="mb-5 p-4 sm:p-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint-soft text-brand"><Trophy className="size-5" /></span>
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Reward the top {current.topN} technician{current.topN === 1 ? "" : "s"} in {monthLabel(current.month)}</h2>
            {next && <p className="mt-0.5 text-xs text-ink-muted">{monthLabel(next.month)}: top {next.topN}</p>}
            <p className="mt-0.5 text-xs text-ink-muted">{note}</p>
          </div>
        </div>

        {editable && (
          <div className="flex flex-col gap-2 lg:items-end">
            {next && (
              <div role="tablist" aria-label="Month to change" className="inline-flex self-start rounded-xl border border-line bg-surface p-1 lg:self-end">
                {(["current", "next"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="tab"
                    aria-selected={which === w}
                    disabled={busy}
                    onClick={() => choose(w)}
                    className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", which === w ? "bg-brand text-white" : "text-ink-muted hover:text-ink")}
                  >
                    {w === "current" ? "This month" : "Next month"} · {monthLabel(w === "current" ? current.month : next.month)}
                  </button>
                ))}
              </div>
            )}
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (valid && changed) void save(); }}>
              <div className="flex gap-1.5" role="group" aria-label="Quick picks">
                {REWARD_TOP_N_PRESETS.map((n) => (
                  <Chip key={n} active={topN === n} onClick={() => setTopN(n)}>Top {n}</Chip>
                ))}
              </div>
              <Input
                wrapperClassName="w-24"
                aria-label={`Number of winners in ${monthLabel(target.month)}`}
                type="number"
                inputMode="numeric"
                min={REWARD_TOP_N_MIN}
                max={REWARD_TOP_N_MAX}
                step={1}
                value={Number.isNaN(topN) ? "" : topN}
                onChange={(e) => setTopN(e.target.valueAsNumber)}
                disabled={busy}
              />
              <Button type="submit" loading={busy} disabled={!valid || !changed} leftIcon={<Save className="size-4" />}>
                Save for {which === "current" ? "this month" : "next month"}
              </Button>
              {!valid && <p role="alert" className="w-full text-xs text-danger">Choose between {REWARD_TOP_N_MIN} and {REWARD_TOP_N_MAX}.</p>}
            </form>
          </div>
        )}
      </div>
    </Card>
  );
}
