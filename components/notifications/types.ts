import type { NotificationAction, NotificationKind, NotificationType } from "@/lib/notifications/catalog";

/** One item as GET /api/notifications sends it (dates arrive as text). */
export type NotificationItemData = {
  _id: string;
  type: NotificationType;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  ref: { model: "Appointment" | "Waitlist" | "DoctorRequest"; id: string } | null;
  actions: NotificationAction[];
  /** Buttons still work. */
  open: boolean;
  expiresAt: string | null;
  /** "You accepted on WhatsApp · 10 Dec, 10:42" once closed. */
  outcome: string | null;
  read: boolean;
  /** Delivery of the WhatsApp copy: accepted, sent, delivered, read or failed. */
  whatsapp: string | null;
  createdAt: string;
};

export type NotificationCounts = { open: number; unread: number };

export type NotificationPage = {
  items: NotificationItemData[];
  page: number;
  totalPages: number;
  counts: NotificationCounts;
  serverNow: string;
};

/** The bell's numbers, shared by the header and the page. */
export const SUMMARY_URL = "/api/notifications/summary";
