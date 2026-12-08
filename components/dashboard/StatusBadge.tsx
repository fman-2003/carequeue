import { Ban, CircleCheck, CircleDashed, Clock, UserX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** An appointment's status: an icon and a word, so colour never carries it alone. */
const STATUS: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  pending: { label: "Pending", icon: Clock, tone: "bg-warning-light text-warning-text" },
  confirmed: { label: "Confirmed", icon: CircleCheck, tone: "bg-info-light text-info-text" },
  completed: { label: "Completed", icon: CircleCheck, tone: "bg-success-light text-success-text" },
  cancelled: { label: "Cancelled", icon: Ban, tone: "bg-muted text-muted-foreground" },
  "no-show": { label: "No-show", icon: UserX, tone: "bg-error-light text-error-text" },
};

export const statusLabel = (status: string) => STATUS[status]?.label ?? status;

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = STATUS[status] ?? { label: status, icon: CircleDashed, tone: "bg-muted text-muted-foreground" };
  const Icon = s.icon;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", s.tone, className)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {s.label}
    </span>
  );
}
