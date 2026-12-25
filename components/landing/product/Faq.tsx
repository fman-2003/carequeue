import Image from "next/image";
import { Plus } from "lucide-react";
import consult from "@/public/doctor-talking-to-patient.jpg";
import { Reveal } from "@/components/landing/Reveal";
import { CtaLink, Eyebrow, WRAP } from "@/components/landing/parts";
import { Panel } from "@/components/landing/scroll";
import { RoleCta } from "@/components/landing/RoleCta";
import { PRODUCT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/**
 * Questions on the right as native <details> cards: they open and close
 * with no JavaScript, and keyboards and screen readers already know them.
 */
export function Faq() {
  const { faq } = PRODUCT;
  return (
    <section id="faq" aria-labelledby="faq-title" className={cn(WRAP, "grid grid-cols-1 gap-12 pb-24 lg:grid-cols-[1fr_1.35fr] lg:pb-32")}>
      <Reveal className="lg:sticky lg:top-28 lg:self-start">
        <Eyebrow className="text-primary">{faq.eyebrow}</Eyebrow>
        <h2 id="faq-title" className="mt-4 text-[clamp(2.25rem,4.4vw,4rem)] leading-[1.02] tracking-[-0.04em]">
          {faq.title}
        </h2>
        <p className="mt-5 max-w-[26rem] text-[17px] leading-relaxed text-muted-foreground">{faq.body}</p>
        <CtaLink href={faq.cta.href} tone="solid" className="mt-8">
          {faq.cta.label}
        </CtaLink>
      </Reveal>

      <div className="space-y-3">
        {faq.items.map((item, i) => (
          <Reveal key={item.q} delay={i * 0.05} blur={false}>
            <details className="group rounded-[1.25rem] border border-border bg-card px-6 py-5 transition-colors open:border-primary/45" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-6 rounded-md [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block font-mono text-[12px] tracking-wide text-muted-foreground uppercase">{item.topic}</span>
                  <span className="mt-1.5 block font-heading text-[22px] leading-snug tracking-[-0.02em]">{item.q}</span>
                </span>
                <Plus className="mt-1 size-5 shrink-0 text-primary transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
              </summary>
              <p className="mt-3 max-w-[60ch] text-[15.5px] leading-relaxed text-muted-foreground">{item.a}</p>
            </details>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/** The last panel before the footer: a photograph, the closing line and the main action. */
export function Close() {
  const { close } = PRODUCT;
  return (
    <section aria-labelledby="close-title">
      <Panel className="group relative isolate bg-ground-deep">
        <Image
          src={consult}
          alt=""
          placeholder="blur"
          sizes="100vw"
          className="absolute inset-0 -z-10 size-full object-cover object-[70%_center] transition-transform duration-700 group-hover:scale-[1.02]"
        />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-ground-deep via-ground-deep/80 to-ground-deep/10" />
        <div className={cn(WRAP, "py-28 lg:py-40")}>
          <Reveal>
            <h2 id="close-title" className="max-w-[10ch] text-[clamp(3rem,8vw,7.5rem)] leading-[0.94] tracking-[-0.045em] text-glow">
              {close.title}
            </h2>
            <p className="mt-6 text-lg text-white/85">{close.body}</p>
            <RoleCta className="mt-9" />
          </Reveal>
        </div>
      </Panel>
    </section>
  );
}
