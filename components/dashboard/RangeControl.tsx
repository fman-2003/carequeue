"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import type { AnalyticsRange } from "@/lib/services/analytics.service";

/*
 * The period picker. Adapted from the range control of the 21st.dev
 * "Dashboard Shell" (id 43212): a radio group where the arrow keys move the
 * choice (one tab stop for the whole group), with a sliding background.
 */

const RANGES: { id: AnalyticsRange; label: string; long: string }[] = [
  { id: "7d", label: "7 days", long: "Last 7 days" },
  { id: "30d", label: "30 days", long: "Last 30 days" },
  { id: "90d", label: "90 days", long: "Last 90 days" },
];

export function RangeControl({ value, onChange }: { value: AnalyticsRange; onChange: (range: AnalyticsRange) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const index = Math.max(0, RANGES.findIndex((r) => r.id === value));

  const onKeyDown = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = {
      ArrowRight: (index + 1) % RANGES.length,
      ArrowDown: (index + 1) % RANGES.length,
      ArrowLeft: (index - 1 + RANGES.length) % RANGES.length,
      ArrowUp: (index - 1 + RANGES.length) % RANGES.length,
      Home: 0,
      End: RANGES.length - 1,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    onChange(RANGES[moves[e.key]].id);
    refs.current[moves[e.key]]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Period"
      onKeyDown={onKeyDown}
      className="relative inline-grid grid-cols-3 rounded-lg border border-border bg-muted p-0.5"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-md bg-card shadow-card ring-1 ring-border transition-transform duration-200 ease-out motion-reduce:transition-none"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {RANGES.map((r, i) => (
        <button
          key={r.id}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={r.id === value}
          aria-label={r.long}
          tabIndex={r.id === value ? 0 : -1}
          onClick={() => onChange(r.id)}
          className={cn(
            "relative z-10 h-9 min-w-20 rounded-md px-3 text-[13px] font-medium transition-colors",
            r.id === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
