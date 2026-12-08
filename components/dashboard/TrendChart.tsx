"use client";

import { useCallback, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DataCard, EmptyNote } from "./DataCard";
import { formatNumber } from "./format";

/*
 * Bookings per day against the same days of the previous period. Adapted
 * from RevenueOverviewCard in the 21st.dev "Admin Dashboard Cards" suite
 * (id 45805): plain SVG (no chart library), one tooltip for both periods,
 * arrow-key scrubbing read out to screen readers, a table view.
 *
 * Changed: bars instead of lines. Each day is a separate count, and clinics
 * close at weekends, so a line zig-zagged to 0 twice a week and suggested a
 * trend between days that does not exist. Each day shows a green bar (this
 * period) inside a wider grey bar (the same day of the previous period).
 * The chart is drawn at its real width, so text stays 10px on a phone.
 */

export type TrendPoint = { label: string; value: number; previous: number };

const MIN_H = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 36 };

/**
 * Y-axis lines in whole, round steps (1, 2 or 5 times a power of 10), at
 * most 5 of them: 13 -> 0 5 10 15, 7 -> 0 2 4 6 8, 140 -> 0 50 100 150.
 */
function niceTicks(value: number) {
  const rough = Math.max(1, value / 4);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const top = Math.max(step, Math.ceil(value / step) * step);
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/**
 * The element's size in pixels, kept up to date as it resizes. A callback
 * ref (not useEffect) because the chart box only appears after loading and
 * comes back after "Show table"; React 19 runs the returned cleanup when the
 * element goes away.
 */
function useSize(initial: { width: number; height: number }) {
  const [size, setSize] = useState(initial);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: Math.round(entry.contentRect.width), height: Math.round(entry.contentRect.height) }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

export function TrendChart({
  title,
  description,
  points,
  loading,
  className,
  seriesLabel = "This period",
}: {
  title: string;
  description?: string;
  points: TrendPoint[];
  loading?: boolean;
  className?: string;
  seriesLabel?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const [boxRef, size] = useSize({ width: 640, height: MIN_H });

  // The box fills the card (it may be stretched to match a card beside it);
  // the SVG is placed inside it, so its size never feeds back into the box.
  const W = Math.max(size.width, 260);
  const H = Math.max(size.height, MIN_H);
  const INNER_H = H - PAD.top - PAD.bottom;
  const innerW = W - PAD.left - PAD.right;
  const band = innerW / Math.max(points.length, 1);
  const ticks = niceTicks(Math.max(1, ...points.flatMap((p) => [p.value, p.previous])));
  const max = ticks[ticks.length - 1];
  const center = (i: number) => PAD.left + band * (i + 0.5);
  const y = (v: number) => PAD.top + INNER_H - (v / max) * INNER_H;
  const outer = Math.max(2, band * 0.72);
  const inner = Math.max(1.5, band * 0.42);
  const labelEvery = Math.ceil(points.length / (W < 480 ? 4 : 7));
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const prevTotal = points.reduce((sum, p) => sum + p.previous, 0);
  const point = active !== null ? points[active] : null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    const last = points.length - 1;
    const keys: Record<string, () => number | null> = {
      ArrowRight: () => (active === null || active >= last ? 0 : active + 1),
      ArrowLeft: () => (active === null || active <= 0 ? last : active - 1),
      Home: () => 0,
      End: () => last,
      Escape: () => null,
    };
    if (!keys[e.key] || !points.length) return;
    e.preventDefault();
    setActive(keys[e.key]());
  };

  return (
    <DataCard
      title={title}
      description={description}
      loading={loading}
      className={className}
      action={
        points.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            {asTable ? "Show chart" : "Show table"}
          </Button>
        )
      }
      footer={
        points.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Total <span className="font-mono font-medium text-foreground">{formatNumber(total)}</span> · before{" "}
              <span className="font-mono">{formatNumber(prevTotal)}</span>
            </span>
            <span className="flex items-center gap-4" aria-hidden={asTable}>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-chart-1" /> {seriesLabel}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-chart-muted opacity-50" /> Previous period
              </span>
            </span>
          </div>
        )
      }
    >
      {points.length === 0 ? (
        <EmptyNote>No bookings in this period yet.</EmptyNote>
      ) : asTable ? (
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Day</th>
                <th className="py-2 text-right font-medium">{seriesLabel}</th>
                <th className="py-2 text-right font-medium">Previous period</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {points.map((p) => (
                <tr key={p.label}>
                  <td className="py-1.5">{p.label}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{formatNumber(p.value)}</td>
                  <td className="py-1.5 text-right font-mono tabular-nums text-muted-foreground">{formatNumber(p.previous)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={boxRef} className="relative min-h-[220px] flex-1">
          <p className="sr-only" aria-live="polite">
            {point ? `${point.label}: ${point.value} bookings, previous period ${point.previous}` : ""}
          </p>
          <svg
            width={W}
            height={H}
            viewBox={`0 0 ${W} ${H}`}
            className="absolute inset-0 touch-pan-y select-none rounded-md"
            tabIndex={0}
            role="img"
            aria-label={`${title}. ${formatNumber(total)} in total. Use the left and right arrow keys to read each day.`}
            onKeyDown={onKeyDown}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeWidth="1" />
                <text x={PAD.left - 8} y={y(tick) + 3.5} textAnchor="end" className="fill-muted-foreground font-mono text-[10px]">
                  {formatNumber(tick)}
                </text>
              </g>
            ))}

            {active !== null && (
              <rect x={PAD.left + band * active} y={PAD.top} width={band} height={INNER_H} rx="3" fill="var(--muted)" />
            )}

            {points.map((p, i) => (
              <g key={p.label} opacity={active === null || active === i ? 1 : 0.55}>
                {p.previous > 0 && (
                  <rect
                    x={center(i) - outer / 2}
                    y={y(p.previous)}
                    width={outer}
                    height={y(0) - y(p.previous)}
                    rx="1.5"
                    fill="var(--chart-muted)"
                    opacity="0.45"
                  />
                )}
                {p.value > 0 && (
                  <rect
                    x={center(i) - inner / 2}
                    y={y(p.value)}
                    width={inner}
                    height={y(0) - y(p.value)}
                    rx="1.5"
                    fill="var(--chart-1)"
                  />
                )}
              </g>
            ))}

            {points.map((p, i) =>
              // Every nth day, plus the last day; a regular label too close to the last one is skipped.
              (i % labelEvery === 0 && points.length - 1 - i >= labelEvery / 2) || i === points.length - 1 ? (
                <text
                  key={p.label}
                  x={center(i)}
                  y={H - 8}
                  textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
                  className={cn("fill-muted-foreground text-[10px]", active === i && "fill-foreground font-medium")}
                >
                  {p.label}
                </text>
              ) : null,
            )}

            {/* Full-height invisible strips: the pointer only has to be near a day. */}
            {points.map((p, i) => (
              <rect
                key={`hit-${p.label}`}
                x={PAD.left + band * i}
                y={PAD.top}
                width={band}
                height={INNER_H}
                fill="transparent"
                onPointerEnter={() => setActive(i)}
              />
            ))}
          </svg>

          {point && active !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 -translate-x-1/2 -translate-y-full rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-medium"
              style={{ left: Math.min(Math.max(center(active), 70), W - 70) }}
            >
              <p className="mb-1 font-medium">{point.label}</p>
              <p className="flex items-center gap-2">
                <span className="size-2 rounded-sm bg-chart-1" />
                <span className="font-mono font-semibold tabular-nums">{formatNumber(point.value)}</span>
                <span className="text-muted-foreground">{seriesLabel.toLowerCase()}</span>
              </p>
              <p className="flex items-center gap-2">
                <span className="size-2 rounded-sm bg-chart-muted opacity-50" />
                <span className="font-mono tabular-nums">{formatNumber(point.previous)}</span>
                <span className="text-muted-foreground">previous</span>
              </p>
            </div>
          )}
        </div>
      )}
    </DataCard>
  );
}
