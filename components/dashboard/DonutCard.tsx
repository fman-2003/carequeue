"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { DataCard, EmptyNote } from "./DataCard";
import { formatNumber } from "./format";

/*
 * Parts of a whole (bookings by status). Adapted from SalesByCategoryCard in
 * the 21st.dev "Admin Dashboard Cards" suite (id 45805): a plain SVG donut
 * with the total in the hole and a legend that lights its slice. Changed:
 * the legend rows are the only tab stops (not every slice as well), each row
 * shows its count and share so colour is never the only key, and slices
 * have a 2px gap.
 */

export type Slice = { label: string; value: number; color: string };

const SIZE = 180;
const C = SIZE / 2;
const OUTER = 78;
const INNER = 52;

function arc(start: number, end: number) {
  const point = (r: number, a: number) => `${C + r * Math.cos(a)} ${C + r * Math.sin(a)}`;
  const large = end - start > Math.PI ? 1 : 0;
  return `M ${point(OUTER, start)} A ${OUTER} ${OUTER} 0 ${large} 1 ${point(OUTER, end)} L ${point(INNER, end)} A ${INNER} ${INNER} 0 ${large} 0 ${point(INNER, start)} Z`;
}

export function DonutCard({
  title,
  description,
  slices,
  totalLabel = "Total",
  loading,
}: {
  title: string;
  description?: string;
  slices: Slice[];
  totalLabel?: string;
  loading?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const share = (value: number) => (total ? (value / total) * 100 : 0);

  // Each slice starts where the ones before it end, from 12 o'clock.
  const turn = (value: number) => (total ? (value / total) * Math.PI * 2 : 0);
  const paths = slices.map((s, i) => {
    const start = -Math.PI / 2 + turn(slices.slice(0, i).reduce((sum, p) => sum + p.value, 0));
    const end = start + turn(s.value);
    // A whole circle cannot be drawn as one arc; stop a hair short.
    return s.value === total ? arc(start, end - 0.0001) : arc(start, end);
  });
  const shown = active !== null ? slices[active] : null;

  return (
    <DataCard title={title} description={description} loading={loading}>
      {total === 0 ? (
        <EmptyNote>Nothing to show for this period.</EmptyNote>
      ) : (
        // @container: the layout follows the card's own width, not the
        // screen's, so the legend never gets squeezed in a narrow column.
        <div className="@container flex-1">
          <div className="flex flex-col items-center gap-5 @md:flex-row">
            <div className="relative shrink-0">
              <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
                {slices.map((s, i) =>
                  s.value > 0 ? (
                    <path
                      key={s.label}
                      d={paths[i]}
                      fill={s.color}
                      stroke="var(--card)"
                      strokeWidth="2"
                      className="transition-opacity duration-150"
                      style={{
                        opacity: active === null || active === i ? 1 : 0.35,
                      }}
                      onPointerEnter={() => setActive(i)}
                      onPointerLeave={() => setActive(null)}
                    />
                  ) : null,
                )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-heading text-2xl leading-none tabular-nums">
                  {formatNumber(shown ? shown.value : total)}
                </span>
                <span className="mt-1 max-w-24 truncate text-xs text-muted-foreground">{shown ? shown.label : totalLabel}</span>
              </div>
            </div>

            <ul className="w-full min-w-0 space-y-1" aria-label={`${title}, ${formatNumber(total)} in total`}>
              {slices.map((s, i) => (
                <li key={s.label}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors",
                      active === i ? "bg-muted" : "hover:bg-muted/60",
                    )}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} aria-hidden="true" />
                      <span className="truncate">{s.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums">
                      {formatNumber(s.value)} <span className="text-muted-foreground">· {share(s.value).toFixed(0)}%</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </DataCard>
  );
}
