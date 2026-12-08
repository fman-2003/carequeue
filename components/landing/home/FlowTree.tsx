"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { Globe, ListOrdered, Mic, Stethoscope, type LucideIcon } from "lucide-react";
import { FLOW, type ChannelId } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const STAGE_MS = 3800;

/** Interface glyphs for the generic ways in; real brand marks for WhatsApp and the Claude assistant. */
const GLYPHS: Partial<Record<ChannelId, LucideIcon>> = { web: Globe, voice: Mic, desk: Stethoscope, waitlist: ListOrdered };
const MARKS: Partial<Record<ChannelId, string>> = { whatsapp: "/brand/whatsapp.svg", assistant: "/brand/claude.svg" };

/*
 * One curve per channel, from its column centre at the top (x = 50, 150 …
 * 550 in a 600-wide drawing, matching a six-column grid) down to the stem
 * at x = 300.
 */
const branch = (i: number) => {
  const x = 50 + i * 100;
  return `M${x} 0 C${x} 110 300 80 300 180`;
};

function ChannelIcon({ id }: { id: ChannelId }) {
  const mark = MARKS[id];
  if (mark) return <Image src={mark} alt="" width={20} height={20} className="size-5" />;
  const Glyph = GLYPHS[id] ?? Globe;
  return <Glyph aria-hidden="true" className="size-[18px]" strokeWidth={1.5} />;
}

/**
 * Many ways in, one stem out: the six channels flow into CareQueue, and the
 * stem's note walks through the four stages of a visit. The branches that
 * feed the current stage light up.
 *
 * The note moves on by itself every few seconds, but it waits while the
 * visitor's pointer or keyboard focus is on it, while it is off screen,
 * and always when the device asks for reduced motion.
 */
export function FlowTree() {
  const [stage, setStage] = useState(0);
  const [paused, setPaused] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduce = useReducedMotion();
  const current = FLOW.stages[stage];

  useEffect(() => {
    if (paused || reduce || !inView) return;
    const timer = setTimeout(() => setStage((s) => (s + 1) % FLOW.stages.length), STAGE_MS);
    return () => clearTimeout(timer);
  }, [stage, paused, reduce, inView]);

  const pause = () => setPaused(true);
  const resume = () => setPaused(false);

  return (
    <div
      ref={ref}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className="mx-auto mt-16 max-w-[640px] lg:mt-20"
    >
      <ul className="grid grid-cols-6">
        {FLOW.channels.map((channel) => {
          const on = current.from.includes(channel.id);
          return (
            <li key={channel.id} className="flex flex-col items-center gap-2">
              <span className={cn("font-mono text-[10px] tracking-wide uppercase transition-colors sm:text-[11px]", on ? "text-glow" : "text-white/70")}>
                {channel.label}
              </span>
              <span
                className={cn(
                  "grid size-10 place-items-center rounded-full border transition-colors duration-300 sm:size-11",
                  on ? "border-glow bg-glow/10 text-glow" : "border-white/25 text-white/80",
                )}
              >
                <ChannelIcon id={channel.id} />
              </span>
            </li>
          );
        })}
      </ul>

      <svg aria-hidden="true" viewBox="0 0 600 180" preserveAspectRatio="none" className="mt-1 h-36 w-full sm:h-44" fill="none">
        {FLOW.channels.map((channel, i) => {
          const on = current.from.includes(channel.id);
          return (
            <g key={channel.id}>
              <path
                d={branch(i)}
                stroke="currentColor"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
                className={cn("transition-colors duration-300", on ? "text-glow/70" : "text-white/15")}
              />
              {on && (
                <path
                  d={branch(i)}
                  pathLength={100}
                  stroke="var(--glow)"
                  strokeWidth="2"
                  strokeDasharray="14 86"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  className="animate-flow"
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex flex-col items-center text-center">
        <span aria-hidden="true" className="size-2 rounded-full bg-glow shadow-[0_0_16px_var(--glow)]" />
        <div id="flow-note" className="mt-5 min-h-[9.5rem] sm:min-h-32">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={stage}
              initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10, filter: "blur(6px)" }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            >
              <p className="font-mono text-[13px] tracking-[0.2em] text-glow uppercase">{current.name}</p>
              <p className="mx-auto mt-3 max-w-[30rem] text-[17px] leading-relaxed text-white/90">{current.note}</p>
            </motion.div>
          </AnimatePresence>
        </div>

        <ol className="mt-6 flex w-full max-w-[30rem] gap-2" aria-label="Stages">
          {FLOW.stages.map((s, i) => {
            const active = i === stage;
            return (
              <li key={s.name} className="flex-1">
                <button
                  type="button"
                  onClick={() => setStage(i)}
                  aria-pressed={active}
                  aria-controls="flow-note"
                  className={cn(
                    "relative w-full overflow-hidden rounded-full border px-2 py-2 font-mono text-[11px] tracking-wide uppercase transition-colors sm:text-[12px]",
                    active ? "border-glow bg-glow/10 text-glow" : "border-white/25 text-white/75 hover:border-white/50 hover:text-white",
                  )}
                >
                  {/* The bar shows how long until the next stage; it stays full while paused. */}
                  {active && (
                    <motion.span
                      key={`${stage}-${paused || reduce || !inView}`}
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-glow"
                      initial={{ scaleX: paused || reduce || !inView ? 1 : 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: paused || reduce || !inView ? 0 : STAGE_MS / 1000, ease: "linear" }}
                    />
                  )}
                  <span className="relative">
                    <span className="font-sans tabular-nums">{String(i + 1).padStart(2, "0")}</span> {s.name}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
