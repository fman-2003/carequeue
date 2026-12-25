import { Mark } from "@/components/layout/Mark";
import { Reveal } from "@/components/landing/Reveal";
import { Eyebrow, WRAP } from "@/components/landing/parts";
import { Panel } from "@/components/landing/scroll";
import { RoleCta } from "@/components/landing/RoleCta";
import { NUMBERS } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/*
 * The branches from the hub to the three cards. The cards sit in three
 * equal columns with no gap (the gap is padding inside each column), so
 * their centres are exactly 1/6, 1/2 and 5/6 of the width: x = 200, 600
 * and 1000 in this 1200-wide drawing.
 */
const BRANCHES = [
  "M600 0 V30 Q600 48 582 48 H218 Q200 48 200 66 V96",
  "M600 0 V96",
  "M600 0 V30 Q600 48 618 48 H982 Q1000 48 1000 66 V96",
];

/** "By the numbers": one hub branching into three figures, with pulses running down the lines. */
export function Numbers() {
  return (
    <section id="numbers" aria-labelledby="numbers-title" className="mt-3 scroll-mt-24">
      <Panel className="bg-foreground text-white">
        <div className={cn(WRAP, "py-20 lg:py-28")}>
          <Reveal>
            <Eyebrow className="text-white/80">{NUMBERS.eyebrow}</Eyebrow>
          </Reveal>
          <Reveal delay={0.08}>
            <h2 id="numbers-title" className="mt-6 max-w-[18ch] text-[clamp(2.5rem,5.4vw,5rem)] leading-[1.02] tracking-[-0.04em] text-glow">
              {NUMBERS.title}
            </h2>
          </Reveal>
          <Reveal delay={0.14}>
            <p className="mt-6 max-w-[46rem] text-lg leading-relaxed text-white/85">{NUMBERS.body}</p>
          </Reveal>

          <Reveal blur={false} delay={0.1} className="mt-16 lg:mt-20">
            <p className="mx-auto flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/5 py-1.5 pr-4 pl-1.5 font-mono text-[13px]">
              <Mark className="size-7" />
              {NUMBERS.hub}
            </p>
            <span aria-hidden="true" className="mx-auto block h-8 w-px bg-white/20 md:hidden" />
            <svg aria-hidden="true" viewBox="0 0 1200 96" preserveAspectRatio="none" className="hidden h-24 w-full md:block" fill="none">
              {BRANCHES.map((d, i) => (
                <g key={d}>
                  <path d={d} stroke="currentColor" className="text-white/20" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                  <path
                    d={d}
                    pathLength={100}
                    stroke="var(--glow)"
                    strokeWidth="1.5"
                    strokeDasharray="12 88"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="animate-flow"
                    style={{ animationDelay: `${i * 0.9}s` }}
                  />
                </g>
              ))}
            </svg>

            <ul className="grid gap-3 md:grid-cols-3 md:gap-0">
              {NUMBERS.cards.map((card) => (
                <li key={card.label} className="md:px-2">
                  <div className="h-full rounded-[1.25rem] border border-white/12 bg-white/[0.04] p-2">
                    <div className="flex h-full flex-col rounded-[0.9rem] border border-glow/50 bg-white/[0.04] px-6 py-6">
                      <p className="font-heading text-2xl tracking-[-0.03em] text-white">{card.label}</p>
                      <p className="mt-auto pt-8 font-heading text-[clamp(2.25rem,3.4vw,3.25rem)] leading-none whitespace-nowrap tracking-[-0.04em] text-glow">{card.value}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal blur={false} className="mt-14 flex justify-center">
            <RoleCta />
          </Reveal>
        </div>
      </Panel>
    </section>
  );
}
