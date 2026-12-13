"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Banknote, CalendarClock, Clock, MapPin, Share2, ShieldCheck } from "lucide-react";
import { canCustomerCancel, formatCreatedAt, formatUsd, getCategory, type Job, type Technician } from "@fixnear/core";
import { Avatar, CategoryIcon, IconButton, Rating, StatusBadge, VerifiedBadge, cn, useToast } from "@fixnear/ui";
import { LanguageSwitch, useLocale } from "@fixnear/ui/i18n";
import { ContactActions } from "../contact-actions";
import { RequestServiceModal } from "./request-service-form";
import { ActiveRequestStatus } from "./active-request-status";
import { CancelRequestDialog } from "../cancel-request-dialog";

const statusTone = { online: "success", busy: "warning", away: "neutral", offline: "neutral" } as const;

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="border-t border-line py-6 first:border-0 first:pt-0">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function TechnicianProfile({ technician: t, activeJob }: { technician: Technician; activeJob: Job | null }) {
  const { t: tr, locale } = useLocale();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [requestOpen, setRequestOpen] = useState(params.get("request") === "1" && !activeJob);
  const [cancelOpen, setCancelOpen] = useState(false);
  const onCancel = activeJob && canCustomerCancel(activeJob.status) ? () => setCancelOpen(true) : undefined;
  const name = locale === "km" && t.nameKm ? t.nameKm : t.name;

  const share = async () => {
    const url = window.location.href.split("?")[0]!;
    try {
      if (navigator.share) await navigator.share({ title: `${t.name} on FixNear KH`, url });
      else { await navigator.clipboard.writeText(url); toast({ title: tr("profile.linkCopied") }); }
    } catch { /* user cancelled */ }
  };

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-surface/90 px-2 backdrop-blur-md md:hidden">
        <IconButton label={tr("action.back")} icon={<ArrowLeft />} onClick={() => (history.length > 1 ? router.back() : router.push("/"))} />
        <span className="flex-1 truncate text-sm font-semibold">{name}</span>
        <IconButton label={tr("profile.share")} icon={<Share2 />} onClick={share} />
        <LanguageSwitch className="mr-2" />
      </div>

      <div className={cn("mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6 md:pb-12 md:pt-6", activeJob ? "pb-60 lg:pb-12" : "pb-36")}>
        <div className="mb-4 hidden items-center justify-between md:flex">
          <Link href="/" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-muted hover:text-ink">
            <ArrowLeft className="size-4" /> {tr("profile.backToMap")}
          </Link>
          <div className="flex items-center gap-2">
            <IconButton variant="outline" size="sm" label={tr("profile.share")} icon={<Share2 />} onClick={share} />
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-10">
          <div className="min-w-0">
            {/* Identity */}
            <header className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:p-6">
              <Avatar name={t.name} src={t.photoUrl} size="xl" status={t.workStatus} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{name}</h1>
                  {t.verified && <VerifiedBadge label={tr("tech.verified")} />}
                </div>
                <p className="mt-1 text-sm text-ink-muted">
                  {t.categories.map((c) => (locale === "km" ? getCategory(c).km : getCategory(c).en)).join(" · ")}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  <Rating size="md" value={t.rating} count={t.reviewCount} />
                  <span className="inline-flex items-center gap-1 text-ink-muted"><MapPin className="size-4" />{t.district}</span>
                  <StatusBadge tone={statusTone[t.workStatus]}>{tr(`status.${t.workStatus}`)}</StatusBadge>
                </div>
              </div>
            </header>

            <dl className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { k: tr("tech.experience"), v: `${t.yearsExperience} yrs` },
                { k: tr("tech.jobsDone"), v: t.completedJobs.toLocaleString() },
                { k: tr("tech.replies"), v: `~${t.responseMinutes} min` },
              ].map((s) => (
                <div key={s.k} className="rounded-xl border border-line bg-surface px-3 py-3 text-center sm:text-left">
                  <dt className="text-2xs text-ink-subtle sm:text-xs">{s.k}</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular text-ink sm:text-lg">{s.v}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-6 rounded-2xl border border-line bg-surface p-5 sm:p-6">
              <Section title={tr("profile.about")}>
                <p className="text-sm leading-relaxed text-ink-muted">{t.bio}</p>
              </Section>
              <Section title={tr("profile.skills")}>
                <ul className="flex flex-wrap gap-2">
                  {t.skills.map((s) => <li key={s} className="rounded-full border border-line bg-bg px-3 py-1 text-xs font-medium text-ink">{s}</li>)}
                </ul>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {t.categories.map((c) => (
                    <li key={c} className="inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3 py-1 text-xs font-medium text-brand-deep">
                      <CategoryIcon slug={c} className="size-3.5 text-brand" />
                      {locale === "km" ? getCategory(c).km : getCategory(c).en}
                    </li>
                  ))}
                </ul>
              </Section>
              <Section title={`${tr("profile.areas")} · ${tr("profile.hours")}`}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex items-start gap-2.5 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-brand" /><span className="text-ink-muted">{t.serviceAreas.join(", ")}</span></div>
                  <div className="flex items-start gap-2.5 text-sm"><CalendarClock className="mt-0.5 size-4 shrink-0 text-brand" /><span className="text-ink-muted">{t.workingHours}</span></div>
                </div>
              </Section>
              <Section title={tr("profile.portfolio")}>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {t.portfolio.map((p) => (
                    <li key={p.id} className="flex aspect-[4/3] items-end overflow-hidden rounded-xl border border-line p-2.5" style={{ background: `linear-gradient(160deg, ${p.tone}, #ffffff)` }}>
                      <span className="rounded-md bg-surface/85 px-2 py-1 text-2xs font-medium text-ink backdrop-blur">{p.title}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-ink-subtle">{tr("profile.noPortfolio")}</p>
              </Section>
              <Section title={tr("profile.reviews")} action={<Rating value={t.rating} count={t.reviewCount} />}>
                <ul className="flex flex-col divide-y divide-line">
                  {t.reviews.map((r) => (
                    <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center gap-2">
                        <Avatar name={r.author} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium text-ink">{r.author}</p>
                          <p className="text-2xs text-ink-subtle">{formatCreatedAt(r.createdAt, locale)}</p>
                        </div>
                        <Rating value={r.rating} />
                      </div>
                      <p className="mt-2 text-sm text-ink-muted">{r.comment}</p>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          </div>

          {/* Desktop booking card */}
          <aside className="hidden lg:block">
            <div className="sticky top-6 rounded-2xl border border-line bg-surface p-5 shadow-card">
              <p className="text-xs text-ink-muted">{tr("profile.pricing")}</p>
              <p className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">
                {t.startingPrice !== null ? tr("tech.from", { p: formatUsd(t.startingPrice) }) : tr("tech.quote")}
              </p>
              <p className="mt-1 text-xs text-ink-subtle">{tr("profile.priceAgreed")}</p>
              {activeJob && <ActiveRequestStatus job={activeJob} className="mt-5" />}
              <ContactActions technician={t} onRequest={() => setRequestOpen(true)} onCancel={onCancel} requestDisabled={!!activeJob} size="lg" layout="stacked" className={activeJob ? "mt-3" : "mt-5"} />
              <ul className="mt-5 flex flex-col gap-3 border-t border-line pt-4 text-xs text-ink-muted">
                <li className="flex gap-2.5"><Banknote className="size-4 shrink-0 text-brand" />{tr("profile.cash")}</li>
                <li className="flex gap-2.5"><ShieldCheck className="size-4 shrink-0 text-brand" />{tr("profile.checked")}</li>
                <li className="flex gap-2.5"><Clock className="size-4 shrink-0 text-brand" />{tr("profile.replies", { n: t.responseMinutes })}</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile / tablet sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-2xl flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">{t.startingPrice !== null ? tr("tech.from", { p: formatUsd(t.startingPrice) }) : tr("tech.quote")}</span>
            <span className="inline-flex items-center gap-1 text-ink-muted"><Banknote className="size-3.5" /> {tr("profile.cashShort")}</span>
          </div>
          {activeJob && <ActiveRequestStatus job={activeJob} />}
          <ContactActions technician={t} onRequest={() => setRequestOpen(true)} onCancel={onCancel} requestDisabled={!!activeJob} />
        </div>
      </div>

      <RequestServiceModal technician={t} open={requestOpen} onClose={() => setRequestOpen(false)} />
      {activeJob && <CancelRequestDialog job={activeJob} open={cancelOpen} onClose={() => setCancelOpen(false)} />}
    </>
  );
}
