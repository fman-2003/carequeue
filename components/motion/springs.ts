import type { Transition } from "motion/react";

/**
 * Shared motion settings, so every part of the app moves the same way.
 * A spring moves like a real object: it speeds up, then settles, with no
 * fixed duration. "bounce: 0" means it never overshoots.
 */
export const SPRING: Transition = { type: "spring", duration: 0.35, bounce: 0 };
/** For small things that should feel instant (a pill, a tick). */
export const SPRING_SNAPPY: Transition = { type: "spring", duration: 0.25, bounce: 0 };
/** For a page or panel coming in. */
export const ENTER: Transition = { duration: 0.2, ease: [0.16, 1, 0.3, 1] };
