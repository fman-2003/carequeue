"use client";

import { useState } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";

/**
 * True while the page scrolls down (past `offset` px), false as soon as it
 * scrolls up. Used to slide a top bar away while reading and bring it back.
 * useScroll gives the scroll position as a motion value, which changes
 * without re-rendering; state is set only when hidden flips.
 */
export function useHideOnScroll(offset = 100) {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);

  useMotionValueEvent(scrollY, "change", (y) => {
    const previous = scrollY.getPrevious() ?? 0;
    setHidden(y > previous && y > offset);
  });

  return hidden;
}
