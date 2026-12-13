"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "../lib/cn";
import { EmptyState, Skeleton } from "./states";

type Props<T> = {
  columns: ColumnDef<T, any>[];
  data: T[];
  globalFilter?: string;
  pageSize?: number;
  loading?: boolean;
  emptyTitle?: string;
  onRowClick?: (row: T) => void;
  /** Card renderer for < md screens. Defaults to header/value pairs. */
  renderMobileRow?: (row: T) => ReactNode;
};

/** Narrowest a column can be dragged to, in px. */
const MIN_COL = 64;
/** Arrow-key step when resizing from the keyboard, in px. */
const KEY_STEP = 16;

/**
 * TanStack-powered table; stacks into cards on phones.
 * Drag a header's right edge to resize: width moves between that column and
 * the next, so the table always fills its box exactly and never overflows.
 * Double-click an edge to reset all columns.
 */
export function DataTable<T>({ columns, data, globalFilter, pageSize = 8, loading, emptyTitle = "No records", onRowClick, renderMobileRow }: Props<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });
  const rows = table.getRowModel().rows;
  const colCount = table.getVisibleLeafColumns().length;

  // Column widths as fractions of the box; null = natural (auto) layout.
  const tableRef = useRef<HTMLTableElement>(null);
  const [sized, setSized] = useState<{ n: number; w: number[] } | null>(null);
  const widths = sized?.n === colCount ? sized.w : null;
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  /** Current column widths as fractions, measured from the header cells. */
  const measure = () => {
    const ths = tableRef.current?.querySelectorAll<HTMLTableCellElement>("thead tr:last-child > th");
    const px = Array.from(ths ?? [], (th) => th.getBoundingClientRect().width);
    const total = px.reduce((a, b) => a + b, 0) || 1;
    return px.map((w) => w / total);
  };
  const boxWidth = () => tableRef.current?.parentElement?.clientWidth || 1;

  /** Move `dPx` of width from column i+1 to column i (negative = the other way). */
  const shift = (start: number[], i: number, dPx: number) => {
    const box = boxWidth();
    const pair = start[i]! + start[i + 1]!;
    const min = Math.min(MIN_COL / box, pair / 2);
    const left = Math.min(Math.max(start[i]! + dPx / box, min), pair - min);
    return start.map((w, j) => (j === i ? left : j === i + 1 ? pair - left : w));
  };

  const onResizeStart = (i: number, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    stopDrag.current?.();
    const start = widths ?? measure();
    const x0 = e.clientX;
    setSized({ n: colCount, w: start });
    const move = (ev: PointerEvent) => setSized({ n: colCount, w: shift(start, i, ev.clientX - x0) });
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      stopDrag.current = null;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    stopDrag.current = stop;
  };

  const onResizeKey = (i: number, e: KeyboardEvent<HTMLElement>) => {
    const d = e.key === "ArrowLeft" ? -KEY_STEP : e.key === "ArrowRight" ? KEY_STEP : 0;
    if (e.key === "Escape" || e.key === "Home") { e.preventDefault(); setSized(null); return; }
    if (!d) return;
    e.preventDefault();
    setSized({ n: colCount, w: shift(widths ?? measure(), i, d) });
  };

  if (loading) {
    return <div className="flex flex-col gap-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
  }
  if (!rows.length) return <EmptyState title={emptyTitle} description="Try adjusting your search or filters." />;

  return (
    <div>
      {/* Desktop/tablet table */}
      <div className="hidden overflow-x-auto md:block">
        <table ref={tableRef} className={cn("w-full text-left text-[13px]", widths && "table-fixed")}>
          {widths && (
            <colgroup>
              {widths.map((w, i) => <col key={i} style={{ width: `${w * 100}%` }} />)}
            </colgroup>
          )}
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-line">
                {hg.headers.map((h, i) => {
                  const sorted = h.column.getIsSorted();
                  const label = typeof h.column.columnDef.header === "string" ? h.column.columnDef.header : `column ${i + 1}`;
                  return (
                    <th key={h.id} scope="col" className={cn("group/th relative h-10 whitespace-nowrap px-4 text-xs font-medium text-ink-subtle first:pl-5 last:pr-5", widths && "overflow-hidden text-ellipsis")}>
                      <span className="inline-flex max-w-full items-center gap-1">
                        {h.isPlaceholder ? null : h.column.getCanSort() ? (
                          <button type="button" onClick={h.column.getToggleSortingHandler()} className="inline-flex min-w-0 max-w-full items-center gap-1 hover:text-ink">
                            <span className="truncate">{flexRender(h.column.columnDef.header, h.getContext())}</span>
                            {sorted === "asc" ? <ArrowUp className="size-3 shrink-0" /> : sorted === "desc" ? <ArrowDown className="size-3 shrink-0" /> : <ArrowUpDown className="size-3 shrink-0 opacity-40" />}
                          </button>
                        ) : (
                          flexRender(h.column.columnDef.header, h.getContext())
                        )}
                        {/* A column's own filter control (e.g. Category), beside its title. */}
                        {(h.column.columnDef.meta as { headerExtra?: ReactNode } | undefined)?.headerExtra}
                      </span>
                      {/* No handle on the last column: its right edge is the box edge. */}
                      {i < hg.headers.length - 1 && (
                        <span
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={`Resize ${label} column`}
                          title="Drag to resize · double-click to reset"
                          tabIndex={0}
                          onPointerDown={(e) => onResizeStart(i, e)}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={() => setSized(null)}
                          onKeyDown={(e) => onResizeKey(i, e)}
                          className="absolute inset-y-0 -right-1.5 z-10 flex w-3 cursor-col-resize touch-none select-none justify-center outline-none after:my-2.5 after:w-px after:bg-line after:transition-colors hover:after:w-0.5 hover:after:bg-brand focus-visible:after:w-0.5 focus-visible:after:bg-brand group-hover/th:after:bg-ink-subtle/40"
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} onClick={onRowClick ? () => onRowClick(r.original) : undefined} className={cn("border-b border-line last:border-0", onRowClick && "cursor-pointer hover:bg-bg")}>
                {r.getVisibleCells().map((c) => (
                  <td key={c.id} className={cn("h-12 whitespace-nowrap px-4 text-ink first:pl-5 last:pr-5", widths && "overflow-hidden text-ellipsis")}>{flexRender(c.column.columnDef.cell, c.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: stacked records */}
      <ul className="flex flex-col divide-y divide-line md:hidden">
        {rows.map((r) => (
          <li key={r.id} onClick={onRowClick ? () => onRowClick(r.original) : undefined} className={cn("px-4 py-3", onRowClick && "cursor-pointer active:bg-bg")}>
            {renderMobileRow ? renderMobileRow(r.original) : (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
                {r.getVisibleCells().map((c) => (
                  <div key={c.id} className="contents">
                    <dt className="text-ink-subtle">{typeof c.column.columnDef.header === "string" ? c.column.columnDef.header : ""}</dt>
                    <dd className="min-w-0 truncate text-right text-ink">{flexRender(c.column.columnDef.cell, c.getContext())}</dd>
                  </div>
                ))}
              </dl>
            )}
          </li>
        ))}
      </ul>

      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-xs text-ink-muted sm:px-5">
          <span className="tabular">
            Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()} · {table.getFilteredRowModel().rows.length} records
          </span>
          <div className="flex gap-1">
            <button type="button" aria-label="Previous page" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()} className="rounded-md border border-line p-1.5 transition-opacity enabled:hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            <button type="button" aria-label="Next page" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()} className="rounded-md border border-line p-1.5 transition-opacity enabled:hover:bg-sunken disabled:cursor-not-allowed disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
