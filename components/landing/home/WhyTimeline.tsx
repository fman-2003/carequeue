"use client";

import { useRef } from "react";
import { motion, useScroll } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Four numbered points on a vertical line, alternating sides. A bright
 * line fills down the track as the card scrolls up the screen.
 *
 * useScroll with a `target` gives 0 → 1 as the card moves between the two
 * `offset` points; the value is fed straight into the style (scaleY), so it
 * updates without re-rendering React.
 */
export function WhyTimeline({ steps }: { steps: string[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 85%", "end 55%"] });

  return (
    <ol ref={ref} className="relative flex h-full flex-col justify-between gap-10 py-2">
      <span aria-hidden="true" className="absolute inset-y-3 left-1/2 w-px -translate-x-1/2 bg-white/25" />
      <motion.span
        aria-hidden="true"
        style={{ scaleY: scrollYProgress }}
        className="absolute inset-y-3 left-1/2 w-px -translate-x-1/2 origin-top bg-glow"
      />
      {steps.map((step, i) => {
        const textLeft = i % 2 === 1;
        return (
          <li key={step} className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-4">
            <span className={cn("text-right", textLeft ? "text-[15px] leading-snug text-white" : "text-[13px] tabular-nums text-white/75")}>
              {textLeft ? step : String(i + 1).padStart(2, "0")}
            </span>
            <span aria-hidden="true" className="relative z-10 size-2.5 rounded-full bg-glow ring-4 ring-ground-deep/60" />
            <span className={cn(textLeft ? "text-[13px] tabular-nums text-white/75" : "text-[15px] leading-snug text-white")}>
              {textLeft ? String(i + 1).padStart(2, "0") : step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
