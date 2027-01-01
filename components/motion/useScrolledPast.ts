"use client";

import { useSyncExternalStore } from "react";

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
