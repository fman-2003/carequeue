import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The small mono label over a heading: "// HOW IT WORKS". */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn("font-mono text-[13px] tracking-wide uppercase", className)}>
      <span aria-hidden="true">{"// "}</span>
      {children}
    </p>
  );
}

const TONES = {
  /** Pale sage pill, for dark grounds. */
  glow: "bg-glow text-foreground hover:bg-white",
  /** Olive pill, for the stone ground. */
  solid: "bg-primary text-primary-foreground hover:bg-primary/90",
};

/**
 * A pill link with an arrow: the page's one button style. On hover the
 * arrow steps up and right; on press the pill sinks to 98%.
 */
export function CtaLink({
  children,
  tone = "glow",
  className,
  ...rest
}: React.ComponentProps<typeof Link> & { tone?: keyof typeof TONES }) {
  return (
    <Link
      {...rest}
      className={cn(
        "group inline-flex h-12 shrink-0 items-center gap-2.5 rounded-full pr-5 pl-6 text-[15px] font-medium transition-[background-color,scale] duration-150 active:scale-[0.98] motion-reduce:active:scale-100",
        TONES[tone],
        className,
      )}
    >
      {children}
      <ArrowUpRight
        aria-hidden="true"
        className="size-4.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none"
      />
    </Link>
  );
}

/** Section widths and side padding, shared so every left and right edge lines up. */
export const WRAP = "mx-auto w-full max-w-[1320px] px-5 sm:px-8 lg:px-12";

/** The rounded panels inset from the page edge (hero, sky panels, dark bands). */
export const PANEL = "mx-2 overflow-clip rounded-[1.75rem] sm:mx-4 lg:mx-6 lg:rounded-[2.25rem]";
