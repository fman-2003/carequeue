import { CalendarCheck2, CalendarHeart, HeartPulse, Languages, ShieldCheck, Sunrise } from "lucide-react";
import { Reveal } from "@/components/landing/Reveal";
import { CtaLink, Eyebrow, PANEL, WRAP } from "@/components/landing/parts";
import { PRIMARY_CTA, PRODUCT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const OVERVIEW_ICONS = [CalendarCheck2, ShieldCheck, Languages];
const VALUE_ICONS = [Sunrise, CalendarHeart, HeartPulse];

/** "What is CareQueue?": one paragraph, then three outlined cards with the hard facts. */
export function Overview() {
  const { overview } = PRODUCT;
  return (
    <section id="overview" aria-labelledby="overview-title" className={cn(WRAP, "pt-16 pb-24 lg:pt-24 lg:pb-32")}>
      <Reveal>
        <Eyebrow className="text-primary">{overview.eyebrow}</Eyebrow>
        <h2 id="overview-title" className="mt-4 text-[clamp(2.25rem,4.4vw,4rem)] leading-[1.02] tracking-[-0.04em]">
          {overview.title}
        </h2>
        <p className="mt-6 max-w-[62ch] text-[17px] leading-relaxed text-muted-foreground sm:text-lg">{overview.body}</p>
      </Reveal>

      <ul className="mt-14 grid gap-4 md:grid-cols-3">
        {overview.cards.map((card, i) => {
          const Icon = OVERVIEW_ICONS[i];
          return (
            <li key={card.title}>
              <Reveal delay={i * 0.08} blur={false} className="flex h-full flex-col rounded-[1.25rem] border border-primary/45 p-7">
                <div className="flex items-center justify-between">
                  <Eyebrow className="text-[12px] text-muted-foreground">{card.eyebrow}</Eyebrow>
                  <Icon className="size-5 text-primary" aria-hidden="true" />
                </div>
                <h3 className="mt-8 text-[clamp(1.75rem,2.4vw,2.4rem)] leading-[1.04] tracking-[-0.03em]">{card.title}</h3>
                <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">{card.body}</p>
              </Reveal>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Value": a dark panel with the big promise, then three icon cards. */
export function Value() {
  const { value } = PRODUCT;
  return (
    <section aria-labelledby="value-title">
      <div className={cn(PANEL, "bg-foreground text-background")}>
        <div className={cn(WRAP, "py-20 lg:py-28")}>
          <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr] lg:items-end">
            <Reveal>
              <Eyebrow className="text-glow/80">{value.eyebrow}</Eyebrow>
              <h2 id="value-title" className="mt-4 max-w-[14ch] text-[clamp(2.5rem,5vw,4.75rem)] leading-[0.98] tracking-[-0.04em] text-glow">
                {value.title}
              </h2>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="max-w-[34rem] text-lg leading-relaxed text-white/80">{value.body}</p>
              <CtaLink href={PRIMARY_CTA.href} className="mt-7">
                {PRIMARY_CTA.label}
              </CtaLink>
            </Reveal>
          </div>

          <ul className="mt-16 grid gap-3 md:grid-cols-3 lg:mt-24">
            {value.cards.map((card, i) => {
              const Icon = VALUE_ICONS[i];
              return (
                <li key={card.title}>
                  <Reveal delay={i * 0.08} blur={false} className="h-full rounded-[1.25rem] border border-white/12 bg-white/[0.04] p-7">
                    <span className="grid size-11 place-items-center rounded-full bg-glow/10 text-glow">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-10 font-heading text-2xl tracking-[-0.03em] text-white">{card.title}</h3>
                    <p className="mt-3 text-[15px] leading-relaxed text-white/70">{card.body}</p>
                  </Reveal>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}
