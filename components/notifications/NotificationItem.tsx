"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Hourglass,
  Siren,
  Stethoscope,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatMoment } from "@/lib/utils/time";
import type { NotificationType } from "@/lib/notifications/catalog";
import { Countdown } from "./Countdown";
import type { NotificationItemData } from "./types";

/*
 * One notification. Layout after the 21st.dev "Notification Panel" (Liro
 * UI, id 27135): icon, title, text and a meta line, with the buttons under
 * the text. Open items show their buttons; closed ones say what happened
 * ("You accepted on WhatsApp · 10 Dec, 10:42") in grey.
 */

const ICONS: Record<NotificationType, LucideIcon> = {
  appointment_request: CalendarPlus,
  appointment_booked: CalendarClock,
  appointment_confirmed: CalendarCheck,
  visit_reminder: CalendarClock,
  high_risk_check_in: CalendarClock,
  appointment_cancelled_patient: CalendarX,
  appointment_cancelled_doctor: CalendarX,
  visit_completed: Stethoscope,
  visit_missed: CalendarX,
  waitlist_joined: Hourglass,
  waitlist_offer: Hourglass,
  doctor_request: UserPlus,
  doctor_request_accepted: UserCheck,
  doctor_request_declined: UserX,
  doctor_request_expired: UserX,
  patient_left: UserMinus,
  patient_urgent: Siren,
};

const WHATSAPP_NOTE: Record<string, string> = {
  accepted: "Sent on WhatsApp",
  sent: "Sent on WhatsApp",
  delivered: "Delivered on WhatsApp",
  read: "Read on WhatsApp",
  failed: "WhatsApp could not deliver this",
};

export function NotificationItem({
  item,
  clockOffset,
  busy,
  onAnswer,
  onOfferEnded,
}: {
  item: NotificationItemData;
  clockOffset: number;
  busy: boolean;
  onAnswer: (item: NotificationItemData, action: string) => void;
  onOfferEnded: (item: NotificationItemData) => void;
}) {
  // The timer reached zero here: the buttons stop at once, before the server is asked.
  const [ended, setEnded] = useState(false);
  const open = item.open && !ended;
  const Icon = ICONS[item.type] ?? CalendarClock;
  const isOffer = item.type === "waitlist_offer";
  const meta = [formatMoment(item.createdAt), item.whatsapp && WHATSAPP_NOTE[item.whatsapp]].filter(Boolean).join(" · ");

  return (
    <li className={cn("flex gap-3 px-5 py-4", !item.read && "bg-accent/40")}>
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-primary">
        <Icon className="size-4" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="font-medium leading-snug">
            {item.title}
            {!item.read && <span className="sr-only"> (new)</span>}
          </p>
          {isOffer && item.open && item.expiresAt && (
            <Countdown
              expiresAt={item.expiresAt}
              clockOffset={clockOffset}
              onEnd={() => {
                setEnded(true);
                onOfferEnded(item);
              }}
            />
          )}
        </div>
        <p className="mt-0.5 text-sm text-muted-foreground">{item.body}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {meta}
          {open && item.type === "doctor_request" && item.expiresAt && ` · Answer by ${formatMoment(item.expiresAt)}`}
        </p>

        {open && item.actions.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {item.actions.map((action, index) => (
              <Button
                key={action.id}
                size="sm"
                variant={index === 0 && action.id !== "CANCEL" ? "default" : "outline"}
                disabled={busy}
                onClick={() => onAnswer(item, action.id)}
              >
                {action.label}
              </Button>
            ))}
            {item.link !== "/dashboard/notifications" && (
              <Button size="sm" variant="link" asChild>
                <Link href={item.link}>View</Link>
              </Button>
            )}
          </div>
        ) : (
          (item.outcome || ended) && (
            <p className="mt-2 text-[13px] text-muted-foreground">{item.outcome ?? "Offer ended"}</p>
          )
        )}
      </div>

      {!item.read && <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
    </li>
  );
}
