import Image from "next/image";
import { CalendarDays, CalendarPlus, LayoutDashboard, ListOrdered, Search, Users } from "lucide-react";
import { Mark } from "@/components/layout/Mark";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { APP_DEMO } from "@/components/landing/content";
import { cn } from "@/lib/utils";

const NAV_ICONS = [LayoutDashboard, CalendarDays, CalendarPlus, ListOrdered, Users];
const RISK_TONE: Record<string, string> = { Low: "bg-success", Medium: "bg-warning", High: "bg-destructive" };
const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .join("");

/**
 * The real appointments screen, drawn in HTML with made-up patients. It is
 * one picture to a screen reader (role="img"), so the fake rows are not read out.
 */
export function AppFrame() {
  return (
    <div
      role="img"
      aria-label="The CareQueue appointments page: today's visits with each patient's doctor, time, status and missed-visit risk."
      className="overflow-hidden rounded-t-2xl border border-white/40 bg-card text-left text-foreground shadow-[0_30px_80px_-20px_rgb(0_0_0/0.45)] lg:rounded-t-[1.4rem]"
    >
      <div className="grid md:grid-cols-[200px_1fr]">
        <aside className="hidden border-r border-border bg-background/60 p-4 md:block">
          <div className="flex items-center gap-2 px-1">
            <Mark className="size-7" />
            <span className="font-heading text-[15px]">CareQueue</span>
          </div>
          <ul className="mt-6 space-y-1 text-[13px]">
            {APP_DEMO.nav.map((label, i) => {
              const Icon = NAV_ICONS[i];
              return (
                <li key={label} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2", i === 1 ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="min-w-0 p-4 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-heading text-xl tracking-[-0.02em]">Appointments</p>
              <p className="text-[13px] text-muted-foreground">{APP_DEMO.date}</p>
            </div>
            <div className="flex items-center gap-2 text-[12px]">
              {["Today", "Upcoming", "Past"].map((tab, i) => (
                <span key={tab} className={cn("rounded-full border px-3 py-1", i === 0 ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground")}>
                  {tab}
                </span>
              ))}
              <span className="hidden items-center gap-1.5 rounded-full border border-border px-3 py-1 text-muted-foreground sm:flex">
                <Search className="size-3.5" aria-hidden="true" />
                Search patients
              </span>
            </div>
          </div>

          <div className="mt-5 overflow-hidden rounded-xl border border-border">
            <div className="hidden grid-cols-[1.4fr_1.2fr_0.6fr_0.9fr_0.7fr] gap-3 bg-muted/60 px-4 py-2.5 text-[11.5px] text-muted-foreground sm:grid">
              <span>Patient</span>
              <span>Doctor</span>
              <span>Time</span>
              <span>Status</span>
              <span>Risk of missing</span>
            </div>
            <ul className="divide-y divide-border">
              {APP_DEMO.rows.map((row) => (
                <li key={row.patient} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-[13px] sm:grid-cols-[1.4fr_1.2fr_0.6fr_0.9fr_0.7fr]">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[11px] font-medium text-primary">{initials(row.patient)}</span>
                    <span className="truncate font-medium">{row.patient}</span>
                  </span>
                  <span className="hidden truncate text-muted-foreground sm:block">{row.doctor}</span>
                  <span className="hidden tabular-nums sm:block">{row.time}</span>
                  <span>
                    <StatusBadge status={row.status} />
                  </span>
                  <span className="hidden items-center gap-1.5 text-muted-foreground sm:flex">
                    <span className={cn("size-2 rounded-full", RISK_TONE[row.risk])} aria-hidden="true" />
                    {row.risk}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The WhatsApp reminder that floats over the app frame. */
export function WhatsAppToast({ className }: { className?: string }) {
  return (
    <div className={cn("w-[300px] rounded-2xl border border-border bg-card p-3.5 text-left text-foreground shadow-strong", className)}>
      <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Image src="/brand/whatsapp.svg" alt="" width={18} height={18} className="size-[18px]" />
        <span className="font-medium text-foreground">WhatsApp</span>
        <span className="ml-auto">now</span>
      </div>
      <p className="mt-2 text-[13px] leading-snug">{APP_DEMO.toast}</p>
      <span className="mt-2.5 block rounded-lg border border-border py-1.5 text-center text-[12.5px] font-medium text-primary">Cancel Appointment</span>
    </div>
  );
}
