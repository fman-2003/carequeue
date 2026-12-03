import { DataCard, EmptyNote } from "./DataCard";

/*
 * A short list in time order (today's schedule, next visits, clinics seen).
 * Adapted from RecentActivityCard in the 21st.dev "Admin Dashboard Cards"
 * suite (id 45805): the vertical line joining each row's marker.
 */

export type TimelineItem = {
  id: string;
  /** Shown in the marker column, e.g. "09:30" or "3 Dec". */
  when: string;
  title: React.ReactNode;
  detail?: React.ReactNode;
  aside?: React.ReactNode;
};

/** The list alone, for use inside a card that already exists. */
export function TimelineList({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="relative space-y-4">
      <span aria-hidden="true" className="absolute bottom-3 left-[27px] top-3 w-px bg-border" />
      {items.map((item) => (
        <li key={item.id} className="relative flex items-start gap-3">
          <span className="relative z-10 grid h-8 w-14 shrink-0 place-items-center rounded-full bg-secondary font-mono text-[11px] tabular-nums ring-4 ring-card">
            {item.when}
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <p className="truncate text-sm font-medium">{item.title}</p>
            {item.detail && <p className="mt-0.5 text-[13px] text-muted-foreground">{item.detail}</p>}
          </div>
          {item.aside && <div className="shrink-0 pt-1">{item.aside}</div>}
        </li>
      ))}
    </ol>
  );
}

/** The list in its own card, with an empty state. */
export function Timeline({
  title,
  description,
  items,
  empty,
  footer,
  loading,
}: {
  title: string;
  description?: string;
  items: TimelineItem[];
  empty: React.ReactNode;
  footer?: React.ReactNode;
  loading?: boolean;
}) {
  return (
    <DataCard title={title} description={description} footer={footer} loading={loading}>
      {items.length === 0 ? (
        <EmptyNote>{empty}</EmptyNote>
      ) : (
        <TimelineList items={items} />
      )}
    </DataCard>
  );
}
