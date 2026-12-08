"use client";

import { motion } from "motion/react";
import { ENTER } from "./springs";

/**
 * A short fade and 8px rise when a page opens. Used once, by a route's
 * template.tsx (a template re-mounts on every navigation, a layout does not).
 * With reduced motion on, only the fade runs.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={ENTER}>
      {children}
    </motion.div>
  );
}
