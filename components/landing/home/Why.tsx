import Image from "next/image";
import treatment from "@/public/doctor-handling-patient.jpg";
import { Reveal } from "@/components/landing/Reveal";
import { CtaLink, WRAP } from "@/components/landing/parts";
import { Panel } from "@/components/landing/scroll";
import { WhyTimeline } from "@/components/landing/home/WhyTimeline";
import { WHY } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const CARD = "rounded-[1.25rem] border border-white/30 bg-ground-deep/25";
const CHIP = "rounded-full border border-white/40 px-4 py-2 font-mono text-[12px] tracking-wide text-white uppercase";

/**
 * "Why CareQueue": a sky-green panel whose ground stays still while the
 * heading and the cards slide up through it.
 *
 * How the ground stays still: it is `position: sticky` inside a layer the
 * size of the section, so it pins to the top of the screen until the
 * section's end pushes it away. The panel uses `overflow: clip` for its
 * round corners, because `overflow: hidden` would stop sticky working.
 * No top margin: the word row above it gives the space.
 */
export function Why() {
  return (
    <section id="why" aria-labelledby="why-title" className="scroll-mt-24">
      <Panel className="relative bg-ground-deep">
        <div aria-hidden="true" className="absolute inset-0">
          <div className="sticky top-0 h-svh bg-meadow" />
        </div>

        <div className={cn(WRAP, "relative py-20 lg:py-28")}>
          <Reveal className="text-center">
            <h2 id="why-title" className="mx-auto max-w-[17ch] text-[clamp(2.25rem,4.6vw,4.25rem)] leading-[1.02] tracking-[-0.04em] text-glow">
              {WHY.title}
            </h2>
          </Reveal>
          <Reveal delay={0.12} className="mt-8 flex justify-center">
            <CtaLink href={WHY.cta.href}>{WHY.cta.label}</CtaLink>
          </Reveal>

          <div className="mt-16 grid gap-3 lg:mt-24 lg:grid-cols-[1.05fr_1fr_1fr] lg:grid-rows-[auto_1fr]">
            <Reveal blur={false} className={cn(CARD, "flex flex-col overflow-clip lg:row-span-2")}>
              <ul className="flex flex-wrap gap-2 p-5 sm:p-6" aria-label="What you get">
                {WHY.tags.map((tag) => (
                  <li key={tag} className={CHIP}>
                    {tag}
                  </li>
                ))}
              </ul>
              <div className="relative mt-auto aspect-[4/3] lg:aspect-auto lg:min-h-80 lg:flex-1">
                <Image
                  src={treatment}
                  alt="A nurse in blue scrubs treats a patient lying in a clinic chair."
                  fill
                  placeholder="blur"
                  sizes="(min-width: 1024px) 34vw, 100vw"
                  className="object-cover object-[62%_30%] [mask-image:linear-gradient(to_bottom,transparent,black_30%)] transition-transform duration-700 hover:scale-[1.03] motion-reduce:transition-none"
                />
              </div>
            </Reveal>

            <Reveal blur={false} delay={0.05} className={cn(CARD, "flex flex-col gap-3 p-5 sm:p-6 lg:col-span-2 xl:flex-row xl:items-center")}>
              <p className="mr-3 shrink-0 font-mono text-[13px] tracking-wide text-white uppercase">{WHY.safetyLabel}:</p>
              <ul className="flex flex-wrap gap-2">
                {WHY.safety.map((item) => (
                  <li key={item} className={CHIP}>
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>

            <Reveal blur={false} delay={0.1} className={cn(CARD, "flex flex-col gap-3 p-3")}>
              {WHY.stats.map((stat) => (
                <div key={stat.label} className="flex flex-1 flex-col items-center justify-center rounded-[0.9rem] border border-white/30 px-4 py-6 text-center">
                  <p className="text-[15px] text-white">{stat.label}</p>
                  <p className="mt-1 font-heading text-[clamp(2.75rem,4vw,3.75rem)] leading-none tracking-[-0.04em] text-glow">{stat.value}</p>
                  <p className="mt-2 font-mono text-[12px] tracking-wide text-white/80 uppercase">{stat.note}</p>
                </div>
              ))}
            </Reveal>

            <Reveal blur={false} delay={0.15} className={cn(CARD, "px-4 py-8 sm:px-6")}>
              <WhyTimeline steps={WHY.steps} />
            </Reveal>
          </div>
        </div>
      </Panel>
    </section>
  );
}
