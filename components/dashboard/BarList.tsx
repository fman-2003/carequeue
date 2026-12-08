import { DataCard, EmptyNote } from "./DataCard";

/*
 * A ranked list with one bar each (no-show rate per doctor, risk bands).
 * Adapted from TopSellingProductsCard in the 21st.dev "Admin Dashboard
 * Cards" suite (id 45805). Changed: every bar is one colour, because the
 * colour stands for the measure, not for a rank; the original painted
 * each rank a different hue.
 */

export type BarRow = { id: string; label: string; value: number; display: string; note?: string };

export function BarList({
  title,
  description,
  rows,
  max,
  measure,
  empty = "Nothing to show yet.",
  loading,
}: {
  title: string;
  description?: string;
  rows: BarRow[];
  /** The value a full bar stands for (1 for rates). Defaults to the largest row. */
  max?: number;
  /** What the bar measures, for screen readers ("no-show rate"). */
  measure: string;
  empty?: string;
  loading?: boolean;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <DataCard title={title} description={description} loading={loading}>
      {rows.length === 0 ? (
        <EmptyNote>{empty}</EmptyNote>
      ) : (
        <ul className="space-y-3.5">
          {rows.map((row) => (
            <li key={row.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">
                  {row.label}
                  {row.note && <span className="ml-2 text-xs text-muted-foreground">{row.note}</span>}
                </span>
                <span className="shrink-0 font-mono text-[13px] tabular-nums">{row.display}</span>
              </div>
              <div
                role="meter"
                aria-label={`${row.label}: ${measure} ${row.display}`}
                aria-valuemin={0}
                aria-valuemax={top}
                aria-valuenow={row.value}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-chart-1 transition-[width] duration-500 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, (row.value / top) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </DataCard>
  );
}
