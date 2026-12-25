import { Fragment } from "react";
import { WRAP } from "@/components/landing/parts";
import { RoleCta } from "@/components/landing/RoleCta";
import { ScrollPiece, ScrollScope } from "@/components/landing/scroll";
import { STATEMENT } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const WORDS = STATEMENT.text.split(" ");

/**
 * The closing line before the footer: one sentence set large, with the
 * main action at its end. The words start faint and turn to ink one by
 * one as the sentence moves up the screen, and fade back on the way up.
 * The end point is "end 0.6", not the middle, so the last word lights up
 * even on a tall screen, where the footer below gives little room to
 * scroll.
 */
export function Statement() {
  return (
    <section aria-label="Our aim" className={cn(WRAP, "pt-28 lg:pt-40")}>
      <ScrollScope offset={["start 0.85", "end 0.6"]} className="mx-auto max-w-[62rem]">
        <p className="font-heading text-[clamp(2rem,4.6vw,4.25rem)] leading-[1.12] tracking-[-0.04em] text-balance">
          {WORDS.map((word, i) => (
            <Fragment key={i}>
              <ScrollPiece index={i} count={WORDS.length}>
                {word}
              </ScrollPiece>{" "}
            </Fragment>
          ))}
          {/* The nudge up lines the button up with the big type; on phones the type is too small for it and the button would cover the line above. */}
          <RoleCta tone="solid" className="ml-1 align-middle font-sans tracking-normal sm:translate-y-[-0.35em]" />
        </p>
      </ScrollScope>
    </section>
  );
}
