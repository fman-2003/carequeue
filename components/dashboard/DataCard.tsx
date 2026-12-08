import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/*
 * The card every dashboard block sits in. Adapted from the 21st.dev "Admin
 * Dashboard Cards" suite (id 45805): header with title, note and an action
 * slot, a body, an optional footer, and a skeleton while loading.
 */
export function DataCard({
  title,
  description,
  action,
  footer,
  loading = false,
  flush = false,
  className,
  bodyClassName,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  loading?: boolean;
  /** No body padding, for tables that run to the card's edges. */
  flush?: boolean;
  className?: string;
  bodyClassName?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={cn("flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-card", className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-base leading-snug">{title}</h2>}
            {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={cn("flex flex-1 flex-col", !flush && "p-5", bodyClassName)}>
        {loading ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        ) : (
          children
        )}
      </div>
      {footer && <div className="border-t border-border bg-muted/40 px-5 py-3 text-[13px] text-muted-foreground">{footer}</div>}
    </section>
  );
}

/** What a card shows when there is nothing yet: one line, and at most one action. */
export function EmptyNote({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex min-h-40 flex-1 flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground">
      <p>{children}</p>
      {action}
    </div>
  );
}
