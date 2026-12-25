"use client";

import { createContext, useContext, useRef } from "react";
import { motion, motionValue, useScroll, useTransform, type MotionValue } from "motion/react";
import { cn } from "@/lib/utils";

/* How far the page has scrolled past the hero card: 0 at rest, 1 once it has gone. */
const LeaveProgress = createContext<MotionValue<number>>(motionValue(0));

/**
 * The home hero's olive card. As the page scrolls past it, the card shrinks
 * to 94% from its bottom edge and dims, and its photograph (HeroDrift)
 * slides down inside its frame, so the hero seems to fall behind the page.
 * Scrolling back up undoes it. The words never move apart from the card.
 */
export function HeroCard({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 0.94]);
  const dim = useTransform(scrollYProgress, [0, 1], [0, 0.5]);
  return (
    <LeaveProgress.Provider value={scrollYProgress}>
      <motion.div ref={ref} style={{ scale }} className={cn("origin-bottom motion-reduce:transform-none!", className)}>
        {children}
        <motion.div
          aria-hidden="true"
          style={{ opacity: dim }}
          className="pointer-events-none absolute inset-0 z-40 bg-black motion-reduce:hidden"
        />
      </motion.div>
    </LeaveProgress.Provider>
  );
}

/**
 * The photograph's box inside HeroCard. It is 10% taller than its frame,
 * sticking out at the top, and slides down by that much as the card
 * leaves, so the photograph moves slower than the page without ever
 * showing an empty edge. Its frame must clip (overflow-clip).
 */
export function HeroDrift({ children }: { children: React.ReactNode }) {
  const progress = useContext(LeaveProgress);
  const y = useTransform(progress, [0, 1], ["0%", "9%"]);
  return (
    <motion.div style={{ y }} className="absolute inset-x-0 -top-[10%] bottom-0 motion-reduce:transform-none!">
      {children}
    </motion.div>
  );
}
