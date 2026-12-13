"use client";

import Link from "next/link";
import { ArrowLeft, CalendarDays, MessageCircle, MessagesSquare, Phone } from "lucide-react";
import { formatDate } from "@fixnear/core";
import { Avatar, Card } from "@fixnear/ui";
import { useLocale } from "@fixnear/ui/i18n";

/** JSON from customer_profile() in supabase/migrations/0010_chat_profiles.sql. */
export interface CustomerProfile {
  id: string;
  name: string;
  avatar_url: string | null;
  member_since: string;
  conversation_id: string;
  chat_started: string;
  last_activity: string | null;
  message_count: number;
  call_count: number;
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-bg px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-2xs text-ink-muted [&_svg]:size-3.5">{icon}{label}</p>
      <p className="tabular mt-0.5 text-base font-semibold">{value}</p>
    </div>
  );
}

export function CustomerProfileView({ customer: c }: { customer: CustomerProfile }) {
  const { t, locale } = useLocale();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <Link href="/messages" className="flex w-fit items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> {t("nav.messages")}
      </Link>

      <Card className="p-4 sm:p-5">
        <div className="flex items-start gap-4">
          <Avatar name={c.name} src={c.avatar_url ?? undefined} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">{c.name}</h1>
            <p className="mt-0.5 text-sm text-ink-muted">Customer</p>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
              <CalendarDays className="size-3.5" aria-hidden /> Member since {formatDate(c.member_since, locale)}
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat icon={<MessagesSquare />} label="Chatting since" value={formatDate(c.chat_started, locale)} />
          <Stat icon={<MessageCircle />} label="Messages" value={c.message_count.toLocaleString("en-US")} />
          <Stat icon={<Phone />} label="Calls" value={c.call_count.toLocaleString("en-US")} />
        </div>
      </Card>

      <p className="px-1 text-xs text-ink-subtle">Customers&apos; email and phone stay private. Ask in chat for the address or contact details you need for the job.</p>
    </div>
  );
}
