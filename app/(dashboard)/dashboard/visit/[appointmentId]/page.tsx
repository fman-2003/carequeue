"use client";

import { use, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowLeft, Plus, X } from "lucide-react";
import { toast } from "sonner";
import type { MedicalProfile, VisitRecord } from "@/components/ehr/types";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field, ListField } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { addDays, formatDay } from "@/lib/utils/time";

/*
 * The doctor's write-up of one visit. The patient's allergies and key
 * facts stay in view beside the form. The first save creates the record;
 * later saves update it.
 */

type Appointment = {
  _id: string;
  date: string;
  timeSlot: string;
  status: string;
  patientId: { _id: string; name: string } | null;
  clinicId: { name: string } | null;
};
type Rx = NonNullable<VisitRecord["prescriptions"]>[number];

const VITALS = [
  { key: "bloodPressure", label: "Blood pressure (mmHg)", placeholder: "120/80", type: "text" },
  { key: "temperature", label: "Temperature (°C)", placeholder: "37.0", type: "number" },
  { key: "pulseRate", label: "Pulse (bpm)", placeholder: "72", type: "number" },
  { key: "respiratoryRate", label: "Breaths per minute", placeholder: "16", type: "number" },
  { key: "oxygenSaturation", label: "Oxygen saturation (%)", placeholder: "98", type: "number" },
  { key: "weight", label: "Weight (kg)", placeholder: "70", type: "number" },
] as const;
const NOTES = [
  { key: "chiefComplaint", label: "Complaint", rows: 2 },
  { key: "diagnosis", label: "Diagnosis", rows: 2 },
  { key: "clinicalNotes", label: "Clinical notes", rows: 5 },
  { key: "treatmentPlan", label: "Treatment plan", rows: 3 },
] as const;
const EMPTY_RX: Rx = { medication: "", dosage: "", frequency: "", duration: "", instructions: "" };

type VitalKey = (typeof VITALS)[number]["key"];
type NoteKey = (typeof NOTES)[number]["key"];
type Form = Record<VitalKey | NoteKey, string> & {
  prescriptions: Rx[];
  labTestsOrdered: string[];
  followUpDate: string;
  referral: string;
};

function toForm(r: VisitRecord | null): Form {
  const vital = (key: VitalKey) => (r?.vitals?.[key] != null ? String(r.vitals[key]) : "");
  return {
    bloodPressure: vital("bloodPressure"),
    temperature: vital("temperature"),
    pulseRate: vital("pulseRate"),
    respiratoryRate: vital("respiratoryRate"),
    oxygenSaturation: vital("oxygenSaturation"),
    weight: vital("weight"),
    chiefComplaint: r?.chiefComplaint ?? "",
    diagnosis: r?.diagnosis ?? "",
    clinicalNotes: r?.clinicalNotes ?? "",
    treatmentPlan: r?.treatmentPlan ?? "",
    prescriptions: r?.prescriptions ?? [],
    labTestsOrdered: r?.labTestsOrdered ?? [],
    followUpDate: r?.followUpDate ? r.followUpDate.slice(0, 10) : "",
    referral: r?.referral ?? "",
  };
}

export default function VisitPage({ params }: { params: Promise<{ appointmentId: string }> }) {
  const { appointmentId } = use(params);
  const appt = useSWR<{ appointment: Appointment }>(`/api/appointments/${appointmentId}`, fetcher);
  const visit = useSWR<{ record: VisitRecord | null }>(`/api/ehr/visits/${appointmentId}`, fetcher, { revalidateOnFocus: false });
  const appointment = appt.data?.appointment;
  const error = appt.error ?? visit.error;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard/appointments">
            <ArrowLeft /> Appointments
          </Link>
        </Button>
        {appointment && (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{appointment.patientId?.name ?? "Patient"}</span> · {formatDay(appointment.date)} ·{" "}
            {appointment.timeSlot.slice(0, 5)}
            {appointment.clinicId?.name && ` · ${appointment.clinicId.name}`}
          </p>
        )}
      </div>

      {error ? (
        <p className="text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : !appointment || !visit.data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading visit">
          <Skeleton className="h-40 w-full rounded-xl" />
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : (
        <VisitForm appointmentId={appointmentId} appointment={appointment} initial={visit.data.record} />
      )}
    </div>
  );
}

function VisitForm({ appointmentId, appointment, initial }: { appointmentId: string; appointment: Appointment; initial: VisitRecord | null }) {
  const patientId = appointment.patientId?._id;
  // A 404 means this patient chose another doctor: retrying will not change that.
  const profile = useSWR<{ profile: MedicalProfile | null }>(patientId ? `/api/ehr/profile?patientId=${patientId}` : null, fetcher, {
    shouldRetryOnError: false,
  });
  const recordHidden = profile.error instanceof ApiError && profile.error.status === 404;
  const [form, setForm] = useState(() => toForm(initial));
  const [exists, setExists] = useState(!!initial);
  const [rx, setRx] = useState<Rx>(EMPTY_RX);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const missing = NOTES.filter((n) => !form[n.key].trim()).map((n) => n.label.toLowerCase());
  const rxReady = !!(rx.medication.trim() && rx.dosage.trim() && rx.frequency.trim() && rx.duration.trim());

  function addRx() {
    if (!rxReady) return;
    set("prescriptions", [...form.prescriptions, { ...rx, instructions: rx.instructions?.trim() || undefined }]);
    setRx(EMPTY_RX);
  }

  async function save() {
    setSaving(true);
    setError("");
    const num = (v: string) => (v.trim() ? Number(v) : undefined);
    try {
      await api(exists ? `/api/ehr/visits/${appointmentId}` : "/api/ehr/visits", {
        method: exists ? "PATCH" : "POST",
        body: JSON.stringify({
          appointmentId,
          patientId,
          chiefComplaint: form.chiefComplaint.trim(),
          diagnosis: form.diagnosis.trim(),
          clinicalNotes: form.clinicalNotes.trim(),
          treatmentPlan: form.treatmentPlan.trim(),
          vitals: {
            bloodPressure: form.bloodPressure.trim() || undefined,
            temperature: num(form.temperature),
            pulseRate: num(form.pulseRate),
            respiratoryRate: num(form.respiratoryRate),
            oxygenSaturation: num(form.oxygenSaturation),
            weight: num(form.weight),
          },
          prescriptions: form.prescriptions,
          labTestsOrdered: form.labTestsOrdered,
          followUpDate: form.followUpDate ? new Date(`${form.followUpDate}T00:00:00Z`).toISOString() : undefined,
          referral: form.referral.trim() || undefined,
        }),
      });
      setExists(true);
      toast.success("Visit record saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const p = profile.data?.profile;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="order-2 space-y-4 lg:order-1">
        <DataCard title="Vitals" description="Optional. Fill what you measured.">
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {VITALS.map((v) => (
              <Field key={v.key} id={v.key} label={v.label}>
                <Input
                  id={v.key}
                  type={v.type}
                  inputMode={v.type === "number" ? "decimal" : undefined}
                  step="any"
                  min={0}
                  value={form[v.key]}
                  onChange={(e) => set(v.key, e.target.value)}
                  placeholder={v.placeholder}
                />
              </Field>
            ))}
          </div>
        </DataCard>

        <DataCard title="Notes" description="All four are needed to save.">
          <div className="space-y-4">
            {NOTES.map((n) => (
              <Field key={n.key} id={n.key} label={n.label} required>
                <Textarea id={n.key} rows={n.rows} maxLength={n.key === "clinicalNotes" || n.key === "treatmentPlan" ? 5000 : 2000} value={form[n.key]} onChange={(e) => set(n.key, e.target.value)} />
              </Field>
            ))}
          </div>
        </DataCard>

        <DataCard title="Prescriptions">
          {form.prescriptions.length > 0 && (
            <ul className="mb-4 divide-y divide-border rounded-lg border border-border">
              {form.prescriptions.map((item, i) => (
                <li key={`${item.medication}-${i}`} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    <span className="font-medium">{item.medication}</span>{" "}
                    <span className="text-muted-foreground">
                      {item.dosage} · {item.frequency} · {item.duration}
                      {item.instructions && ` · ${item.instructions}`}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove ${item.medication}`}
                    onClick={() => set("prescriptions", form.prescriptions.filter((_, k) => k !== i))}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(
              [
                ["medication", "Medicine", "Amoxicillin 500mg"],
                ["dosage", "Dose", "1 capsule"],
                ["frequency", "How often", "Three times daily"],
                ["duration", "For how long", "7 days"],
              ] as const
            ).map(([key, label, placeholder]) => (
              <Field key={key} id={`rx-${key}`} label={label}>
                <Input id={`rx-${key}`} maxLength={key === "medication" ? 200 : 100} value={rx[key]} onChange={(e) => setRx({ ...rx, [key]: e.target.value })} placeholder={placeholder} />
              </Field>
            ))}
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Field id="rx-instructions" label="Instructions (optional)">
                <Input id="rx-instructions" maxLength={1000} value={rx.instructions ?? ""} onChange={(e) => setRx({ ...rx, instructions: e.target.value })} placeholder="Take after food" />
              </Field>
            </div>
            <Button type="button" variant="outline" onClick={addRx} disabled={!rxReady}>
              <Plus /> Add medicine
            </Button>
          </div>
        </DataCard>

        <DataCard title="Tests and next steps">
          <div className="space-y-4">
            <ListField
              id="labTests"
              label="Lab tests ordered"
              placeholder="For example: full blood count"
              tone="bg-info-light text-info-text"
              items={form.labTestsOrdered}
              onChange={(items) => set("labTestsOrdered", items)}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="followUpDate" label="Follow-up date (optional)">
                <Input id="followUpDate" type="date" min={addDays(appointment.date.slice(0, 10), 1)} value={form.followUpDate} onChange={(e) => set("followUpDate", e.target.value)} />
              </Field>
              <Field id="referral" label="Referral (optional)">
                <Input id="referral" maxLength={1000} value={form.referral} onChange={(e) => set("referral", e.target.value)} placeholder="For example: physiotherapy" />
              </Field>
            </div>
          </div>
        </DataCard>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
          <p className={error ? "text-[13px] text-error-text" : "text-[13px] text-muted-foreground"} role={error ? "alert" : undefined}>
            {error || (missing.length ? `Still needed: ${missing.join(", ")}.` : exists ? "Saved. Changes update the record." : "Ready to save.")}
          </p>
          <Button onClick={save} disabled={saving || missing.length > 0}>
            {saving ? "Saving…" : exists ? "Save changes" : "Save visit record"}
          </Button>
        </div>
      </div>

      {/* What a doctor must not miss, in view while writing. */}
      <DataCard title="Before you write" className="order-1 h-auto lg:sticky lg:top-4 lg:order-2">
        {recordHidden ? (
          <p className="text-sm text-muted-foreground">
            Only the patient&apos;s current doctor can see the full record. You can still write the notes for this visit.
          </p>
        ) : profile.error ? (
          <p className="text-sm text-error-text">{profile.error.message}</p>
        ) : !profile.data ? (
          <Skeleton className="h-24 w-full" />
        ) : !p ? (
          <p className="text-sm text-muted-foreground">No health profile yet.</p>
        ) : (
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Allergies</p>
              <p className={p.allergies?.length ? "font-medium text-error-text" : ""}>{p.allergies?.length ? p.allergies.join(", ") : "None recorded"}</p>
            </div>
            <dl className="grid grid-cols-3 gap-2">
              {(
                [
                  ["Blood", p.bloodGroup],
                  ["Genotype", p.genotype],
                  ["Weight", p.weight ? `${p.weight} kg` : undefined],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="font-medium">{value || "–"}</dd>
                </div>
              ))}
            </dl>
            {!!p.chronicConditions?.length && (
              <div>
                <p className="text-xs text-muted-foreground">Long-term conditions</p>
                <p>{p.chronicConditions.join(", ")}</p>
              </div>
            )}
            {!!p.currentMedications?.length && (
              <div>
                <p className="text-xs text-muted-foreground">Current medicines</p>
                <p>{p.currentMedications.map((m) => m.name).join(", ")}</p>
              </div>
            )}
          </div>
        )}
      </DataCard>
    </div>
  );
}
