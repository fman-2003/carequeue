"use client";

import { useState } from "react";
import { DataCard, EmptyNote } from "./DataCard";

/*
 * Bookings by weekday and hour, built by hand (no chart library): a real
 * <table>, so screen readers get every number, coloured on one hue from
 * light (few) to dark (many). Replaces the old chart.js scatter version.
 */

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
/** Share of the accent mixed into the card colour, per step (0 = none). */
const STEPS = [0, 18, 38, 62, 88];

const hourOf = (time: string) => Number(time.slice(0, 2));
const stepOf = (count: number, max: number) => (count === 0 ? 0 : Math.max(1, Math.ceil((count / max) * (STEPS.length - 1))));
const fill = (step: number) =>
  step === 0 ? "var(--muted)" : `color-mix(in oklab, var(--chart-1) ${STEPS[step]}%, var(--card))`;

export function PeakHoursHeatmap({
  openingTime,
  closingTime,
  workingDays,
  cells,
  loading,
}: {
  openingTime: string;
  closingTime: string;
  workingDays: number[];
  cells: { day: number; hour: number; count: number }[];
  loading?: boolean;
}) {
  const [hover, setHover] = useState<{ day: number; hour: number; count: number } | null>(null);

  const days = WEEK_ORDER.filter((d) => workingDays.includes(d));
  const first = hourOf(openingTime);
  const last = Math.max(first, hourOf(closingTime) - (closingTime.endsWith(":00") ? 1 : 0));
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const countAt = (day: number, hour: number) => cells.find((c) => c.day === day && c.hour === hour)?.count ?? 0;
  const max = Math.max(1, ...cells.map((c) => c.count));
  const busiest = cells.reduce<(typeof cells)[number] | null>((best, c) => (!best || c.count > best.count ? c : best), null);

  return (
    <DataCard
      title="Busy hours"
      description="Bookings by weekday and start hour, Lagos time"
      loading={loading}
      footer={
        busiest && (
          <span>
            Busiest: <span className="font-medium text-foreground">{DAY_NAMES[busiest.day]} {String(busiest.hour).padStart(2, "0")}:00</span>, {busiest.count} bookings
          </span>
        )
      }
    >
      {cells.length === 0 ? (
        <EmptyNote>No bookings in this period yet.</EmptyNote>
      ) : (
        <>
          <p className="mb-2 h-5 text-[13px] text-muted-foreground" aria-hidden="true">
            {hover ? (
              <>
                <span className="font-medium text-foreground">
                  {DAY_NAMES[hover.day]} {String(hover.hour).padStart(2, "0")}:00
                </span>{" "}
                · {hover.count} booking{hover.count === 1 ? "" : "s"}
              </>
            ) : (
              "Point at a square to read it."
            )}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-0.5 text-[11px]" onPointerLeave={() => setHover(null)}>
              <caption className="sr-only">Bookings by weekday (rows) and start hour (columns)</caption>
              <thead>
                <tr>
                  <th scope="col" className="w-9">
                    <span className="sr-only">Day</span>
                  </th>
                  {hours.map((h) => (
                    <th key={h} scope="col" className="pb-1 text-center font-normal text-muted-foreground">
                      {h % 2 === first % 2 ? String(h).padStart(2, "0") : <span className="sr-only">{h}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day}>
                    <th scope="row" className="pr-2 text-left font-normal text-muted-foreground">
                      {DAY_NAMES[day]}
                    </th>
                    {hours.map((hour) => {
                      const count = countAt(day, hour);
                      return (
                        <td
                          key={hour}
                          className="h-7 min-w-6 rounded-[4px] transition-[filter] hover:brightness-90"
                          style={{ backgroundColor: fill(stepOf(count, max)) }}
                          onPointerEnter={() => setHover({ day, hour, count })}
                        >
                          <span className="sr-only">{count}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-end gap-1.5 text-xs text-muted-foreground" aria-hidden="true">
            Fewer
            {STEPS.map((_, step) => (
              <span key={step} className="size-3 rounded-[3px]" style={{ backgroundColor: fill(step) }} />
            ))}
            More
          </div>
        </>
      )}
    </DataCard>
  );
}
