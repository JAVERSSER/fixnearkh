"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Megaphone, TicketPercent, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, Loader2, QrCode, Smartphone } from "lucide-react";
import { SUBSCRIPTION_METHODS, SUBSCRIPTION_PRICE_USD, formatDate, formatUsd, subscriptionState } from "@fixnear/core";
import { Button, Card, CardHeader, Input, StatusBadge, buttonClasses, cn } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";
import type { SubscriptionPayment, TechnicianPromotion } from "@/lib/data";
import { checkAbaPayment, quoteSubscription, startAbaPayment, type StartResult, type SubscriptionQuote } from "@/lib/subscription-actions";

const PLANS = [1, 3, 6, 12] as const;
const POLL_MS = 3_000;

type Checkout = Extract<StartResult, { ok: true; tranId: string }>;
type Phase =
  | { kind: "choose" }
  | { kind: "paying"; checkout: Checkout }
  | { kind: "paid"; paidUntil: string }
  | { kind: "error"; message: string };

type Props = { paidUntil: string | null; payments: SubscriptionPayment[]; enabled: boolean; promotions?: TechnicianPromotion[] };

export function SubscriptionCheckout({ paidUntil, payments, enabled, promotions = [] }: Props) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [months, setMonths] = useState<number>(1);
  const [phase, setPhase] = useState<Phase>({ kind: "choose" });
  const [starting, startTransition] = useTransition();
  const { state } = subscriptionState(paidUntil);

  // Price after promotions (month by month) and the coupon, worked out by the database.
  const [quote, setQuote] = useState<SubscriptionQuote | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [code, setCode] = useState(""); // the code being tried
  const [codeError, setCodeError] = useState<string>();
  const [requote, setRequote] = useState(0);
  useEffect(() => {
    let stale = false;
    void quoteSubscription(months, code || undefined).then((q) => {
      if (stale) return;
      setQuote(q);
      setCodeError(q?.couponError && code ? couponMessage(q) : undefined);
    });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- couponMessage only reads t
  }, [months, code, requote]);

  function couponMessage(q: SubscriptionQuote) {
    switch (q.couponError) {
      case "min_amount": return t("sub.err.min_amount", { amount: formatUsd(q.couponMinAmount ?? 0) });
      case "max_amount": return t("sub.err.max_amount", { amount: formatUsd(q.couponMaxAmount ?? 0) });
      case "category": return t("sub.err.category");
      case "invalid": case "expired": case "used_up": case "already_used": case "promotion_better": return t(`discount.err.${q.couponError}`);
      default: return q.couponError ?? undefined;
    }
  }

  const total = quote ? quote.total : SUBSCRIPTION_PRICE_USD * months;
  const free = quote !== null && quote.total === 0;
  const couponApplied = quote?.applied === "coupon" ? quote.coupon : null;

  function start() {
    startTransition(async () => {
      const res = await startAbaPayment(months, couponApplied?.code);
      if (!res.ok) {
        // The code stopped working: quote again to show why and the new price.
        if (res.coupon) { setRequote((n) => n + 1); return; }
        return setPhase({ kind: "error", message: res.error });
      }
      if (res.free) { setPhase({ kind: "paid", paidUntil: res.paidUntil }); router.refresh(); return; }
      setPhase({ kind: "paying", checkout: res });
    });
  }

  const promoText = (p: TechnicianPromotion) =>
    t("sub.promoOff", { discount: p.discountType === "fixed" ? formatUsd(p.discountValue) : `${p.discountValue}%${p.maxDiscount ? ` (≤ ${formatUsd(p.maxDiscount)})` : ""}` });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Phnom_Penh" });

  const statusLabel = state === "never" ? t("sub.statusNever") : state === "expired" ? t("sub.statusExpired") : t("sub.statusActive", { date: formatDate(paidUntil!, locale) });
  const tone = state === "active" ? "success" : state === "expiring" ? "warning" : "danger";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-semibold tracking-tight">{t("sub.title")}</h1>
          <StatusBadge tone={tone}>{statusLabel}</StatusBadge>
        </div>
        <p className="mt-1.5 text-sm text-ink-muted">{t("sub.intro", { price: formatUsd(SUBSCRIPTION_PRICE_USD) })}</p>
      </Card>

      {promotions.length > 0 && phase.kind !== "paid" && (
        <Card className="p-4 sm:p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Megaphone className="size-4 text-brand" aria-hidden />{t("sub.promoTitle")}</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {promotions.map((p) => (
              <li key={p.id} className="rounded-xl border border-line px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{p.title}</p>
                  <StatusBadge tone={p.startsOn <= today ? "success" : "info"}>
                    {p.startsOn <= today ? t("sub.promoNow") : t("sub.promoFrom", { date: formatDate(p.startsOn, locale) })}
                    {p.endsOn ? ` · ${t("sub.promoUntil", { date: formatDate(p.endsOn, locale) })}` : ""}
                  </StatusBadge>
                </div>
                <p className="mt-0.5 text-xs font-medium text-success">{promoText(p)}</p>
                {p.description && <p className="mt-0.5 text-xs text-ink-muted">{p.description}</p>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-muted">{t("sub.promoPayAhead")}</p>
        </Card>
      )}

      {phase.kind === "paid" ? (
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <CheckCircle2 className="size-12 text-success" aria-hidden />
          <h2 className="text-base font-semibold">{t("sub.paidTitle")}</h2>
          <p className="text-sm text-ink-muted">{t("sub.paidBody", { date: formatDate(phase.paidUntil, locale) })}</p>
          <Link href="/jobs" className={buttonClasses({ variant: "primary" })}>{t("sub.backToJobs")}</Link>
        </Card>
      ) : phase.kind === "paying" ? (
        <PayingCard
          checkout={phase.checkout}
          onPaid={(date) => { setPhase({ kind: "paid", paidUntil: date }); router.refresh(); }}
          onFailed={(message) => setPhase({ kind: "error", message })}
          onCancel={() => setPhase({ kind: "choose" })}
        />
      ) : (
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold">{t("sub.choose")}</h2>
          <div role="radiogroup" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PLANS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={months === n}
                onClick={() => setMonths(n)}
                className={cn(
                  "rounded-xl border px-3 py-3 text-left transition-colors",
                  months === n ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-line hover:bg-sunken",
                )}
              >
                <p className="text-sm font-semibold">{n === 1 ? t("sub.month") : t("sub.months", { n: String(n) })}</p>
                <p className="tabular text-xs text-ink-muted">{formatUsd(SUBSCRIPTION_PRICE_USD * n)}</p>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-ink-muted">{t("sub.extendNote")}</p>

          {quote && quote.discount > 0 && (
            <dl className="mt-4 flex flex-col gap-1.5 rounded-xl bg-bg p-3 text-sm">
              <div className="flex justify-between"><dt className="text-ink-muted">{t("sub.price", { n: String(months), price: formatUsd(SUBSCRIPTION_PRICE_USD) })}</dt><dd className="tabular">{formatUsd(quote.amount)}</dd></div>
              <div className="flex justify-between gap-3 text-success">
                <dt className="min-w-0 truncate">
                  {quote.applied === "coupon"
                    ? t("discount.coupon", { code: quote.coupon!.code })
                    : t("sub.promoLine", { title: quote.promotion!.title, n: String(quote.promotion!.months), m: String(months) })}
                </dt>
                <dd className="tabular">−{formatUsd(quote.discount)}</dd>
              </div>
              <div className="flex justify-between border-t border-line pt-1.5 font-semibold"><dt>{t("sub.total")}</dt><dd className="tabular">{formatUsd(quote.total)}</dd></div>
            </dl>
          )}

          <div className="mt-4">
            {couponApplied ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
                <span className="inline-flex items-center gap-1.5"><TicketPercent className="size-4" aria-hidden />{t("discount.applied", { code: couponApplied.code, amount: formatUsd(couponApplied.discount) })}</span>
                <Button size="sm" variant="ghost" leftIcon={<X className="size-3.5" />} onClick={() => { setCode(""); setCodeInput(""); }}>{t("discount.remove")}</Button>
              </div>
            ) : (
              <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); setCode(codeInput.trim()); }}>
                <Input
                  wrapperClassName="flex-1"
                  label={t("discount.codeLabel")}
                  value={codeInput}
                  onChange={(e) => { setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")); setCodeError(undefined); }}
                  placeholder={t("discount.codePlaceholder")}
                  maxLength={32}
                  autoComplete="off"
                  className="font-mono tracking-wide"
                  leftIcon={<TicketPercent />}
                />
                <Button type="submit" variant="outline" disabled={!codeInput.trim()}>{t("discount.apply")}</Button>
              </form>
            )}
            {codeError && <p role="alert" className="mt-1.5 text-xs text-danger">{codeError}</p>}
          </div>
          {phase.kind === "error" && (
            <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />{phase.message}
            </p>
          )}
          <Button className="mt-4" fullWidth size="lg" loading={starting} disabled={!enabled && !free} leftIcon={free ? <CheckCircle2 /> : <QrCode />} onClick={start}>
            {free ? t("sub.payFree") : t("sub.payAmount", { price: formatUsd(total) })}
          </Button>
          {!enabled && !free && <p className="mt-2 text-center text-xs text-ink-subtle">ABA PayWay is not configured on this server (PAYWAY_MERCHANT_ID / PAYWAY_API_KEY).</p>}
        </Card>
      )}

      <Card>
        <CardHeader title={t("sub.history")} />
        {payments.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-muted sm:px-5">{t("sub.noHistory")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{p.months === 1 ? t("sub.month") : t("sub.months", { n: String(p.months) })} · {SUBSCRIPTION_METHODS.find((m) => m.value === p.method)?.label ?? p.method}</p>
                  <p className="text-2xs text-ink-subtle">{formatDate(p.periodStart, locale)} → {formatDate(p.periodEnd, locale)}</p>
                  {p.discount > 0 && <p className="text-2xs text-success">−{formatUsd(p.discount)}{p.discountLabel ? ` · ${p.discountLabel}` : ""}</p>}
                </div>
                <span className="tabular text-sm font-semibold">{formatUsd(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PayingCard({ checkout, onPaid, onFailed, onCancel }: { checkout: Checkout; onPaid: (date: string) => void; onFailed: (msg: string) => void; onCancel: () => void }) {
  const { t } = useLocale();
  const [now, setNow] = useState(() => Date.now());
  const done = useRef(false);
  const handlers = useRef({ onPaid, onFailed });
  handlers.current = { onPaid, onFailed };
  const left = Math.max(0, checkout.expiresAt - now);
  const expired = left === 0;

  // Countdown.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Poll the server until ABA confirms. Keep polling a minute past expiry in case the payment was made at the last second.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function tick() {
      if (stopped || done.current) return;
      const res = await checkAbaPayment(checkout.tranId).catch(() => ({ status: "pending" as const }));
      if (stopped || done.current) return;
      if (res.status === "paid") { done.current = true; handlers.current.onPaid(res.paidUntil); return; }
      if (res.status === "failed") { done.current = true; handlers.current.onFailed(res.error); return; }
      if (Date.now() < checkout.expiresAt + 60_000) timer = setTimeout(tick, POLL_MS);
    }
    timer = setTimeout(tick, POLL_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [checkout.tranId, checkout.expiresAt]);

  const mm = String(Math.floor(left / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");

  return (
    <Card className="flex flex-col items-center gap-4 p-5 text-center sm:p-6">
      <div>
        <p className="tabular text-2xl font-semibold">{formatUsd(checkout.amount)}</p>
        <p className="text-sm text-ink-muted">{t("sub.scan")}</p>
      </div>

      {expired ? (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{t("sub.qrExpired")}</p>
      ) : checkout.qrImage ? (
        // eslint-disable-next-line @next/next/no-img-element -- base64 data URI from ABA PayWay
        <img src={checkout.qrImage} alt="ABA KHQR" className="w-64 max-w-full rounded-xl border border-line bg-white p-2" />
      ) : null}

      {!expired && checkout.deeplink && (
        <a href={checkout.deeplink} className={cn(buttonClasses({ variant: "secondary", fullWidth: true }), "md:hidden")}>
          <Smartphone className="size-4" aria-hidden />{t("sub.openAba")}
        </a>
      )}

      {!expired && (
        <div className="flex flex-col items-center gap-1 text-sm text-ink-muted" role="status">
          <span className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden />{t("sub.waiting")}</span>
          <span className="tabular text-xs">{t("sub.expiresIn", { time: `${mm}:${ss}` })}</span>
        </div>
      )}

      <Button variant={expired ? "primary" : "ghost"} onClick={onCancel}>{expired ? t("sub.tryAgain") : t("sub.cancel")}</Button>
    </Card>
  );
}
