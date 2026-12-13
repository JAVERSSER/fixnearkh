"use client";

import { useEffect, useState, useTransition } from "react";
import { Banknote, CreditCard } from "lucide-react";
import { SUBSCRIPTION_METHODS, SUBSCRIPTION_PRICE_USD, formatCreatedAt, formatDate, formatUsd, subscriptionState } from "@fixnear/core";
import { Button, Card, CardHeader, ConfirmDialog, EmptyState, Input, Select, useToast } from "@fixnear/ui";
import type { DiscountBalance } from "@/lib/modules";
import { quoteSubscriptionPayment, recordSubscriptionPayment, settleDiscountPayout, type SubscriptionQuote } from "@/lib/subscription-actions";

type Tech = { id: string; name: string; district: string; paidUntil: string | null };
const MONTHS = [1, 2, 3, 6, 12];

/** Where a new payment's period would start: after the current one, or today if lapsed. */
function startOf(paidUntil: string | null) {
  const today = new Date().toISOString().slice(0, 10);
  return paidUntil && paidUntil > today ? paidUntil : today;
}

function addMonths(isoDay: string, months: number) {
  const [y, m, d] = isoDay.split("-").map(Number);
  const target = new Date(Date.UTC(y!, m! - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d!, last));
  return target.toISOString().slice(0, 10);
}

export function RecordSubscriptionPayment({ technicians, canRecord }: { technicians: Tech[]; canRecord: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [technicianId, setTechnicianId] = useState("");
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState<string>("cash");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [quote, setQuote] = useState<SubscriptionQuote | null>(null);
  const [error, setError] = useState<string>();

  // Price after technician promotions / coupon (0027), worked out by the database.
  useEffect(() => {
    if (!technicianId) return setQuote(null);
    let stale = false;
    const timer = setTimeout(async () => {
      const q = await quoteSubscriptionPayment(technicianId, months, code);
      if (!stale) setQuote(q);
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [technicianId, months, code]);
  const total = quote ? quote.total : months * SUBSCRIPTION_PRICE_USD;

  const tech = technicians.find((t) => t.id === technicianId);
  const from = tech ? startOf(tech.paidUntil) : null;
  const status = tech ? subscriptionState(tech.paidUntil) : null;

  function submit() {
    setError(undefined);
    start(async () => {
      const r = await recordSubscriptionPayment(technicianId, months, method, note, quote?.applied === "coupon" ? code : "");
      if (!r.ok) return setError(r.error);
      toast({ tone: "success", title: `Payment recorded for ${tech?.name ?? "technician"}`, description: r.message });
      setTechnicianId("");
      setMonths(1);
      setNote("");
      setCode("");
    });
  }

  if (!canRecord) return null;

  return (
    <Card className="mb-5">
      <CardHeader title="Record a payment" description={`${formatUsd(SUBSCRIPTION_PRICE_USD)} per month. Paying early adds to the end of the current period.`} />
      <form className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-[2fr_1fr_1fr_1fr_2fr_auto] lg:items-end" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Select label="Technician" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)} required>
          <option value="" disabled>Choose a technician…</option>
          {technicians.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.district}</option>)}
        </Select>
        <Select label="Months" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
          {MONTHS.map((m) => <option key={m} value={m}>{m} month{m > 1 ? "s" : ""} · {formatUsd(m * SUBSCRIPTION_PRICE_USD)}</option>)}
        </Select>
        <Select label="Method" value={method} onChange={(e) => setMethod(e.target.value)}>
          {SUBSCRIPTION_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
        <Input label="Coupon (optional)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))} placeholder="NEWTECH50" maxLength={32} className="font-mono" />
        <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Receipt no., reference…" maxLength={500} />
        <Button type="submit" loading={pending} disabled={!technicianId} leftIcon={<CreditCard className="size-4" />}>Record {formatUsd(total)}</Button>
      </form>
      {quote && (quote.discount > 0 || quote.couponError) && (
        <p className="mx-4 mb-3 text-xs sm:mx-5">
          {quote.discount > 0 && (
            <span className="text-success">
              {formatUsd(quote.amount)} − {formatUsd(quote.discount)}{" "}
              {quote.applied === "coupon"
                ? `with coupon ${quote.coupon!.code}`
                : `with ${quote.promotion!.title}${quote.promotion!.months < months ? ` (${quote.promotion!.months} of ${months} months)` : ""}`}{" "}
              = <span className="font-semibold">{formatUsd(quote.total)}</span> to collect.
            </span>
          )}
          {quote.couponError && <span className="ml-1 text-danger">{quote.couponError}</span>}
        </p>
      )}
      {tech && from && status && (
        <p className="mx-4 mb-4 text-xs text-ink-muted sm:mx-5">
          {status.state === "never" ? "First payment." : status.state === "expired" ? `Lapsed on ${formatDate(tech.paidUntil!)}.` : `Currently paid until ${formatDate(tech.paidUntil!)}.`}{" "}
          This payment covers <span className="font-medium text-ink">{formatDate(from)} → {formatDate(addMonths(from, months))}</span>.
        </p>
      )}
      {error && <p role="alert" className="mx-4 mb-4 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger sm:mx-5">{error}</p>}
    </Card>
  );
}

/**
 * Customer discounts FixNear owes technicians (0028): the customer paid the
 * technician less, so FixNear pays the difference at the office, whenever the
 * technician comes in.
 */
export function DiscountPayouts({ balances, canSettle }: { balances: DiscountBalance[]; canSettle: boolean }) {
  const toast = useToast();
  const [paying, setPaying] = useState<DiscountBalance>();
  const owed = balances.filter((b) => b.owed > 0);
  const total = owed.reduce((a, b) => a + b.owed, 0);
  return (
    <Card className="mb-5 min-w-0">
      <CardHeader
        title="Discounts owed to technicians"
        description={`${formatUsd(total)} owed to ${owed.length} technician${owed.length === 1 ? "" : "s"}. When a customer uses a promotion or coupon they pay the technician less; technicians collect the difference at the FixNear KH office whenever they like.`}
      />
      <ul className="divide-y divide-line border-t border-line">
        {balances.length === 0 && <li><EmptyState icon={<Banknote />} title="Nothing owed" description="No customer has used a discount yet." /></li>}
        {balances.map((b) => (
          <li key={b.technicianId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{b.name} <span className="font-normal text-ink-muted">· {b.district}</span></p>
              <p className="text-xs text-ink-muted">
                {b.owed > 0 ? `${b.discounts} discount${b.discounts === 1 ? "" : "s"} since ${formatCreatedAt(b.oldest!)}` : "All paid"}
                {b.paidOut > 0 && ` · ${formatUsd(b.paidOut)} paid out before${b.lastPayoutAt ? `, last ${formatCreatedAt(b.lastPayoutAt)}` : ""}`}
              </p>
            </div>
            <span className={`tabular text-sm font-semibold ${b.owed > 0 ? "text-ink" : "text-ink-subtle"}`}>{formatUsd(b.owed)}</span>
            {canSettle && (
              <Button size="sm" variant="outline" leftIcon={<Banknote className="size-3.5" />} disabled={b.owed <= 0} onClick={() => setPaying(b)}>Paid at office</Button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!paying}
        onClose={() => setPaying(undefined)}
        title={`Pay ${paying?.name ?? ""} ${formatUsd(paying?.owed ?? 0)}?`}
        description="Confirm only after you've handed over the cash. Everything owed so far is marked paid and recorded in the audit log."
        confirmLabel="Mark paid"
        onConfirm={async () => {
          if (!paying) return;
          const r = await settleDiscountPayout(paying.technicianId, "Paid at FixNear KH office");
          toast(r.ok ? { tone: "success", title: `${paying.name}: ${r.message}` } : { tone: "error", title: "Couldn't mark paid", description: r.error });
          setPaying(undefined);
        }}
      />
    </Card>
  );
}
