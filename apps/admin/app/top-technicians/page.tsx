import Link from "next/link";
import { Award, MessageSquareText, Star, ThumbsDown, Trophy } from "lucide-react";
import { REWARD_MIN_RATINGS, can, currentMonthKey, monthLabel, nextMonthKey, parseMonthKey, recentMonthKeys, type LeaderboardEntry } from "@fixnear/core";
import { Avatar, Card, CardHeader, EmptyState, StatCard, Stars, cn } from "@fixnear/ui";
import { ModulePage, Stats } from "@/components/module-page";
import { RecordTable } from "@/components/record-table";
import { RewardCount } from "@/components/reward-count";
import { getCurrentAdmin } from "@/lib/data";
import { getRatingsMonth, getRewardTopN } from "@/lib/ratings";

export const metadata = { title: "Top technicians" };

const MEDAL = [
  { label: "Gold", ring: "ring-[#f5c542]", badge: "bg-[#f5c542] text-[#5c4500]" },
  { label: "Silver", ring: "ring-[#cfd6dc]", badge: "bg-[#cfd6dc] text-[#37444f]" },
  { label: "Bronze", ring: "ring-[#d99a6c]", badge: "bg-[#d99a6c] text-[#4d2a10]" },
];
/** Winners after #3, when the admin rewards the top 5, 10, … */
const WINNER = { label: "Winner", ring: "ring-mint", badge: "bg-mint text-brand-deep" };
const medal = (rank: number) => MEDAL[rank - 1] ?? WINNER;

function MonthPicker({ value }: { value: string }) {
  const months = recentMonthKeys(currentMonthKey(), 6);
  return (
    <nav aria-label="Month" className="inline-flex flex-wrap rounded-xl border border-line bg-surface p-1">
      {months.map((m) => (
        <Link
          key={m}
          href={`/top-technicians?month=${m}`}
          aria-current={m === value ? "page" : undefined}
          className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", m === value ? "bg-brand text-white" : "text-ink-muted hover:text-ink")}
        >
          {new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`))}
        </Link>
      ))}
    </nav>
  );
}

function Podium({ winners, topN, finished }: { winners: LeaderboardEntry[]; topN: number; finished: boolean }) {
  return (
    <div className={cn("grid gap-3 p-4 sm:grid-cols-3 sm:p-5", topN > 3 && "lg:grid-cols-5")}>
      {Array.from({ length: topN }, (_, i) => {
        const w = winners[i];
        const m = medal(i + 1);
        return (
          <div key={i} className={cn("flex flex-col items-center rounded-2xl border border-line bg-bg px-4 py-5 text-center", w && "bg-surface")}>
            <span className={cn("mb-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-2xs font-bold uppercase tracking-wide", m.badge)}>
              <Trophy className="size-3" /> #{i + 1} · {m.label}
            </span>
            {w ? (
              <>
                <Avatar name={w.name} src={w.photoUrl} size="lg" className={cn("rounded-full ring-4", m.ring)} />
                <p className="mt-3 font-semibold text-ink">{w.name}</p>
                <p className="text-2xs text-ink-subtle">{w.district}</p>
                <p className="mt-2 text-2xl font-semibold tabular">{w.avgRating.toFixed(2)} <span className="text-base text-[#e8a317]">★</span></p>
                <p className="text-xs text-ink-muted">{w.ratings} ratings · {w.fiveStars} × 5★</p>
              </>
            ) : (
              <p className="py-8 text-xs text-ink-subtle">{finished ? "No one qualified" : "Not decided yet"}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default async function TopTechniciansPage({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  const params = await searchParams;
  const month = parseMonthKey(params.month);
  const finished = month < currentMonthKey();
  // Next month's number, to set it in advance: only on the current month's page.
  const next = finished ? null : nextMonthKey(month);
  const [{ ready, topN, topNSaved, leaderboard, ratings }, admin, nextTopN] = await Promise.all([
    getRatingsMonth(month),
    getCurrentAdmin(),
    next ? getRewardTopN(next) : Promise.resolve(null),
  ]);
  const canEdit = can(admin.role, "settings.manage");
  const winners = leaderboard.filter((e) => e.rank != null && e.rank <= topN);
  const avg = ratings.length ? ratings.reduce((a, r) => a + r.rating, 0) / ratings.length : null;
  const fives = ratings.filter((r) => r.rating === 5).length;
  const low = ratings.filter((r) => r.rating <= 2).length;
  const label = monthLabel(month);

  return (
    <ModulePage
      title="Top technicians"
      description={`Customers rate the technician after confirming a job. Each month the top technicians by average stars (at least ${REWARD_MIN_RATINGS} ratings that month) get a FixNear KH reward. Ties go to more ratings, then more 5★ · Phnom Penh time · live from Supabase`}
      actions={<MonthPicker value={month} />}
    >
      <RewardCount
        key={`${month}-${topN}-${nextTopN}`}
        current={{ month, topN }}
        next={next && nextTopN != null ? { month: next, topN: nextTopN } : undefined}
        editable={canEdit && !finished && topNSaved}
        note={
          finished
            ? `${label} is over: its winners are final.`
            : !topNSaved
              ? "Run supabase/migrations/0032_reward_top_n.sql to choose how many get a reward."
              : canEdit
                ? "Choose top 3, 5, 10 or any number up to 50, for this month or next month in advance. A month you don't set uses the month before it; finished months keep their winners."
                : "Set by an admin with the Change settings permission."
        }
      />
      {!ready ? (
        <Card>
          <EmptyState icon={<Star />} title="Ratings aren't set up yet" description="Run supabase/migrations/0030_job_ratings.sql in the Supabase SQL Editor." />
        </Card>
      ) : (
        <>
          <Stats>
            <StatCard label={`Ratings in ${label}`} value={ratings.length.toLocaleString("en-US")} icon={<MessageSquareText />} />
            <StatCard label="Average stars" value={avg == null ? "—" : `${avg.toFixed(2)} ★`} icon={<Star />} tone="brand" />
            <StatCard label="5★ ratings" value={ratings.length ? `${Math.round((fives / ratings.length) * 100)}%` : "—"} icon={<Award />} hint={`${fives} of ${ratings.length}`} />
            <StatCard label="1–2★ ratings" value={low} icon={<ThumbsDown />} tone={low > 0 ? "danger" : "default"} hint="Worth a call to the customer" />
          </Stats>

          <Card className="min-w-0">
            <CardHeader
              title={`Reward winners · ${label}`}
              description={finished ? "Final: this month is over, ratings can't change any more." : "So far this month: the ranking changes as customers rate jobs, and is final when the month ends."}
            />
            <Podium winners={winners} topN={topN} finished={finished} />
          </Card>

          <Card className="mt-5 min-w-0">
            <CardHeader title="Full ranking" description={`Technicians with fewer than ${REWARD_MIN_RATINGS} ratings this month are listed but not ranked.`} />
            {leaderboard.length === 0 ? (
              <EmptyState className="py-10" icon={<Trophy />} title="No ratings this month" description="Rankings appear once customers rate completed jobs." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-y border-line bg-bg text-2xs font-medium uppercase tracking-wide text-ink-subtle">
                      <th scope="col" className="px-4 py-2 sm:px-5">Rank</th>
                      <th scope="col" className="px-3 py-2">Technician</th>
                      <th scope="col" className="px-3 py-2 text-right">Average</th>
                      <th scope="col" className="px-3 py-2 text-right">Ratings</th>
                      <th scope="col" className="px-4 py-2 text-right sm:px-5">5★</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {leaderboard.map((e) => (
                      <tr key={e.technicianId} className={cn(!e.eligible && "text-ink-muted")}>
                        <td className="tabular px-4 py-2.5 font-semibold sm:px-5">
                          {e.rank != null ? (
                            e.rank <= topN ? <span className={cn("inline-grid size-6 place-items-center rounded-full text-xs", medal(e.rank).badge)}>{e.rank}</span> : `#${e.rank}`
                          ) : (
                            <span className="text-2xs font-normal text-ink-subtle">Needs {REWARD_MIN_RATINGS - e.ratings} more</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-medium text-ink">{e.name}</p>
                          <p className="text-2xs text-ink-subtle">{e.district}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right"><span className="inline-flex items-center gap-2"><Stars value={e.avgRating} /> <span className="tabular font-medium">{e.avgRating.toFixed(2)}</span></span></td>
                        <td className="tabular px-3 py-2.5 text-right">{e.ratings}</td>
                        <td className="tabular px-4 py-2.5 text-right sm:px-5">{e.fiveStars}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="mt-5 min-w-0">
            <CardHeader title="Customer ratings" description={`Every rating given in ${label}, newest first`} />
            <RecordTable
              searchPlaceholder="Search by job, technician, customer or comment…"
              emptyTitle="No ratings this month"
              columns={[
                { key: "when", header: "Rated", kind: "date" },
                { key: "job", header: "Job", kind: "strong" },
                { key: "technician", header: "Technician" },
                { key: "customer", header: "Customer" },
                { key: "stars", header: "Stars", kind: "badge" },
                { key: "review", header: "Comment" },
              ]}
              filters={[
                { label: "All", key: "stars", values: null },
                { label: "5★", key: "stars", values: ["5 ★"] },
                { label: "1–2★ (low)", key: "stars", values: ["1 ★", "2 ★"] },
              ]}
              rows={ratings.map((r) => ({
                id: r.id,
                when: r.ratedAt,
                job: r.code,
                technician: r.technician,
                customer: r.customer,
                stars: { label: `${r.rating} ★`, tone: r.rating >= 4 ? "success" : r.rating === 3 ? "warning" : "danger" },
                review: r.review,
              }))}
            />
          </Card>
        </>
      )}
    </ModulePage>
  );
}
