"use client";

import { MotionConfig } from "motion/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { SPRING } from "@/components/motion/springs";

/**
 * App-wide client providers, kept in one place so the root layout stays a
 * server component.
 *  - MotionConfig: every motion part uses the shared spring, and honours
 *    the device's "reduce motion" setting (no movement, fades only).
 *  - TooltipProvider: one shared delay for all tooltips.
 *  - Toaster: where toast() messages appear.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <TooltipProvider delayDuration={300}>
        {children}
        <Toaster position="top-center" closeButton />
      </TooltipProvider>
    </MotionConfig>
  );
}
