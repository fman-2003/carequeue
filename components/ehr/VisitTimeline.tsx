import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDay } from "@/lib/utils/time";
import type { VisitRecord } from "./types";

/*
 * Every visit, from every clinic, on one timeline (the record follows the
 * patient). Each visit is a native <details>: a one-line summary that opens
 * to the full notes, with keyboard and screen-reader support built in.
 * A badge names the clinic; the viewer's own clinic reads "This clinic".
 */

const shortDay = new Intl.DateTimeFormat("en-NG", { day: "numeric", month: "short", timeZone: "Africa/Lagos" });

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (children == null || children === "") return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line">{children}</dd>
    </div>
  );
}

export function VisitTimeline({
  records,
  currentClinicId,
  showNotes = true,
}: {
  records: VisitRecord[];
  currentClinicId?: string | null;
  /** The doctor's working notes. Off in the patient's own view, as before. */
  showNotes?: boolean;
}) {
  if (records.length === 0) return <p className="text-sm text-muted-foreground">No visit records yet.</p>;

  return (
    <ol className="relative space-y-3">
      <span aria-hidden="true" className="absolute bottom-4 left-[27px] top-4 w-px bg-border" />
      {records.map((r, i) => {
        const day = r.appointmentId?.date ?? r.createdAt;
        const here = !!currentClinicId && r.clinicId?._id === currentClinicId;
        const vitals = r.vitals
          ? [
              r.vitals.bloodPressure && `BP ${r.vitals.bloodPressure}`,
              r.vitals.temperature && `${r.vitals.temperature} °C`,
              r.vitals.pulseRate && `Pulse ${r.vitals.pulseRate}`,
              r.vitals.oxygenSaturation && `SpO₂ ${r.vitals.oxygenSaturation}%`,
              r.vitals.weight && `${r.vitals.weight} kg`,
            ].filter(Boolean)
          : [];
        return (
          <li key={r._id} className="relative flex items-start gap-3">
            <span className="relative z-10 mt-2 grid h-8 w-14 shrink-0 place-items-center rounded-full bg-secondary font-mono text-[11px] tabular-nums ring-4 ring-card">
              {shortDay.format(new Date(day))}
            </span>
            <details className="group min-w-0 flex-1 rounded-lg border border-border bg-card" open={i === 0}>
              <summary className="flex cursor-pointer list-none items-start justify-between gap-3 rounded-lg px-4 py-3 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{r.diagnosis || r.chiefComplaint}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        here ? "bg-primary text-primary-foreground" : "bg-info-light text-info-text",
                      )}
                    >
                      {here ? "This clinic" : (r.clinicId?.name ?? "Another clinic")}
                    </span>
                    {r.doctorId?.name && <span>{r.doctorId.name}</span>}
                    <span>
                      {formatDay(day)}
                      {r.appointmentId?.timeSlot && ` · ${r.appointmentId.timeSlot.slice(0, 5)}`}
                    </span>
                  </span>
                </span>
                <ChevronDown aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>

              <dl className="grid gap-3 border-t border-border px-4 py-3 text-sm sm:grid-cols-2">
                <Field label="Complaint">{r.chiefComplaint}</Field>
                <Field label="Diagnosis">{r.diagnosis}</Field>
                {vitals.length > 0 && <Field label="Vitals">{vitals.join(" · ")}</Field>}
                <Field label="Treatment plan">{r.treatmentPlan}</Field>
                {showNotes && (
                  <div className="sm:col-span-2">
                    <Field label="Notes">{r.clinicalNotes}</Field>
                  </div>
                )}
                {!!r.prescriptions?.length && (
                  <div className="sm:col-span-2">
                    <Field label="Prescriptions">
                      <ul className="mt-1 divide-y divide-border rounded-md border border-border">
                        {r.prescriptions.map((rx, k) => (
                          <li key={k} className="px-3 py-2">
                            <span className="font-medium">{rx.medication}</span>{" "}
                            <span className="text-muted-foreground">
                              {rx.dosage} · {rx.frequency} · {rx.duration}
                              {rx.instructions && ` · ${rx.instructions}`}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Field>
                  </div>
                )}
                {!!r.labTestsOrdered?.length && <Field label="Lab tests">{r.labTestsOrdered.join(", ")}</Field>}
                {r.followUpDate && <Field label="Follow-up">{formatDay(r.followUpDate)}</Field>}
                {r.referral && <Field label="Referral">{r.referral}</Field>}
              </dl>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
