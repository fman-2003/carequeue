import { cn } from "@/lib/utils";

/**
 * The brand colours as plain values, for places that cannot read the CSS
 * variables (the generated app icons). Keep in step with --p-action and
 * --p-action-ink in app/globals.css.
 */
export const MARK_COLORS = { background: "#5c6b54", ink: "#ffffff" };

/** The drawing alone: an open C (care) with a dot (the patient in the queue). */
export function MarkGlyph({ color = "currentColor", ...props }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" {...props}>
      <path d="M14.5 6A6 6 0 1 0 14.5 14" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="15" cy="10" r="1.7" fill={color} />
    </svg>
  );
}

/** The dealt "arc" mark on its rounded tile, as shown on the pages. */
export function Mark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground", className)}>
      <MarkGlyph className="size-[56%]" />
    </span>
  );
}
