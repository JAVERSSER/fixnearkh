"use client";

import { useMemo, useState } from "react";
import { createColumnHelper } from "@tanstack/react-table";
import { formatCreatedAt, formatDate, formatUsd } from "@fixnear/core";
import { Chip, DataTable, FilterBar, StatusBadge } from "@fixnear/ui";
import { CategoryFilter, countCategories } from "./category-filter";
import { useUrlSearch } from "@/lib/use-url-search";

type Tone = "neutral" | "info" | "progress" | "success" | "warning" | "danger";
export type Badge = { label: string; tone: Tone };
export type Cell = string | number | boolean | null | Badge | string[];
export type Row = { id: string } & Record<string, Cell>;

/**
 * Serializable column spec, so server pages can describe a table without
 * passing functions to this client component.
 */
export type Column = {
  key: string;
  header: string;
  /** map: a "lat,lng" string, shown as coordinates linking to Google Maps. */
  kind?: "text" | "strong" | "number" | "usd" | "date" | "day" | "badge" | "bool" | "tags" | "rating" | "map";
  align?: "start" | "end";
};

export type Filter = { label: string; key: string; values: string[] | null };

function render(kind: Column["kind"], v: Cell) {
  if (v === null || v === undefined || v === "") return <span className="text-ink-subtle">—</span>;
  switch (kind) {
    case "strong": return <span className="font-medium text-ink">{String(v)}</span>;
    case "number": return <span className="tabular">{Number(v).toLocaleString("en-US")}</span>;
    case "usd": return <span className="tabular">{formatUsd(Number(v))}</span>;
    case "date": return <span className="tabular text-ink-muted">{formatCreatedAt(String(v))}</span>;
    case "day": return <span className="tabular text-ink-muted">{formatDate(String(v))}</span>;
    case "rating": return <span className="tabular text-ink-muted">{Number(v) > 0 ? `${Number(v).toFixed(1)} ★` : "—"}</span>;
    case "bool": return v ? <StatusBadge tone="success">Yes</StatusBadge> : <StatusBadge tone="neutral">No</StatusBadge>;
    case "badge": { const b = v as Badge; return <StatusBadge tone={b.tone}>{b.label}</StatusBadge>; }
    case "map": {
      const [lat, lng] = String(v).split(",").map(Number);
      return (
        <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer" className="tabular whitespace-nowrap text-brand hover:underline" title="Open in Google Maps">
          {lat!.toFixed(4)}, {lng!.toFixed(4)} ↗
        </a>
      );
    }
    case "tags": return <span className="block max-w-[220px] truncate text-ink-muted" title={(v as string[]).join(", ")}>{(v as string[]).join(", ")}</span>;
    default: return <span className="block max-w-[260px] truncate" title={String(v)}>{String(v)}</span>;
  }
}

/** Sort/search value for a cell. */
const plain = (v: Cell) => (v && typeof v === "object" && !Array.isArray(v) ? v.label : Array.isArray(v) ? v.join(", ") : v);

const col = createColumnHelper<Row>();

export function RecordTable({ columns, rows, filters, tagFilter, searchPlaceholder = "Search…", emptyTitle = "No records", pageSize = 10 }: {
  columns: Column[];
  rows: Row[];
  filters?: Filter[];
  /** Adds a Category dropdown listing each distinct value of this column (a "tags" list or plain text) with its row count. */
  tagFilter?: {
    key: string;
    label: string;
    /** A value that means "every category" (e.g. "All categories"): such rows count for, and match, each of `all`. */
    matchAll?: string;
    /** Every category, used for `matchAll` rows. */
    all?: string[];
  };
  searchPlaceholder?: string;
  emptyTitle?: string;
  pageSize?: number;
}) {
  const [search, setSearch] = useUrlSearch();
  const [active, setActive] = useState(0);
  const [tag, setTag] = useState<string | null>(null);
  const f = filters?.[active];
  const byStatus = f?.values ? rows.filter((r) => f.values!.includes(String(plain(r[f.key] ?? null)))) : rows;
  // A "tags" column (several categories) or a plain text column (one category per row).
  const tagsOf = (r: Row): string[] => {
    const v = tagFilter ? r[tagFilter.key] : null;
    const tags = Array.isArray(v) ? v : typeof v === "string" && v ? [v] : [];
    return tagFilter?.matchAll && tags.includes(tagFilter.matchAll) ? (tagFilter.all ?? []) : tags;
  };
  // Counts follow the status filter, so "Approved" + "Plumbing" tells how many approved plumbers there are.
  const tagCounts = tagFilter ? countCategories(byStatus, tagsOf) : [];
  const data = tag ? byStatus.filter((r) => tagsOf(r).includes(tag)) : byStatus;
  // The filter sits in its column's header; phones have no headers, so it shows in the filter bar there.
  const inColumn = !!tagFilter && columns.some((c) => c.key === tagFilter.key);
  const tagControl = (compact: boolean) =>
    tagFilter && <CategoryFilter compact={compact} label={tagFilter.label} counts={tagCounts} total={byStatus.length} value={tag} onChange={setTag} />;
  const headerFilter = inColumn ? tagControl(true) : null;
  const defs = useMemo(
    () =>
      columns.map((c) =>
        col.accessor((r) => plain(r[c.key] ?? null) as string | number, {
          id: c.key,
          header: c.header,
          cell: (ctx) => <div className={c.align === "end" ? "text-right" : undefined}>{render(c.kind, ctx.row.original[c.key] ?? null)}</div>,
          sortingFn: c.kind === "number" || c.kind === "usd" || c.kind === "rating" ? "basic" : "alphanumeric",
          meta: tagFilter && c.key === tagFilter.key ? { headerExtra: headerFilter } : undefined,
        }),
      ),
    // headerFilter changes with the filter's state, so the header shows it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, tagFilter?.key, tag, tagCounts.map(([c, n]) => `${c}:${n}`).join("|"), byStatus.length],
  );

  const chips = filters?.map((x, i) => (
    <Chip key={x.label} active={active === i} onClick={() => setActive(i)} count={x.values ? rows.filter((r) => x.values!.includes(String(plain(r[x.key] ?? null)))).length : rows.length}>
      {x.label}
    </Chip>
  ));

  return (
    <>
      <div className="border-b border-line px-4 py-3 sm:px-5">
        <FilterBar
          search={search}
          onSearch={setSearch}
          placeholder={searchPlaceholder}
          actions={tagFilter && <div className={inColumn ? "md:hidden" : undefined}>{tagControl(false)}</div>}
        >
          {chips}
        </FilterBar>
      </div>
      <DataTable columns={defs} data={data} globalFilter={search} pageSize={pageSize} emptyTitle={emptyTitle} />
    </>
  );
}
