import { Check, Eye, ShieldCheck } from "lucide-react";
import { Reveal } from "@/components/landing/Reveal";
import { Eyebrow, WRAP } from "@/components/landing/parts";
import { ScrollPiece, ScrollScope } from "@/components/landing/scroll";
import { APP_DEMO, PRODUCT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/**
 * "Built for health records": the safety facts on the left, and the
 * patient's own "who viewed my records" list on the right. Its rows come
 * in one at a time as the list moves up the screen, like a live log.
 */
export function Trust() {
  const { trust } = PRODUCT;
  return (
    <section id="trust" aria-labelledby="trust-title" className={cn(WRAP, "grid grid-cols-1 gap-14 py-24 lg:grid-cols-2 lg:items-center lg:py-32")}>
      <Reveal>
        <Eyebrow className="text-primary">{trust.eyebrow}</Eyebrow>
        <h2 id="trust-title" className="mt-4 text-[clamp(2.25rem,4.4vw,4rem)] leading-[1.02] tracking-[-0.04em]">
          {trust.title}
        </h2>
        <p className="mt-6 max-w-[34rem] text-[17px] leading-relaxed text-muted-foreground">{trust.body}</p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {trust.facts.map((fact) => (
            <li key={fact} className="flex items-start gap-2.5 text-[15px]">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              {fact}
            </li>
          ))}
        </ul>
      </Reveal>

      <Reveal delay={0.12} blur={false}>
        <div
          role="img"
          aria-label="A patient's page listing each time a doctor opened their records, with the clinic and the time."
          className="rounded-[1.6rem] bg-meadow p-5 sm:p-8"
        >
          <div className="rounded-2xl bg-card p-5 shadow-strong sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 font-heading text-lg">
                <Eye className="size-4.5 text-primary" aria-hidden="true" />
                Who viewed your records
              </p>
              <span className="text-[12px] text-muted-foreground">Last 30 days</span>
            </div>
            <ScrollScope offset={["start 0.85", "end 0.55"]}>
              <ul className="mt-4 divide-y divide-border">
                {APP_DEMO.access.map((row, i) => (
                  <ScrollPiece key={row.what} as="li" rise index={i} count={APP_DEMO.access.length} className="flex items-center gap-3 py-3 text-[13.5px]">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-medium text-primary">
                      {row.who
                        .split(" ")
                        .slice(1)
                        .map((p) => p[0])
                        .join("")}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{row.who}</span>
                      <span className="block truncate text-muted-foreground">
                        {row.what} · {row.where}
                      </span>
                    </span>
                    <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">{row.when}</span>
                  </ScrollPiece>
                ))}
              </ul>
            </ScrollScope>
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-success-light px-3.5 py-2.5 text-[12.5px] text-success-text">
              <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
              Records move to a new clinic only with your consent.
            </p>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
