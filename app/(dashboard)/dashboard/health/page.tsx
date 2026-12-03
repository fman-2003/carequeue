"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { useSession } from "@/components/layout/SessionProvider";
import DocumentsSection from "@/components/ehr/DocumentsSection";
import type { MedicalProfile } from "@/components/ehr/types";
import PageTour from "@/components/ui/PageTour";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field, ListField } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TOURS } from "@/lib/tour";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { cn } from "@/lib/utils";

/*
 * The patient's own health profile. Doctors at their clinic read it in the
 * patient chart, so allergies and blood details are worth keeping current.
 */

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENOTYPES = ["AA", "AS", "SS", "AC", "SC"];
const LISTS = [
  { key: "allergies", label: "Allergies", placeholder: "For example: penicillin", tone: "bg-error-light text-error-text" },
  { key: "chronicConditions", label: "Long-term conditions", placeholder: "For example: type 2 diabetes", tone: "bg-warning-light text-warning-text" },
  { key: "pastSurgeries", label: "Past surgeries", placeholder: "For example: appendix removed, 2019", tone: "bg-secondary text-secondary-foreground" },
  { key: "familyHistory", label: "Family history", placeholder: "For example: father, high blood pressure", tone: "bg-secondary text-secondary-foreground" },
] as const;

type ListKey = (typeof LISTS)[number]["key"];
type Form = {
  bloodGroup: string;
  genotype: string;
  gender: string;
  dateOfBirth: string; // YYYY-MM-DD
  height: string;
  weight: string;
  contactName: string;
  contactRelationship: string;
  contactPhone: string;
  insuranceProvider: string;
  insuranceNumber: string;
} & Record<ListKey, string[]>;

function toForm(p: MedicalProfile | null): Form {
  return {
    bloodGroup: p?.bloodGroup ?? "",
    genotype: p?.genotype ?? "",
    gender: p?.gender ?? "",
    dateOfBirth: p?.dateOfBirth ? p.dateOfBirth.slice(0, 10) : "",
    height: p?.height ? String(p.height) : "",
    weight: p?.weight ? String(p.weight) : "",
    contactName: p?.emergencyContact?.name ?? "",
    contactRelationship: p?.emergencyContact?.relationship ?? "",
    contactPhone: p?.emergencyContact?.phone ?? "",
    insuranceProvider: p?.insuranceProvider ?? "",
    insuranceNumber: p?.insuranceNumber ?? "",
    allergies: p?.allergies ?? [],
    chronicConditions: p?.chronicConditions ?? [],
    pastSurgeries: p?.pastSurgeries ?? [],
    familyHistory: p?.familyHistory ?? [],
  };
}

export default function HealthProfilePage() {
  const { id: userId } = useSession();
  const { data, error } = useSWR<{ profile: MedicalProfile | null }>("/api/ehr/profile", fetcher, { revalidateOnFocus: false });

  return (
    <div className="max-w-3xl space-y-4">
      <PageTour tourId="patient-health" steps={TOURS.patient.health} />
      {error && !data ? (
        <p className="text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading health profile">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-72 w-full rounded-xl" />
        </div>
      ) : (
        // Rendered once the profile is here, so the form starts from it.
        <ProfileForm initial={toForm(data.profile)} />
      )}
      <DataCard title="Documents" description="Lab results, scans and letters you want your doctors to see.">
        <DocumentsSection patientId={userId} canUpload />
      </DataCard>
    </div>
  );
}

function ProfileForm({ initial }: { initial: Form }) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const missing = (
    [
      ["bloodGroup", "blood group"],
      ["genotype", "genotype"],
      ["gender", "sex"],
      ["dateOfBirth", "date of birth"],
      ["height", "height"],
      ["weight", "weight"],
    ] as const
  )
    .filter(([key]) => !form[key])
    .map(([, label]) => label);
  // The server takes an emergency contact only with all three parts.
  const contactParts = [form.contactName, form.contactRelationship, form.contactPhone].filter((v) => v.trim()).length;
  const contactHalfDone = contactParts > 0 && contactParts < 3;

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api("/api/ehr/profile", {
        method: "PATCH",
        body: JSON.stringify({
          bloodGroup: form.bloodGroup,
          genotype: form.genotype,
          gender: form.gender,
          dateOfBirth: new Date(`${form.dateOfBirth}T00:00:00Z`).toISOString(),
          height: Number(form.height),
          weight: Number(form.weight),
          allergies: form.allergies,
          chronicConditions: form.chronicConditions,
          pastSurgeries: form.pastSurgeries,
          familyHistory: form.familyHistory,
          emergencyContact:
            contactParts === 3
              ? { name: form.contactName.trim(), relationship: form.contactRelationship.trim(), phone: form.contactPhone.trim() }
              : undefined,
          insuranceProvider: form.insuranceProvider.trim(),
          insuranceNumber: form.insuranceNumber.trim(),
        }),
      });
      toast.success("Health profile saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DataCard title="The basics" description="Fields marked * are needed before you can save.">
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
          <Field id="bloodGroup" label="Blood group" required>
            <Select value={form.bloodGroup} onValueChange={(v) => set("bloodGroup", v)}>
              <SelectTrigger id="bloodGroup" className="w-full">
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {BLOOD_GROUPS.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="genotype" label="Genotype" required>
            <Select value={form.genotype} onValueChange={(v) => set("genotype", v)}>
              <SelectTrigger id="genotype" className="w-full">
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                {GENOTYPES.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="gender" label="Sex" required>
            <Select value={form.gender} onValueChange={(v) => set("gender", v)}>
              <SelectTrigger id="gender" className="w-full">
                <SelectValue placeholder="Choose" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="female">Female</SelectItem>
                <SelectItem value="male">Male</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field id="dateOfBirth" label="Date of birth" required>
            <Input
              id="dateOfBirth"
              type="date"
              min="1900-01-01"
              max={new Date().toISOString().slice(0, 10)}
              value={form.dateOfBirth}
              onChange={(e) => set("dateOfBirth", e.target.value)}
            />
          </Field>
          <Field id="height" label="Height (cm)" required>
            <Input id="height" type="number" inputMode="decimal" min={30} max={300} value={form.height} onChange={(e) => set("height", e.target.value)} placeholder="170" />
          </Field>
          <Field id="weight" label="Weight (kg)" required>
            <Input id="weight" type="number" inputMode="decimal" min={1} max={700} value={form.weight} onChange={(e) => set("weight", e.target.value)} placeholder="70" />
          </Field>
        </div>
      </DataCard>

      <DataCard title="Medical history" description="Add each item and press Enter. Allergies matter most.">
        <div className="space-y-5">
          {LISTS.map((list) => (
            <ListField
              key={list.key}
              id={list.key}
              label={list.label}
              placeholder={list.placeholder}
              tone={list.tone}
              items={form[list.key]}
              onChange={(items) => set(list.key, items)}
            />
          ))}
        </div>
      </DataCard>

      <DataCard title="Emergency contact" description="Fill all three, or leave all three empty.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="contactName" label="Full name">
            <Input id="contactName" maxLength={100} value={form.contactName} onChange={(e) => set("contactName", e.target.value)} />
          </Field>
          <Field id="contactRelationship" label="Relationship">
            <Input
              id="contactRelationship"
              maxLength={100}
              value={form.contactRelationship}
              onChange={(e) => set("contactRelationship", e.target.value)}
              placeholder="For example: sister"
            />
          </Field>
          <Field id="contactPhone" label="Phone">
            <Input id="contactPhone" type="tel" maxLength={30} value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} placeholder="0803 000 0000" />
          </Field>
        </div>
        {contactHalfDone && <p className="mt-3 text-[13px] text-warning-text">Add the missing parts of the contact, or clear them all.</p>}
      </DataCard>

      <DataCard title="Insurance" description="Optional. Your HMO or NHIA details.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="insuranceProvider" label="Provider">
            <Input id="insuranceProvider" maxLength={150} value={form.insuranceProvider} onChange={(e) => set("insuranceProvider", e.target.value)} />
          </Field>
          <Field id="insuranceNumber" label="Member number">
            <Input id="insuranceNumber" maxLength={100} value={form.insuranceNumber} onChange={(e) => set("insuranceNumber", e.target.value)} />
          </Field>
        </div>
      </DataCard>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
        <p className={cn("text-[13px]", error ? "text-error-text" : "text-muted-foreground")} role={error ? "alert" : undefined}>
          {error || (missing.length ? `Still needed: ${missing.join(", ")}.` : "Only doctors at your clinic can see this.")}
        </p>
        <Button onClick={save} disabled={saving || missing.length > 0 || contactHalfDone}>
          {saving ? "Saving…" : "Save health profile"}
        </Button>
      </div>
    </>
  );
}
