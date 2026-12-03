/** Number and change formatting shared by the dashboard cards. */

const number = new Intl.NumberFormat("en-NG");

export const formatNumber = (value: number) => number.format(value);

/** 0.123 -> "12%". Null (no data to divide) -> "–". */
export const formatPercent = (ratio: number | null | undefined, digits = 0) =>
  ratio == null ? "–" : `${(ratio * 100).toFixed(digits)}%`;

/** "2026-12-03" -> "3 Dec" (a calendar day, so it is read in UTC). */
export const shortDate = (ymd: string | Date) =>
  new Date(typeof ymd === "string" ? `${ymd.slice(0, 10)}T00:00:00Z` : ymd).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

export type Trend = { text: string; direction: "up" | "down" | "flat"; good: boolean | null };

/**
 * How a figure moved against the previous period. Counts change in percent
 * ("+12%"); rates change in percentage points ("+1.5 pts"), because "the
 * no-show rate rose 50%" from 2% to 3% would mislead. Null when there is
 * nothing to compare with.
 */
export function trendOf(
  value: number | null,
  previous: number | null,
  { kind, lowerIsBetter = false }: { kind: "count" | "rate"; lowerIsBetter?: boolean },
): Trend | null {
  if (value == null || previous == null) return null;
  let change: number;
  let text: string;
  if (kind === "rate") {
    change = (value - previous) * 100;
    text = `${Math.abs(change).toFixed(1)} pts`;
  } else {
    if (previous === 0) return null;
    change = (value - previous) / previous;
    text = `${Math.round(Math.abs(change) * 100)}%`;
  }
  const flat = Math.abs(change) < (kind === "rate" ? 0.05 : 0.005);
  const direction = flat ? "flat" : change > 0 ? "up" : "down";
  return {
    text: flat ? "No change" : `${change > 0 ? "+" : "−"}${text}`,
    direction,
    good: flat ? null : direction === "up" ? !lowerIsBetter : lowerIsBetter,
  };
}
