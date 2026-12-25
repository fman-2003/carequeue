"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Reveal } from "@/components/landing/Reveal";
import { Eyebrow, WRAP } from "@/components/landing/parts";
import { Panel } from "@/components/landing/scroll";
import { StepVisual } from "@/components/landing/product/StepVisuals";
import { PRODUCT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const STEPS = PRODUCT.steps.items;
/** Degrees between two steps on the wheel. */
const ANGLE = 22;
const pad = (i: number) => String(i + 1).padStart(2, "0");

/**
 * "One visit, start to finish". On wide screens the section pins to the
 * screen and scrolling turns a wheel of the 8 steps, one at a time, with a
 * small screen of that step on the right. Narrower screens get a plain list.
 *
 * How the pin works: a tall outer box (480svh) holds a `sticky` inner box
 * one screen high. useScroll reports how far the tall box has scrolled
 * (0 to 1), and that picks the step.
 */
export function Steps() {
  const pin = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: pin, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(v * STEPS.length)))));

  return (
    <section id="steps" aria-labelledby="steps-title" className="mt-3">
      <Panel className="bg-ground-night text-white">
        <div className={cn(WRAP, "pt-20 lg:pt-28")}>
          <Reveal>
            <Eyebrow className="text-glow/80">{PRODUCT.steps.eyebrow}</Eyebrow>
            <h2 id="steps-title" className="mt-4 text-[clamp(2.25rem,4.4vw,4rem)] leading-[1.02] tracking-[-0.04em] text-glow">
              {PRODUCT.steps.title}
            </h2>
          </Reveal>
        </div>

        {/* Below 1280px: a plain numbered list. */}
        <ol className={cn(WRAP, "grid gap-3 pt-12 pb-20 sm:grid-cols-2 xl:hidden")}>
          {STEPS.map((step, i) => (
            <li key={step.name} className="rounded-[1.25rem] border border-white/12 bg-white/[0.04] p-6">
              <span className="text-[13px] tabular-nums text-glow/80">{pad(i)}</span>
              <h3 className="mt-3 font-heading text-2xl tracking-[-0.02em] text-white">{step.name}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-white/70">{step.note}</p>
            </li>
          ))}
        </ol>

        {/* 1280px and up: the pinned wheel. */}
        <div ref={pin} className="relative hidden h-[480svh] xl:block">
          <div className="sticky top-0 h-svh overflow-clip [--r:min(38svh,340px)]">
            {/* The wheel's centre sits left of the panel, so only its right arc shows. */}
            <div className="absolute top-1/2 left-[calc(var(--r)*-0.35)]">
              <div aria-hidden="true">
                <span className="absolute size-[calc(var(--r)*2.3)] -translate-1/2 rounded-full border border-dashed border-white/15" />
                <span className="absolute size-[calc(var(--r)*2)] -translate-1/2 rounded-full border border-glow/40" />
                <span className="absolute size-[calc(var(--r)*1.88)] -translate-1/2 rounded-full bg-meadow [mask-image:radial-gradient(closest-side,transparent_80%,black_81%)]" />
                <span className="absolute top-0 left-[var(--r)] h-px w-10 bg-glow" />
              </div>

              <motion.ol animate={{ rotate: -active * ANGLE }} transition={{ type: "spring", stiffness: 70, damping: 18 }} className="absolute top-0 left-0">
                {STEPS.map((step, i) => {
                  const distance = Math.abs(i - active);
                  const on = i === active;
                  return (
                    <li
                      key={step.name}
                      aria-current={on ? "step" : undefined}
                      className="absolute top-0 left-0 origin-top-left"
                      // Turn to this step's angle, then move out past the ring.
                      // -1.375rem puts the number circle's centre on the spoke.
                      style={{ transform: `rotate(${i * ANGLE}deg) translateX(calc(var(--r) + 2.5rem)) translateY(-1.375rem)` }}
                    >
                      <motion.div animate={{ opacity: on ? 1 : distance > 3 ? 0 : 0.55 - distance * 0.12 }} className="flex w-[340px] items-start gap-4">
                        <span
                          className={cn(
                            "grid size-11 shrink-0 place-items-center rounded-full border text-[13px] tabular-nums transition-colors",
                            on ? "border-glow bg-glow/10 text-glow" : "border-white/30 text-white/80",
                          )}
                        >
                          {pad(i)}
                        </span>
                        <div className="pt-1">
                          <h3 className="font-heading text-[28px] leading-tight tracking-[-0.02em] text-white">{step.name}</h3>
                          <motion.p animate={{ opacity: on ? 1 : 0 }} className="mt-1.5 text-[15px] leading-snug text-white/75">
                            {step.note}
                          </motion.p>
                        </div>
                      </motion.div>
                    </li>
                  );
                })}
              </motion.ol>
            </div>

            <div className="absolute top-1/2 right-[9%] w-[min(440px,33vw)] -translate-y-1/2">
              <p className="mb-4 font-mono text-[13px] tracking-wide text-white/60 uppercase">
                Step {active + 1} of {STEPS.length}
              </p>
              <div aria-hidden="true" className="flex min-h-[360px] items-center rounded-[1.6rem] border border-white/12 bg-white/[0.04] p-8">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={active}
                    className="w-full"
                    initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, y: -12, filter: "blur(6px)" }}
                    transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <StepVisual index={active} />
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
