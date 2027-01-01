"use client";

import { useState, useSyncExternalStore } from "react";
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

function onScroll(callback: () => void) {
  window.addEventListener("scroll", callback, { passive: true });
  return () => window.removeEventListener("scroll", callback);
}

/**
 * True once the page has scrolled more than `offset` px.
 * useSyncExternalStore is React's way to read a value that lives outside
 * React (here the scroll position). It reads it on every scroll but
 * re-renders only when the answer flips. The server has no scroll, so it
 * says false there; the browser then reads the real position at once, so a
 * page that opens part way down (reload, back button) is caught too.
 */
export function useScrolledPast(offset = 40) {
  return useSyncExternalStore(
    onScroll,
    () => window.scrollY > offset,
    () => false,
  );
}
