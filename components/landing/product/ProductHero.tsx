import Image from "next/image";
import { Enter } from "@/components/landing/Reveal";
import { Eyebrow } from "@/components/landing/parts";
import { RoleCta } from "@/components/landing/RoleCta";
import { AppFrame, WhatsAppToast } from "@/components/landing/product/AppFrame";
import { ScrollShift } from "@/components/landing/scroll";
import { PRODUCT } from "@/components/landing/content";

/**
 * The product page's first screen: centred words on the green panel and the
 * real appointments screen rising from its bottom edge, cut off by the panel.
 * As the page starts to scroll, the screen grows from 92% to full size and
 * rises 32px; the WhatsApp toast rises a little more, so it seems to float
 * above it.
 */
export function ProductHero() {
  return (
    <section aria-labelledby="product-title" className="px-2 pt-2 sm:px-4 lg:px-6">
      {/* flow-root keeps the frame's negative margin inside the panel (overflow: clip alone does not). */}
      <div className="relative flow-root overflow-clip rounded-[1.75rem] bg-meadow lg:rounded-[2.25rem]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 z-20 rounded-[1.25rem] border border-white/30 sm:inset-5 lg:inset-6 lg:rounded-[1.6rem]"
        />

        <div className="relative z-10 mx-auto max-w-[60rem] px-6 pt-20 text-center sm:pt-24 lg:pt-28">
          <Enter>
            <Eyebrow className="text-glow/90">{PRODUCT.hero.eyebrow}</Eyebrow>
          </Enter>
          <h1 id="product-title" className="mt-5 text-[clamp(2.6rem,5.6vw,5.25rem)] leading-[0.98] font-medium tracking-[-0.04em] text-balance text-glow">
            {PRODUCT.hero.title.map((line, i) => (
              <Enter key={line} as="span" delay={0.08 + i * 0.1} className="block">
                {line}
              </Enter>
            ))}
          </h1>
          <Enter delay={0.3}>
            <p className="mx-auto mt-6 max-w-[40rem] text-[17px] leading-relaxed text-white/85 sm:text-lg">{PRODUCT.hero.body}</p>
          </Enter>
          <Enter delay={0.4} className="mt-9 flex justify-center">
            <RoleCta />
          </Enter>
        </div>

        {/* A negative bottom margin lets the panel's edge cut the frame off. */}
        <Enter delay={0.55} className="relative z-10 mx-auto -mb-28 mt-14 w-[calc(100%-2.5rem)] max-w-[68rem] sm:-mb-20 lg:mt-20">
          <ScrollShift scale={[0.92, 1]} y={[32, 0]} className="origin-top">
            <AppFrame />
          </ScrollShift>
          <Enter delay={1.3} className="absolute -top-40 -right-4 hidden xl:block">
            <ScrollShift y={[0, -40]}>
              <div aria-hidden="true">
                <WhatsAppToast />
              </div>
            </ScrollShift>
          </Enter>
        </Enter>
      </div>
    </section>
  );
}

/** "Works with": the two outside services patients meet, with their real icons. */
export function WorksWith() {
  const tools = [
    { name: "WhatsApp", icon: "/brand/whatsapp.svg" },
    { name: "Claude", icon: "/brand/claude.svg" },
  ];
  return (
    <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-center gap-x-10 gap-y-4 px-5 py-12">
      <p className="font-mono text-[13px] tracking-wide text-muted-foreground uppercase">{PRODUCT.worksWith}</p>
      <ul className="flex items-center gap-10">
        {tools.map((t) => (
          <li key={t.name} className="flex items-center gap-2.5 font-heading text-xl tracking-[-0.02em]">
            <Image src={t.icon} alt="" width={28} height={28} className="size-7" />
            {t.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
