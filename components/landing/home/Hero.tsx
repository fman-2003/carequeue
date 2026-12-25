import Image from "next/image";
import consult from "@/public/doctor-talking-to-patient.jpg";
import { Enter } from "@/components/landing/Reveal";
import { Eyebrow } from "@/components/landing/parts";
import { RoleCta } from "@/components/landing/RoleCta";
import { HERO } from "@/components/landing/content";
import { HeroCard, HeroDrift } from "@/components/landing/home/HeroCard";

/**
 * The first screen: a dark olive card with an inner frame line. Words on
 * the left, the photograph on the right fading into the ground, and three
 * chips sitting on the frame's bottom line. On phones the photograph moves
 * under the words. HeroCard shrinks and dims it as the page scrolls on.
 */
export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-2 pt-2 sm:px-4 lg:px-6">
      <HeroCard className="relative flex flex-col overflow-clip rounded-[1.75rem] bg-ground-deep lg:h-[calc(100svh-5.5rem)] lg:min-h-[640px] lg:max-h-[900px] lg:rounded-[2.25rem]">
        {/* A soft pool of light behind the words. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(70%_60%_at_15%_30%,color-mix(in_oklab,var(--p-accent)_55%,transparent),transparent_70%)]"
        />

        <div className="relative z-20 flex flex-1 flex-col justify-center px-6 pt-14 pb-10 sm:px-12 lg:max-w-[50%] lg:py-24 lg:pr-0 lg:pl-20">
          <Enter>
            <Eyebrow className="text-glow/90">{HERO.eyebrow}</Eyebrow>
          </Enter>
          <h1
            id="hero-title"
            className="mt-5 text-[clamp(3rem,6.4vw,6rem)] leading-[0.96] font-medium tracking-[-0.04em] text-balance text-glow"
          >
            {HERO.title.map((line, i) => (
              <Enter key={line} as="span" delay={0.08 + i * 0.1} className="block">
                {line}
              </Enter>
            ))}
          </h1>
          <Enter delay={0.3}>
            <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-white/85 sm:text-lg">{HERO.body}</p>
          </Enter>
          <Enter delay={0.4} className="mt-9">
            <RoleCta />
          </Enter>
        </div>

        <div className="relative h-80 overflow-clip sm:h-[28rem] lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[58%]">
          <Enter kind="zoom" className="absolute inset-0">
            <HeroDrift>
              <Image
                src={consult}
                alt="A doctor checks a patient's blood pressure across a desk in a consulting room."
                fill
                placeholder="blur"
                loading="eager"
                fetchPriority="high"
                sizes="(min-width: 1024px) 58vw, 100vw"
                className="object-cover object-[78%_center] [mask-image:linear-gradient(to_bottom,transparent_10%,black_42%)] lg:object-[92%_center] lg:[mask-image:linear-gradient(to_right,transparent,black_38%)]"
              />
            </HeroDrift>
          </Enter>
          {/* Settles the bright photograph into the olive card. */}
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-ground-deep/55 via-transparent to-transparent" />
        </div>

        {/* The inner frame line, and the chips that sit on its bottom edge. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 z-30 rounded-[1.25rem] border border-white/30 sm:inset-5 lg:inset-6 lg:rounded-[1.6rem]"
        />
        <ul className="absolute bottom-5 left-6 z-30 hidden translate-y-1/2 gap-3 sm:flex lg:bottom-6 lg:left-20">
          {HERO.chips.map((chip, i) => (
            <li key={chip}>
              <Enter delay={0.5 + i * 0.08}>
                <span className="block rounded-full border border-white/30 bg-ground-deep px-4 py-2 font-mono text-[12px] tracking-wide text-white/90 uppercase">
                  + {chip}
                </span>
              </Enter>
            </li>
          ))}
        </ul>
      </HeroCard>
    </section>
  );
}
