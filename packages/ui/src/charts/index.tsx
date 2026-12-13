"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatUsd } from "@fixnear/core";

/*
 * Single-series charts: one brand hue, no legend (the card title names the
 * series), recessive grid, 4px rounded data-ends, hover tooltip. Never dual-axis:
 * two measures → two charts.
 */

type Common = { data: Record<string, string | number>[]; xKey: string; yKey: string; label: string; money?: boolean; height?: number; layout?: "vertical" | "horizontal" };

const axisTick = { fontSize: 11, fill: "var(--color-ink-subtle)" };
const tooltipStyle = { borderRadius: 10, border: "1px solid var(--color-line)", boxShadow: "var(--shadow-float)", fontSize: 12 };
const fmt = (money?: boolean, compact?: boolean) => (v: number) => (money ? formatUsd(v, { compact }) : new Intl.NumberFormat("en", { notation: compact ? "compact" : "standard" }).format(v));

export function MiniBarChart({ data, xKey, yKey, label, money = true, height = 180, layout = "horizontal" }: Common) {
  const horizontalBars = layout === "vertical";
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout={layout} margin={{ top: 8, right: 8, bottom: 0, left: horizontalBars ? 0 : -8 }} barCategoryGap="28%">
          <CartesianGrid vertical={horizontalBars} horizontal={!horizontalBars} stroke="var(--color-line)" />
          {horizontalBars ? (
            <>
              <XAxis type="number" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={fmt(money, true)} />
              <YAxis type="category" dataKey={xKey} tickLine={false} axisLine={false} tick={axisTick} width={78} />
            </>
          ) : (
            <>
              <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={axisTick} />
              <YAxis tickLine={false} axisLine={false} width={48} tick={axisTick} tickFormatter={fmt(money, true)} />
            </>
          )}
          <Tooltip cursor={{ fill: "var(--color-mint-soft)" }} contentStyle={tooltipStyle} formatter={(v) => [fmt(money)(Number(v)), label]} />
          <Bar dataKey={yKey} fill="var(--color-brand)" radius={horizontalBars ? [0, 4, 4, 0] : [4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendChart({ data, xKey, yKey, label, money = true, height = 220 }: Common) {
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id={`fill-${yKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-brand)" stopOpacity={0.18} />
              <stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={axisTick} />
          <YAxis tickLine={false} axisLine={false} width={48} tick={axisTick} tickFormatter={fmt(money, true)} />
          <Tooltip cursor={{ stroke: "var(--color-line-strong)" }} contentStyle={tooltipStyle} formatter={(v) => [fmt(money)(Number(v)), label]} />
          <Area type="monotone" dataKey={yKey} stroke="var(--color-brand)" strokeWidth={2} fill={`url(#fill-${yKey})`} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--color-surface)" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
