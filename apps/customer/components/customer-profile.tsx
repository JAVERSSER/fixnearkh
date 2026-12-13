"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarDays, LogOut, Mail, MapPin, Pencil, Phone, Plus, Receipt, TicketPercent } from "lucide-react";
import { formatCreatedAt, formatDate, formatUsd } from "@fixnear/core";
import type { MOCK_CUSTOMER_PROFILE, MockTransaction } from "@fixnear/mock-data";
import { Avatar, Card, CardHeader, EmptyState, PreviewBadge, buttonClasses, cn } from "@fixnear/ui";
import { LanguageSwitch, useLocale } from "@fixnear/ui/i18n";
import { SignIn, useComms } from "@fixnear/comms";
import { MobilePageHeader } from "./customer-shell";

type Profile = typeof MOCK_CUSTOMER_PROFILE;

const METHOD_LABEL: Record<MockTransaction["method"], string> = { cash: "Cash", aba: "ABA Pay", khqr: "KHQR" };
const SOON = "Available once sign-in is connected";

export function CustomerProfile({ profile }: { profile: Profile }) {
  const { t, locale } = useLocale();
  const activeCoupons = profile.coupons.filter((c) => !c.used && new Date(c.expiresAt) > new Date());
  const totalSpent = profile.transactions.reduce((sum, tx) => sum + tx.amount, 0);
  const { userId } = useComms();

  return (
    <>
      <MobilePageHeader title={t("nav.profile")} />
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 pb-8 pt-4 sm:px-6 md:pt-8">
        <div className="hidden items-center justify-between md:flex">
          <h1 className="text-xl font-semibold tracking-tight">{t("nav.profile")}</h1>
          <PreviewBadge label={t("preview.badge")} />
        </div>

        {/* Signed out: sign in here (lists the demo customers when NEXT_PUBLIC_DEMO_LOGIN=true) */}
        {userId === null && (
          <Card>
            <SignIn title="Sign in to FixNear" hint="Sign in to message technicians and keep your bookings." />
          </Card>
        )}

        {/* Account */}
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-4">
            <Avatar name={profile.name} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-ink">{profile.name}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                    <CalendarDays className="size-3.5" aria-hidden /> Member since {formatDate(profile.memberSince, locale)}
                  </p>
                </div>
                <button type="button" disabled title={SOON} className={buttonClasses({ variant: "outline", size: "sm" })}>
                  <Pencil className="size-3.5" /> Edit
                </button>
              </div>
              <ul className="mt-3 flex flex-col gap-1.5 text-sm text-ink-muted">
                <li className="flex items-center gap-2"><Phone className="size-4 text-ink-subtle" aria-hidden /> {profile.phone}</li>
                <li className="flex items-center gap-2"><Mail className="size-4 text-ink-subtle" aria-hidden /> {profile.email}</li>
              </ul>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-sunken/50 text-center">
            <Stat label="Jobs paid" value={String(profile.transactions.length)} />
            <Stat label="Total spent" value={formatUsd(totalSpent)} />
            <Stat label="Coupons" value={String(activeCoupons.length)} />
          </dl>
        </Card>

        {/* Saved addresses */}
        <Card>
          <CardHeader
            title="Saved addresses"
            description="Used to pre-fill service requests."
            action={<button type="button" disabled title={SOON} className={buttonClasses({ variant: "ghost", size: "sm" })}><Plus className="size-3.5" /> Add</button>}
          />
          <ul className="divide-y divide-line">
            {profile.addresses.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-mint-soft text-brand-deep"><MapPin className="size-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    {a.label}
                    {a.isDefault && <span className="rounded-full bg-mint px-1.5 py-0.5 text-2xs font-medium text-brand-deep">Default</span>}
                  </p>
                  <p className="truncate text-xs text-ink-muted">{a.line}, {a.district}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        {/* Coupons */}
        <Card>
          <CardHeader title="Coupons" description="Show the code to your technician when paying." />
          {profile.coupons.length === 0 ? (
            <EmptyState icon={<TicketPercent />} title="No coupons yet" />
          ) : (
            <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {profile.coupons.map((c) => {
                const expired = new Date(c.expiresAt) <= new Date();
                const inactive = c.used || expired;
                return (
                  <li key={c.id} className={cn("flex items-center gap-3 rounded-lg border border-dashed p-3", inactive ? "border-line bg-sunken/50 opacity-60" : "border-brand/40 bg-mint-soft/50")}>
                    <TicketPercent className={cn("size-5 shrink-0", inactive ? "text-ink-subtle" : "text-brand")} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{c.discount} <span className="font-normal text-ink-muted">· {c.title}</span></p>
                      <p className="text-xs text-ink-muted">
                        <span className="font-mono font-medium text-ink">{c.code}</span> · {c.used ? "Used" : expired ? "Expired" : `Expires ${formatDate(c.expiresAt, locale)}`}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Transaction history */}
        <Card>
          <CardHeader title="Transaction history" description="Payments for completed jobs." />
          {profile.transactions.length === 0 ? (
            <EmptyState icon={<Receipt />} title="No payments yet" description="Completed jobs will appear here." />
          ) : (
            <ul className="divide-y divide-line">
              {profile.transactions.map((tx) => (
                <li key={tx.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-subtle"><Receipt className="size-4" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{tx.title}</p>
                    <p className="truncate text-xs text-ink-muted">{tx.jobCode} · {tx.technicianName} · {formatCreatedAt(tx.date, locale)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums text-ink">{formatUsd(tx.amount)}</p>
                    <p className="text-2xs text-ink-muted">{METHOD_LABEL[tx.method]}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Settings */}
        <Card>
          <CardHeader title="Settings" />
          <ul className="divide-y divide-line text-sm">
            <li className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <span className="text-ink">Language</span>
              <LanguageSwitch />
            </li>
            <li className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <span className="flex items-center gap-2 text-ink"><Bell className="size-4 text-ink-subtle" aria-hidden /> Notifications</span>
              <span className="text-xs text-ink-muted">Job updates & messages</span>
            </li>
          </ul>
        </Card>

        {userId && <SignOutButton />}
      </div>
    </>
  );
}

/** Signs out and stays on Profile, which then shows the sign-in screen (and demo customers) to switch account. */
function SignOutButton() {
  const { supabase } = useComms();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await supabase.auth.signOut();
    router.refresh();
    setBusy(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <button type="button" onClick={signOut} disabled={busy} className={buttonClasses({ variant: "outline", fullWidth: true })}>
      <LogOut className="size-4" /> {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-2 py-2.5">
      <dt className="text-2xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
