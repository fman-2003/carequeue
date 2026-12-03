import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { Trend } from "./format";

/*
 * A headline figure. Adapted from the StatCard and MetricTrend of the 21st.dev
 * "Admin Dashboard Cards" suite (id 45805): the accent line on top, the trend
 * pill, the skeleton. The pill carries an arrow and words, never colour alone.
 */

export function TrendPill({ trend }: { trend: Trend }) {
  const Icon = trend.direction === "up" ? ArrowUpRight : trend.direction === "down" ? ArrowDownRight : Minus;
  const tone =
    trend.good === null
      ? "bg-muted text-muted-foreground"
      : trend.good
        ? "bg-success-light text-success-text"
        : "bg-error-light text-error-text";
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", tone)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {trend.text}
      <span className="sr-only">{trend.good === null ? "" : trend.good ? " (better)" : " (worse)"} against the previous period</span>
    </span>
  );
}

export function StatCard({
  label,
  value,
  trend,
  hint,
  icon: Icon,
  href,
  loading = false,
}: {
  label: string;
  value: React.ReactNode;
  trend?: Trend | null;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  /** A card that opens a page lifts on hover; a plain one stays put. */
  href?: string;
  loading?: boolean;
}) {
  const body = loading ? (
    <div className="space-y-3" aria-busy="true" aria-label={`Loading ${label}`}>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-20" />
      <Skeleton className="h-3 w-28" />
    </div>
  ) : (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-muted-foreground">{label}</p>
          <p className="mt-1.5 font-heading text-2xl leading-none tabular-nums sm:text-3xl">{value}</p>
        </div>
        {Icon && (
          <span className="hidden size-9 shrink-0 place-items-center rounded-lg bg-accent text-primary sm:grid" aria-hidden="true">
            <Icon className="size-[18px]" />
          </span>
        )}
      </div>
      {(trend || hint) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          {trend && <TrendPill trend={trend} />}
          {hint && <span className="min-w-0">{hint}</span>}
        </div>
      )}
    </>
  );

  const className = cn(
    "relative flex h-full flex-col justify-between overflow-hidden rounded-xl border border-border bg-card p-4 shadow-card sm:p-5",
    href && "lift hover:shadow-medium focus-visible:outline-2",
  );
  const stripe = (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-linear-to-r from-primary/60 via-primary/15 to-transparent" />
  );

  return href ? (
    <Link href={href} className={className}>
      {stripe}
      {body}
    </Link>
  ) : (
    <div className={className}>
      {stripe}
      {body}
    </div>
  );
}
