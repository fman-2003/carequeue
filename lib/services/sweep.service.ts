import { expireDueOffers } from "@/lib/services/waitlist.service";
import { expireDoctorRequests } from "@/lib/services/doctor-request.service";
import { runInBackground } from "@/lib/utils/background";

/**
 * Ends waitlist offers and doctor requests whose time is up, so a freed
 * slot passes to the next patient within about a minute instead of at the
 * daily cron. Busy routes call this (the bell's summary, the waitlist page,
 * the WhatsApp webhook). It runs after the response, at most once a minute
 * per server.
 */
const EVERY_MS = 60_000;
let lastRun = 0;

export function sweepSoon() {
  const now = Date.now();
  if (now - lastRun < EVERY_MS) return;
  lastRun = now;
  runInBackground("sweep", async () => {
    const results = await Promise.allSettled([expireDueOffers(), expireDoctorRequests()]);
    for (const result of results) if (result.status === "rejected") console.error("[sweep]", result.reason);
  });
}
