"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Trophy } from "lucide-react";
import { REWARD_TOP_N_MAX, REWARD_TOP_N_MIN, REWARD_TOP_N_PRESETS } from "@fixnear/core";
import { Button, Card, Chip, Input, useToast } from "@fixnear/ui";
import { setRewardTopN } from "@/lib/reward-actions";

/**
 * "How many technicians get a reward?" Quick picks (top 3 / 5 / 10) or any
 * number 1–50. Applies from this month on; finished months keep theirs.
 * Read-only for admins without settings.manage, and for finished months.
 */
export function RewardCount({ value, editable, note }: { value: number; editable: boolean; note: string }) {
  const router = useRouter();
  const toast = useToast();
  const [topN, setTopN] = useState(value);
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(topN) && topN >= REWARD_TOP_N_MIN && topN <= REWARD_TOP_N_MAX;
  const changed = topN !== value;

  async function save() {
    setBusy(true);
    const r = await setRewardTopN(topN);
    setBusy(false);
    toast(r.ok ? { tone: "success", title: r.message } : { tone: "error", title: "Couldn't save", description: r.error });
    if (r.ok) router.refresh();
  }

  return (
    <Card className="mb-5 flex flex-col gap-3 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-mint-soft text-brand"><Trophy className="size-5" /></span>
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Reward the top {value} technician{value === 1 ? "" : "s"}</h2>
          <p className="mt-0.5 text-xs text-ink-muted">{note}</p>
        </div>
      </div>
      {editable && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (valid && changed) void save(); }}>
          <div className="flex gap-1.5" role="group" aria-label="Quick picks">
            {REWARD_TOP_N_PRESETS.map((n) => (
              <Chip key={n} active={topN === n} onClick={() => setTopN(n)}>Top {n}</Chip>
            ))}
          </div>
          <Input
            wrapperClassName="w-24"
            aria-label="Number of winners"
            type="number"
            inputMode="numeric"
            min={REWARD_TOP_N_MIN}
            max={REWARD_TOP_N_MAX}
            step={1}
            value={Number.isNaN(topN) ? "" : topN}
            onChange={(e) => setTopN(e.target.valueAsNumber)}
            disabled={busy}
          />
          <Button type="submit" loading={busy} disabled={!valid || !changed} leftIcon={<Save className="size-4" />}>Save</Button>
          {!valid && <p role="alert" className="w-full text-xs text-danger">Choose between {REWARD_TOP_N_MIN} and {REWARD_TOP_N_MAX}.</p>}
        </form>
      )}
    </Card>
  );
}
