"use client";

import { motion } from "motion/react";

/**
 * Slides its content up into place, out of a soft blur, the first time it
 * scrolls into view (the reference site's entrance). It plays once.
 *
 * `whileInView` asks the browser to watch the element (an
 * IntersectionObserver), so nothing runs on every scroll event. With
 * "reduce motion" on, the root MotionConfig skips the slide and the content
 * only fades in.
 */
export function Reveal({
  children,
  delay = 0,
  blur = true,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  /** Text looks best coming out of a blur; big cards skip it (blur is costly to paint). */
  blur?: boolean;
  className?: string;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 36, filter: blur ? "blur(10px)" : "blur(0px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay }}
    >
      {children}
    </motion.div>
  );
}

const ENTER_FROM = {
  rise: { opacity: 0, y: 40, filter: "blur(12px)" },
  zoom: { opacity: 0, scale: 1.06, filter: "blur(0px)" },
};

/** The hero's entrance: plays once when the page loads, not on scroll. */
export function Enter({
  children,
  delay = 0,
  kind = "rise",
  as = "div",
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  kind?: keyof typeof ENTER_FROM;
  /** "span" inside a heading, where a div is not allowed. */
  as?: "div" | "span";
  className?: string;
}) {
  const Tag = as === "span" ? motion.span : motion.div;
  return (
    <Tag
      className={className}
      initial={ENTER_FROM[kind]}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      transition={{ duration: kind === "zoom" ? 1.4 : 1, ease: [0.16, 1, 0.3, 1], delay }}
    >
      {children}
    </Tag>
  );
}
