"use client";

import { useSyncExternalStore } from "react";

/**
 * True while a CSS media query matches, and kept up to date on resize.
 *
 * useSyncExternalStore reads a value that lives outside React (here, the
 * browser's matchMedia). On the server, and during hydration, it uses the
 * third function, so the first client render matches the server HTML
 * (false) and only then switches.
 */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
