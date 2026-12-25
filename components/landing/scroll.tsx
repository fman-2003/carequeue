"use client";

import { createContext, useContext, useRef } from "react";
import { motion, motionValue, useScroll, useTransform, type MotionStyle, type MotionValue, type UseScrollOptions } from "motion/react";
import { Mark } from "@/components/layout/Mark";
import { cn } from "@/lib/utils";

/*
 * Scroll-linked motion for the public pages. Everything here follows the
 * scrollbar: it plays forward while scrolling down, backward while
 * scrolling up, and stops when the page stops.
 *
 * useScroll gives a progress value from 0 to 1 while an element moves
 * between two points on the screen, set by `offset`. ["start 0.9",
 * "start 0.2"] means "from when the element's top is 90% down the screen
 * until it is 20% down". useTransform turns that progress into a style
 * value. These are motion values: they change the style without
 * re-rendering React.
 *
 * Reduced motion: every part rests through a `motion-reduce:` class marked
 * important (the trailing "!"), which beats the inline style Motion writes.
 * The script runs the same either way, so the server HTML and the first
 * client render always match.
 */

type Offset = UseScrollOptions["offset"];

/** 0 → 1 while the element comes in (`enter`), then back to 0 while it leaves (`leave`). */
export function useInOut(ref: React.RefObject<HTMLElement | null>, enter: Offset, leave: Offset) {
  const { scrollYProgress: comeIn } = useScroll({ target: ref, offset: enter });
  const { scrollYProgress: goOut } = useScroll({ target: ref, offset: leave });
  return useTransform(() => comeIn.get() * (1 - goOut.get()));
}

/**
 * The rounded panel inset from the page edge (the dark bands and green
 * panels). It opens to the screen edges as it reaches the top, and closes
 * again as it leaves. The `panel` utility in globals.css draws it from one
 * number, --open: 0 is inset with round corners, 1 is edge to edge.
 */
export function Panel({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const open = useInOut(ref, ["start 0.9", "start 0.15"], ["end 0.85", "end 0.1"]);
  return (
    <motion.div ref={ref} style={{ "--open": open } as MotionStyle} className={cn("panel", className)}>
      {children}
    </motion.div>
  );
}

/**
 * Moves its content with the first `distance` pixels of page scroll, from
 * the first value of `scale` and `y` to the second. Used for the product
 * hero's app screen, which grows and rises as the page starts to scroll.
 */
export function ScrollShift({
  scale = [1, 1],
  y = [0, 0],
  distance = 480,
  className,
  children,
}: {
  scale?: [number, number];
  y?: [number, number];
  distance?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const { scrollY } = useScroll();
  const scaleValue = useTransform(scrollY, [0, distance], scale);
  const yValue = useTransform(scrollY, [0, distance], y);
  return (
    <motion.div style={{ scale: scaleValue, y: yValue }} className={cn("motion-reduce:transform-none!", className)}>
      {children}
    </motion.div>
  );
}

/* Pieces outside a ScrollScope read a progress of 1, so they simply show. */
const ScopeProgress = createContext<MotionValue<number>>(motionValue(1));

/** Shares one scroll progress with the ScrollPiece parts inside it. */
export function ScrollScope({ offset, className, children }: { offset: Offset; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return (
    <ScopeProgress.Provider value={scrollYProgress}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </ScopeProgress.Provider>
  );
}

/**
 * One part of a ScrollScope, shown in turn: piece `index` of `count` takes
 * its share of the scope's progress (index / count to (index + 1) / count)
 * to go from faint to full. Words only brighten; rows (`rise`) also come
 * up 12px from nothing.
 */
export function ScrollPiece({
  index,
  count,
  rise = false,
  as = "span",
  className,
  children,
}: {
  index: number;
  count: number;
  rise?: boolean;
  as?: "span" | "li";
  className?: string;
  children: React.ReactNode;
}) {
  const progress = useContext(ScopeProgress);
  const share = [index / count, (index + 1) / count];
  const opacity = useTransform(progress, share, [rise ? 0 : 0.25, 1]);
  const y = useTransform(progress, share, [12, 0]);
  const Tag = as === "li" ? motion.li : motion.span;
  return (
    <Tag style={rise ? { opacity, y } : { opacity }} className={cn("motion-reduce:transform-none! motion-reduce:opacity-100!", className)}>
      {children}
    </Tag>
  );
}

/** The thin line along the top of the screen that fills as you read down the page. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX: scrollYProgress }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-primary"
    />
  );
}

/**
 * A row of words set large that slides left while the page scrolls down
 * and right while it scrolls up. It never moves on its own, so it needs no
 * pause button. The words are said elsewhere on the page, so screen
 * readers skip the row.
 */
export function WordRow({ words, className }: { words: readonly string[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const x = useTransform(scrollYProgress, [0, 1], ["0%", "-20%"]);
  // Three runs, so the row is always wider than the screen, even at its far end.
  const run = [...words, ...words, ...words];
  return (
    <div ref={ref} aria-hidden="true" className={cn("overflow-clip py-14 lg:py-20", className)}>
      <motion.ul
        style={{ x }}
        className="flex w-max items-center gap-[0.35em] font-heading text-[clamp(3rem,9vw,8rem)] leading-none tracking-[-0.045em] whitespace-nowrap motion-reduce:transform-none!"
      >
        {run.map((word, i) => (
          <li key={i} className="flex items-center gap-[0.35em]">
            {word}
            <Mark className="size-[0.5em]" />
          </li>
        ))}
      </motion.ul>
    </div>
  );
}
