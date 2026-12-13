"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { getCategory, type CategorySlug } from "@fixnear/core";
import { CategoryFilter } from "./category-filter";

const labelOf = (c: string) => getCategory(c as CategorySlug)?.en ?? c;

/**
 * Category dropdown for pages computed on the server (Dashboard, Analytics):
 * the choice goes in the URL as ?category=, keeping the page's other params.
 */
export function UrlCategoryFilter({ path, params = {}, value, counts, total }: {
  path: string;
  /** Other query params to keep, e.g. { range: "30" }. */
  params?: Record<string, string>;
  value: string | null;
  counts: [string, number][];
  total: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (c: string | null) => {
    const q = new URLSearchParams(params);
    if (c) q.set("category", c);
    const qs = q.toString();
    startTransition(() => router.push(qs ? `${path}?${qs}` : path, { scroll: false }));
  };
  return (
    <div className={pending ? "opacity-60 transition-opacity" : undefined} aria-busy={pending}>
      <CategoryFilter counts={counts} total={total} value={value} labelOf={labelOf} onChange={go} />
    </div>
  );
}
