"use client";

import { useRef } from "react";
import { motion } from "motion/react";
import { useInOut } from "@/components/landing/scroll";

/**
 * Wraps the product page's two dark panels (Value and Steps). While they
 * pass, a fixed layer behind the page fades the stone ground to night, so
 * the space around the panels turns dark with them, and back to stone
 * once they have gone.
 *
 * The fades are short and happen near the panels' edges, so the stone
 * sections above and below are dark for as little time as possible (their
 * text is dark too).
 *
 * The layer sits at z-index -10: behind every section, but above the page
 * ground, which the browser paints on the canvas under everything (the
 * body's background).
 */
export function NightZone({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const night = useInOut(ref, ["start 0.5", "start 0.1"], ["end 0.9", "end 0.55"]);
  return (
    <div ref={ref}>
      <motion.div
        aria-hidden="true"
        style={{ opacity: night }}
        className="pointer-events-none fixed inset-0 -z-10 bg-ground-night motion-reduce:hidden"
      />
      {children}
    </div>
  );
}
