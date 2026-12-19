"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CtaLink } from "@/components/landing/parts";
import { ROLE_CTAS } from "@/components/landing/content";

const EVERY_MS = 3200;

/**
 * The main button, for all three kinds of user. Its words and link take
 * turns: patient, doctor, clinic owner. The new line rolls up out of a soft
 * blur while the old one rolls away.
 *
 *  - It stops while pointed at, touched or focused, so the words never
 *    change under a tap, and while the tab is hidden.
 *  - All three lines sit in one grid cell (invisible), so the button is as
 *    wide as the longest and never jumps in size.
 *  - With "reduce motion" on, the root MotionConfig drops the roll; the
 *    lines only fade.
 * Other props (SheetClose's onClick, a ref) pass through to the link.
 */
export function RoleCta({
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  ...rest
}: Omit<React.ComponentProps<typeof CtaLink>, "href" | "children">) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      if (!document.hidden) setIndex((i) => (i + 1) % ROLE_CTAS.length);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [paused]);

  const cta = ROLE_CTAS[index];

  return (
    <CtaLink
      {...rest}
      href={cta.href}
      // The name screen readers hear is always the line now showing.
      aria-label={cta.label}
      onPointerEnter={(e) => {
        setPaused(true);
        onPointerEnter?.(e);
      }}
      onPointerLeave={(e) => {
        setPaused(false);
        onPointerLeave?.(e);
      }}
      onFocus={(e) => {
        setPaused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setPaused(false);
        onBlur?.(e);
      }}
    >
      <span aria-hidden="true" className="inline-grid overflow-hidden">
        {ROLE_CTAS.map((c) => (
          <span key={c.role} className="invisible col-start-1 row-start-1">
            {c.label}
          </span>
        ))}
        <AnimatePresence initial={false}>
          <motion.span
            key={cta.role}
            className="col-start-1 row-start-1 text-center"
            initial={{ y: "110%", opacity: 0, filter: "blur(6px)" }}
            animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
            exit={{ y: "-110%", opacity: 0, filter: "blur(6px)" }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          >
            {cta.label}
          </motion.span>
        </AnimatePresence>
      </span>
    </CtaLink>
  );
}
