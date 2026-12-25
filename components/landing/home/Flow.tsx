import { Reveal } from "@/components/landing/Reveal";
import { Eyebrow, WRAP } from "@/components/landing/parts";
import { Panel } from "@/components/landing/scroll";
import { FlowTree } from "@/components/landing/home/FlowTree";
import { FLOW } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/**
 * "How it works": the night band holding the channels-to-one-stem tree.
 * Pinned (pin:), the tree screen ends the band, so it needs no bottom padding.
 */
export function Flow() {
  return (
    <section id="how-it-works" aria-labelledby="flow-title" className="mt-3 scroll-mt-24">
      <Panel className="bg-ground-night text-white">
        <div className={cn(WRAP, "py-20 text-center lg:py-28 pin:pb-0")}>
          <Reveal>
            <Eyebrow className="text-white/80">{FLOW.eyebrow}</Eyebrow>
          </Reveal>
          <Reveal delay={0.08}>
            <h2 id="flow-title" className="mx-auto mt-5 max-w-[16ch] text-[clamp(2.5rem,5vw,4.5rem)] leading-[1.02] tracking-[-0.04em] text-glow">
              {FLOW.title}
            </h2>
          </Reveal>
          <Reveal delay={0.14}>
            <p className="mx-auto mt-6 max-w-[38rem] text-lg leading-relaxed text-white/85">{FLOW.body}</p>
          </Reveal>
          <FlowTree />
        </div>
      </Panel>
    </section>
  );
}
