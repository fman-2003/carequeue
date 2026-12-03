"use client";

import { useEffect, useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type TourStep = { title: string; content: string };

/**
 * A short first-visit guide in the corner of a page. Once skipped or
 * finished it is remembered in localStorage and not shown again.
 */
export default function PageTour({ tourId, steps }: { tourId: string; steps: TourStep[] }) {
  const [visible, setVisible] = useState(false);
  const [current, setCurrent] = useState(0);
  const titleId = useId();
  const key = `tour_${tourId}`;

  useEffect(() => {
    // localStorage can throw when storage is blocked; then the tour just stays hidden.
    try {
      if (localStorage.getItem(key)) return;
    } catch {
      return;
    }
    // Wait a moment so the page renders first.
    const timer = setTimeout(() => setVisible(true), 800);
    return () => clearTimeout(timer);
  }, [key]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  function dismiss() {
    try {
      localStorage.setItem(key, "seen");
    } catch {
      // Storage blocked: the tour shows again next visit, which is harmless.
    }
    setVisible(false);
  }

  const step = steps[current];
  const last = current >= steps.length - 1;

  return (
    <AnimatePresence>
      {visible && step && (
        <>
          <motion.div
            key="tour-backdrop"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-foreground/25 backdrop-blur-[2px]"
            onClick={dismiss}
          />
          <motion.div
            key="tour-card"
            role="dialog"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed right-4 bottom-4 left-4 z-50 rounded-2xl border border-border bg-card p-5 shadow-strong sm:right-8 sm:bottom-8 sm:left-auto sm:w-80"
          >
            <div className="mb-4 flex gap-1.5" aria-hidden="true">
              {steps.map((_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1 rounded-full transition-all duration-300",
                    i === current ? "flex-1 bg-primary" : i < current ? "w-4 bg-primary/40" : "w-4 bg-muted",
                  )}
                />
              ))}
            </div>
            <h3 id={titleId} className="mb-1.5 font-heading text-lg">
              {step.title}
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{step.content}</p>

            <div className="mt-5 flex items-center justify-between">
              <button type="button" onClick={dismiss} className="text-xs text-muted-foreground transition-colors hover:text-foreground">
                Skip tour
              </button>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">
                  {current + 1} of {steps.length}
                </span>
                <Button size="sm" onClick={() => (last ? dismiss() : setCurrent((s) => s + 1))}>
                  {last ? "Got it" : "Next"}
                </Button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
