"use client";

import { BadgeCheck, Clock3, MapPin, Star, Wrench } from "lucide-react";
import { SUBSCRIPTION_PRICE_USD, VERIFICATION_META, formatDate, formatUsd, type Technician, type VerificationStatus } from "@fixnear/core";
import Link from "next/link";
import { Avatar, Card, CardHeader, EmptyState, Rating, StatusBadge, VerifiedBadge, buttonClasses, cn } from "@fixnear/ui";
import { useLocale, type TranslationKey } from "@fixnear/ui/i18n";
import { SignOutButton } from "@/components/session-redirect";
import { LocationPicker } from "./location-picker";
import { ProfileForm } from "./profile-form";

type Props = { technician: Technician & { verificationStatus: VerificationStatus }; email: string; leaderboard?: React.ReactNode };

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-bg px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-2xs text-ink-muted [&_svg]:size-3.5">{icon}{label}</p>
      <p className="tabular mt-0.5 text-base font-semibold">{value}</p>
    </div>
  );
}

export function ProfileView({ technician: me, email, leaderboard }: Props) {
  const { t, locale } = useLocale();
  const v = VERIFICATION_META[me.verificationStatus];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          <Avatar name={me.name} src={me.photoUrl} size="lg" status={me.workStatus} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight sm:text-xl">{me.name}</h1>
              {me.verificationStatus === "approved" && <VerifiedBadge />}
            </div>
            {me.nameKm && <p className="font-khmer text-sm text-ink-muted">{me.nameKm}</p>}
            <p className="mt-1 flex items-center gap-1 text-sm text-ink-muted"><MapPin className="size-3.5" aria-hidden />{me.district}</p>
            <p className="mt-1 text-sm font-medium text-brand">{me.startingPrice != null ? t("prof.priceFrom", { price: formatUsd(me.startingPrice) }) : t("prof.onInspection")}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat icon={<Star />} label={t("prof.reviews")} value={me.reviewCount ? <Rating value={me.rating} count={me.reviewCount} /> : "—"} />
          <Stat icon={<Wrench />} label={t("prof.completedJobs")} value={me.completedJobs.toLocaleString("en-US")} />
          <Stat icon={<BadgeCheck />} label={t("prof.years")} value={me.yearsExperience} />
          <Stat icon={<Clock3 />} label={t("prof.response")} value={me.responseMinutes ? t("prof.minutes", { n: me.responseMinutes }) : "—"} />
        </div>
      </Card>

      {leaderboard}

      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{t("prof.verification")}</h2>
          <StatusBadge tone={v.tone}>{v.label}</StatusBadge>
        </div>
        <p className="mt-1.5 text-sm text-ink-muted">{t(`prof.v.${me.verificationStatus}` as TranslationKey)}</p>
      </Card>

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{t("sub.title")}</h2>
          <p className="mt-0.5 text-xs text-ink-muted">{t("sub.intro", { price: formatUsd(SUBSCRIPTION_PRICE_USD) })}</p>
        </div>
        <Link href="/subscription" className={cn(buttonClasses({ variant: "outline", size: "sm" }), "w-full shrink-0 sm:w-auto")}>{t("sub.manage")}</Link>
      </Card>

      <ProfileForm technician={me} />

      <LocationPicker location={me.baseLocation ?? me.location} />

      <Card>
        <CardHeader title={t("prof.reviews")} description={me.reviewCount ? `${me.rating.toFixed(1)} ★ · ${me.reviewCount}` : undefined} />
        {me.reviews.length === 0 ? (
          <EmptyState title={t("prof.noReviews")} description={t("prof.noReviewsBody")} />
        ) : (
          <ul className="divide-y divide-line border-t border-line">
            {me.reviews.slice(0, 10).map((r) => (
              <li key={r.id} className="px-4 py-3 sm:px-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium">{r.author}</p>
                  <span className="text-2xs text-ink-subtle">{formatDate(r.createdAt, locale)}</span>
                </div>
                <Rating value={r.rating} className="mt-0.5" />
                {r.comment && <p className="mt-1 text-sm text-ink-muted">{r.comment}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-sm font-semibold">{t("prof.account")}</h2>
          <p className="text-sm text-ink-muted">{t("prof.signedInAs", { email })}</p>
        </div>
        <SignOutButton />
      </Card>
    </div>
  );
}
