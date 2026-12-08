import Image from "next/image";
import { Clock3, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * One small, made-up screen per step of "One visit, start to finish",
 * drawn in HTML. Shown beside the step wheel; decorative (aria-hidden there).
 */

const CARD = "rounded-2xl bg-card p-5 text-left text-foreground shadow-strong";
const LABEL = "text-[12px] text-muted-foreground";

function Bubble({ children, time }: { children: React.ReactNode; time: string }) {
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2 text-[12px]">
        <Image src="/brand/whatsapp.svg" alt="" width={18} height={18} className="size-[18px]" />
        <span className="font-medium">CareQueue on WhatsApp</span>
      </div>
      <div className="mt-3 rounded-xl rounded-tl-sm bg-success-light px-3.5 py-2.5 text-[13.5px] leading-snug">
        {children}
        <span className="mt-1 block text-right text-[11px] text-muted-foreground">{time}</span>
      </div>
      <span className="mt-3 block rounded-lg border border-border py-1.5 text-center text-[12.5px] font-medium text-primary">Cancel Appointment</span>
    </div>
  );
}

function Book() {
  const slots = ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30"];
  const taken = new Set(["08:30", "09:30", "11:00"]);
  return (
    <div className={CARD}>
      <p className={LABEL}>Dr Bisi Adeleke · Thu 3 Dec</p>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[13px] tabular-nums">
        {slots.map((s) => (
          <span
            key={s}
            className={cn(
              "rounded-lg border py-2 text-center",
              s === "10:30" ? "border-primary bg-primary text-primary-foreground" : taken.has(s) ? "border-transparent bg-muted text-muted-foreground line-through" : "border-border",
            )}
          >
            {s}
          </span>
        ))}
      </div>
      <span className="mt-4 block rounded-lg bg-primary py-2 text-center text-[13px] font-medium text-primary-foreground">Book 10:30</span>
    </div>
  );
}

function Refill() {
  return (
    <div className={CARD}>
      <p className={LABEL}>Waitlist offer</p>
      <p className="mt-1 font-heading text-xl tracking-[-0.02em]">A 09:00 slot just opened</p>
      <p className="text-[13px] text-muted-foreground">Dr Emeka Nwosu · Thu 3 Dec</p>
      <p className="mt-4 flex items-center gap-1.5 text-[13px] text-warning-text">
        <Clock3 className="size-4" aria-hidden="true" />
        44 min left to take it
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2 text-[13px] font-medium">
        <span className="rounded-lg bg-primary py-2 text-center text-primary-foreground">Take the slot</span>
        <span className="rounded-lg border border-border py-2 text-center">Pass</span>
      </div>
    </div>
  );
}

function Visit() {
  return (
    <div className={CARD}>
      <p className="font-heading text-lg">Funmilayo Adeyemi, 34</p>
      <p className={LABEL}>Records from 2 clinics</p>
      <dl className="mt-4 space-y-3 text-[13px]">
        <div>
          <dt className={LABEL}>Allergies</dt>
          <dd className="mt-1 flex gap-1.5">
            <span className="rounded-full bg-error-light px-2 py-0.5 text-error-text">Penicillin</span>
          </dd>
        </div>
        <div>
          <dt className={LABEL}>Medicines</dt>
          <dd className="mt-1">Amlodipine 5 mg, once a day</dd>
        </div>
        <div>
          <dt className={LABEL}>Last visit</dt>
          <dd className="mt-1">12 Oct · Ibadan Central Clinic</dd>
        </div>
      </dl>
    </div>
  );
}

function Record() {
  const vitals = [
    ["Blood pressure", "128/84"],
    ["Temperature", "36.9 °C"],
    ["Pulse", "76 bpm"],
  ];
  return (
    <div className={CARD}>
      <p className={LABEL}>Visit note · Thu 3 Dec</p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {vitals.map(([k, v]) => (
          <div key={k} className="rounded-lg bg-muted/70 px-2.5 py-2">
            <p className="text-[11px] text-muted-foreground">{k}</p>
            <p className="text-[14px] font-medium tabular-nums">{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[13px]">
        <span className={LABEL}>Prescription</span>
        <br />
        Amlodipine 5 mg, once a day, 30 days
      </p>
    </div>
  );
}

function FollowUp() {
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <div className={CARD}>
      <p className={LABEL}>Follow-up</p>
      <p className="mt-1 font-heading text-xl tracking-[-0.02em]">Thu 17 Dec, with Dr Adeleke</p>
      <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11.5px] tabular-nums">
        {/* December 2026 starts on a Tuesday: one empty cell for Monday. */}
        <span />
        {days.map((d) => (
          <span key={d} className={cn("rounded-md py-1", d === 17 ? "bg-primary text-primary-foreground" : d === 3 ? "bg-muted" : "text-muted-foreground")}>
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

function Insights() {
  const week = [62, 74, 58, 81, 69, 40, 22];
  return (
    <div className={CARD}>
      <div className="flex items-end justify-between">
        <div>
          <p className={LABEL}>Missed visits, this month</p>
          <p className="font-heading text-3xl tabular-nums">6.2%</p>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-success-light px-2 py-0.5 text-[12px] text-success-text">
          <TrendingDown className="size-3.5" aria-hidden="true" />
          1.8 pts
        </span>
      </div>
      <div className="mt-5 flex h-24 items-end gap-2">
        {week.map((h, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <span className="w-full rounded-t-md bg-primary/80" style={{ height: `${h}%` }} />
            <span className="text-[10.5px] text-muted-foreground">{"MTWTFSS"[i]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The visual for step `index` (0 to 7, in the order of PRODUCT.steps.items). */
export function StepVisual({ index }: { index: number }) {
  switch (index) {
    case 0:
      return <Book />;
    case 1:
      return <Bubble time="08:12">Your appointment at Ilorin Family Clinic is confirmed: Thu 3 Dec at 10:30.</Bubble>;
    case 2:
      return <Bubble time="Wed 18:00">Hi Chiamaka, this is a reminder about your appointment tomorrow, Thu 3 Dec at 10:30.</Bubble>;
    case 3:
      return <Refill />;
    case 4:
      return <Visit />;
    case 5:
      return <Record />;
    case 6:
      return <FollowUp />;
    default:
      return <Insights />;
  }
}
