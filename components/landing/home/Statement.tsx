import { Reveal } from "@/components/landing/Reveal";
import { CtaLink, WRAP } from "@/components/landing/parts";
import { PRIMARY_CTA, STATEMENT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/** The closing line before the footer: one sentence set large, with the main action at its end. */
export function Statement() {
  return (
    <section aria-label="Our aim" className={cn(WRAP, "pt-28 lg:pt-40")}>
      <Reveal className="mx-auto max-w-[62rem]">
        <p className="font-heading text-[clamp(2rem,4.6vw,4.25rem)] leading-[1.12] tracking-[-0.04em] text-balance">
          {STATEMENT.text}{" "}
          <CtaLink href={PRIMARY_CTA.href} tone="solid" className="ml-1 translate-y-[-0.35em] align-middle font-sans tracking-normal">
            {PRIMARY_CTA.label}
          </CtaLink>
        </p>
      </Reveal>
    </section>
  );
}
