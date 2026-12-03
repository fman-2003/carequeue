import { cn } from "@/lib/utils";

/** The dealt "arc" mark: an open C (care) with a dot (the patient in the queue). */
export function Mark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground", className)}>
      <svg viewBox="0 0 20 20" className="size-[56%]" fill="none">
        <path d="M14.5 6A6 6 0 1 0 14.5 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="15" cy="10" r="1.7" fill="currentColor" />
      </svg>
    </span>
  );
}
