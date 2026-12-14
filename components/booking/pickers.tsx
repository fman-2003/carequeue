"use client";

import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * The day and time pickers of the booking page. Each choice is a real
 * radio input, hidden but kept for the keyboard (arrow keys move the
 * choice) and screen readers; the visible tile is its label.
 */

/** `off`: the clinic is open but the chosen doctor does not work that day. */
export type DaySummary = { date: string; open: boolean; off?: boolean; free: number };
export type SlotOption = { timeSlot: string; available: boolean };

const dayFormat = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-NG", { ...options, timeZone: "UTC" });
const WEEKDAY = dayFormat({ weekday: "short" });
const MONTH = dayFormat({ month: "short" });
const FULL_DAY = dayFormat({ weekday: "long", day: "numeric", month: "long" });
/** "2026-12-07" read as that calendar day (noon UTC, so no time zone can move it). */
const asDate = (ymd: string) => new Date(`${ymd}T12:00:00Z`);

function Tile({
  name,
  value,
  checked,
  disabled,
  label,
  onChange,
  className,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: (value: string) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "relative flex flex-col items-center justify-center rounded-lg border text-center transition-colors",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background",
        checked
          ? "border-primary bg-primary text-primary-foreground"
          : disabled
            ? "cursor-not-allowed border-transparent bg-muted/60 text-muted-foreground"
            : "cursor-pointer border-border bg-card hover:border-primary/60",
        className,
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onChange(value)}
        aria-label={label}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/** Two weeks of days, each with how many slots are still free. */
export function DayStrip({
  days,
  value,
  onChange,
}: {
  days: DaySummary[] | undefined;
  value: string;
  onChange: (date: string) => void;
}) {
  if (!days) {
    return (
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" aria-busy="true" aria-label="Loading days">
        {Array.from({ length: 14 }, (_, i) => (
          <Skeleton key={i} className="h-[4.5rem] rounded-lg" />
        ))}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label="Day" className="grid grid-cols-4 gap-2 sm:grid-cols-7">
      {days.map((d) => {
        const date = asDate(d.date);
        const note = !d.open ? "Closed" : d.off ? "Doctor off" : d.free === 0 ? "Full" : `${d.free} free`;
        const checked = value === d.date;
        return (
          <Tile
            key={d.date}
            name="day"
            value={d.date}
            checked={checked}
            disabled={!d.open || !!d.off || d.free === 0}
            label={`${FULL_DAY.format(date)}, ${note}`}
            onChange={onChange}
            className="h-[4.5rem] gap-0.5"
          >
            <span className={cn("text-[11px] uppercase tracking-wide", !checked && "text-muted-foreground")}>{WEEKDAY.format(date)}</span>
            <span className="font-heading text-lg leading-none tabular-nums">
              {date.getUTCDate()}
              {date.getUTCDate() === 1 && <span className="ml-0.5 text-xs">{MONTH.format(date)}</span>}
            </span>
            <span className={cn("text-[11px]", !checked && d.open && !d.off && d.free > 0 && "text-success-text")}>{note}</span>
          </Tile>
        );
      })}
    </div>
  );
}

/** One day's times, morning and afternoon apart. Taken times stay visible, greyed. */
export function SlotGrid({
  slots,
  value,
  onChange,
}: {
  slots: SlotOption[] | undefined;
  value: string;
  onChange: (timeSlot: string) => void;
}) {
  if (!slots) {
    return (
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-busy="true" aria-label="Loading times">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-10 rounded-lg" />
        ))}
      </div>
    );
  }
  const groups = [
    { label: "Morning", items: slots.filter((s) => s.timeSlot < "12:00") },
    { label: "Afternoon", items: slots.filter((s) => s.timeSlot >= "12:00") },
  ].filter((g) => g.items.length > 0);

  return (
    <div role="radiogroup" aria-label="Time" className="space-y-4">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-2 text-xs font-medium text-muted-foreground">{group.label}</p>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
            {group.items.map((s) => {
              const start = s.timeSlot.slice(0, 5);
              return (
                <Tile
                  key={s.timeSlot}
                  name="time"
                  value={s.timeSlot}
                  checked={value === s.timeSlot}
                  disabled={!s.available}
                  label={s.available ? start : `${start}, not available`}
                  onChange={onChange}
                  className="h-10"
                >
                  <span className={cn("font-mono text-sm tabular-nums", !s.available && "line-through")}>{start}</span>
                </Tile>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
