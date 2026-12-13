"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { EmptyState, buttonClasses } from "@fixnear/ui";
import { MobilePageHeader } from "./customer-shell";

/** Honest placeholder for screens scheduled in a later roadmap phase. */
export function PhasePlaceholder({ title, phase, description, icon }: { title: string; phase: string; description: string; icon: ReactNode }) {
  return (
    <>
      <MobilePageHeader title={title} />
      <div className="mx-auto max-w-3xl px-4 pt-8 sm:px-6">
        <h1 className="mb-4 hidden text-xl font-semibold tracking-tight md:block">{title}</h1>
        <div className="rounded-2xl border border-line bg-surface">
          <EmptyState icon={icon} title={`${title} arrives in ${phase}`} description={description} action={<Link href="/" className={buttonClasses({ variant: "outline" })}>Back to map</Link>} />
        </div>
      </div>
    </>
  );
}
