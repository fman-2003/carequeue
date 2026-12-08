import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Mark } from "@/components/layout/Mark";
import { FOOTER } from "@/components/landing/content";

/** The sky panel at the bottom of every public page: a logo tab, link cells, contact and the legal line. */
export function SiteFooter() {
  const line = "border-white/25";
  return (
    <footer className="mx-2 mt-24 overflow-clip rounded-t-[1.75rem] bg-meadow px-3 pt-4 text-white sm:mx-4 sm:px-6 sm:pt-6 lg:mx-6 lg:mt-32 lg:rounded-t-[2.25rem]">
      <div className="mx-auto max-w-[1320px]">
        <div className="flex w-full items-center gap-3 rounded-t-[1.25rem] bg-glow px-5 py-5 text-foreground sm:w-1/2 sm:px-6">
          <Mark className="size-9" />
          <span className="font-heading text-2xl tracking-[-0.03em]">CareQueue</span>
        </div>

        <ul className={`grid grid-cols-2 border-t border-l ${line} lg:grid-cols-4`}>
          {FOOTER.links.map((link) => (
            <li key={link.href} className={`border-r border-b ${line}`}>
              <Link
                href={link.href}
                className="group flex items-center justify-between px-5 py-5 text-[15px] transition-colors hover:bg-white/10 sm:px-6"
              >
                {link.label}
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-4 text-glow transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none"
                />
              </Link>
            </li>
          ))}
        </ul>

        <div className={`grid border-l ${line} lg:grid-cols-2`}>
          <p className={`border-r border-b ${line} px-5 py-6 text-[15px] leading-relaxed text-white/90 sm:px-6`}>{FOOTER.blurb}</p>
          <p className={`border-r border-b ${line} px-5 py-6 text-[15px] sm:px-6`}>
            <a href={`mailto:${FOOTER.email}`} className="underline-offset-4 hover:underline">
              {FOOTER.email}
            </a>
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-6 pb-14 text-[13px] text-white/80 sm:flex-row sm:justify-between">
          <p>© {new Date().getFullYear()} CareQueue</p>
          <p>{FOOTER.legal}</p>
        </div>
      </div>
    </footer>
  );
}
