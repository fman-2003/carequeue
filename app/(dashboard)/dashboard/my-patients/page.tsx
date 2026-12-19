"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { ChevronRight } from "lucide-react";
import { useSession } from "@/components/layout/SessionProvider";
import ClinicGuard from "@/components/ClinicGuard";
import SearchInput from "@/components/ui/SearchInput";
import PageTour from "@/components/ui/PageTour";
import DocumentsSection from "@/components/ehr/DocumentsSection";
import { MedicinesEditor } from "@/components/ehr/MedicinesEditor";
import { ProfileSummary } from "@/components/ehr/ProfileSummary";
import { VisitTimeline } from "@/components/ehr/VisitTimeline";
import type { MedicalProfile, VisitRecord } from "@/components/ehr/types";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TOURS } from "@/lib/tour";
import { fetcher } from "@/lib/hooks/fetcher";

/*
 * A doctor's patients in two lists: those who chose this doctor, and those
 * who chose no doctor (every doctor at the clinic may help them). Each
 * patient's chart opens in a side sheet: health profile (the doctor can add
 * and remove current medicines), every visit from every clinic, documents.
 * Opening a chart is logged for the patient to see.
 */

type Patient = { _id: string; name: string; email?: string; phone?: string };
type List = "mine" | "open";

const LISTS: Record<List, { title: string; description: string; empty: string }> = {
  mine: {
    title: "Patients who chose you",
    description: "Open a patient to see their health profile, visits from every clinic, and documents.",
    empty: "No patient has chosen you as their doctor yet.",
  },
  open: {
    title: "Patients with no preferred doctor",
    description: "These patients chose no doctor, so every doctor at your clinic can see their records.",
    empty: "Every patient at your clinic has chosen a doctor.",
  },
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

export default function MyPatientsPage() {
  const { clinicId, role } = useSession();
  const { data, error } = useSWR<{ patients: Patient[]; open: Patient[] }>("/api/doctors/my-patients", fetcher);
  const [list, setList] = useState<List>("mine");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Patient | null>(null);
  const copy = LISTS[list];

  const patients = useMemo(() => {
    const all = (list === "mine" ? data?.patients : data?.open) ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((p) => [p.name, p.email, p.phone].some((v) => v?.toLowerCase().includes(q)));
  }, [data, list, search]);

  return (
    <ClinicGuard hasClinic={!!clinicId} role={role}>
      <PageTour tourId="doctor-my-patients" steps={TOURS.doctor["my-patients"]} />
      <Tabs value={list} onValueChange={(value) => setList(value as List)} className="mb-4">
        <TabsList>
          <TabsTrigger value="mine">My patients{data && ` (${data.patients.length})`}</TabsTrigger>
          <TabsTrigger value="open">No preferred doctor{data && ` (${data.open.length})`}</TabsTrigger>
        </TabsList>
      </Tabs>
      <DataCard
        title={copy.title}
        description={copy.description}
        action={
          <div className="w-full sm:w-72">
            <SearchInput placeholder="Search by name, email or phone" onSearch={setSearch} />
          </div>
        }
        footer={data && `${patients.length} patient${patients.length === 1 ? "" : "s"}${search ? " found" : ""}`}
      >
        {error && !data ? (
          <p className="text-sm text-error-text" role="alert">
            {error.message}
          </p>
        ) : !data ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading patients">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[4.5rem] rounded-lg" />
            ))}
          </div>
        ) : patients.length === 0 ? (
          <EmptyNote>{search ? "No patients match your search." : copy.empty}</EmptyNote>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {patients.map((p) => (
              <li key={p._id}>
                <button
                  type="button"
                  onClick={() => setSelected(p)}
                  className="lift flex w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left hover:border-primary/50"
                >
                  <Avatar className="size-10">
                    <AvatarFallback className="bg-accent text-sm text-primary">{initials(p.name)}</AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">{p.phone || p.email}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DataCard>

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          {selected && <PatientChart patient={selected} clinicId={clinicId} />}
        </SheetContent>
      </Sheet>
    </ClinicGuard>
  );
}

function PatientChart({ patient, clinicId }: { patient: Patient; clinicId: string | null }) {
  const base = `/api/ehr/patients/${patient._id}`;
  const profile = useSWR<{ profile: MedicalProfile | null }>(`${base}/profile`, fetcher);
  const visits = useSWR<{ records: VisitRecord[] }>(`${base}/visits`, fetcher);
  const clinics = new Set((visits.data?.records ?? []).map((r) => r.clinicId?._id).filter(Boolean)).size;

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle className="text-xl">{patient.name}</SheetTitle>
        <SheetDescription>{[patient.email, patient.phone].filter(Boolean).join(" · ")}</SheetDescription>
      </SheetHeader>

      <Tabs defaultValue="profile" className="px-4 pb-6">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="profile">Health profile</TabsTrigger>
          <TabsTrigger value="visits">Visits{visits.data && ` (${visits.data.records.length})`}</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="pt-4">
          {profile.error ? (
            <p className="text-sm text-error-text">{profile.error.message}</p>
          ) : !profile.data ? (
            <ChartSkeleton />
          ) : (
            <ProfileSummary
              profile={profile.data.profile}
              medicines={
                <MedicinesEditor
                  patientId={patient._id}
                  medicines={profile.data.profile?.currentMedications ?? []}
                  // The server sent the new list: show it without asking again.
                  onSaved={(currentMedications) =>
                    profile.mutate(
                      (d) => d && { ...d, profile: { ...d.profile, currentMedications } },
                      { revalidate: false },
                    )
                  }
                  onStale={() => profile.mutate()}
                />
              }
            />
          )}
        </TabsContent>

        <TabsContent value="visits" className="pt-4">
          {visits.error ? (
            <p className="text-sm text-error-text">{visits.error.message}</p>
          ) : !visits.data ? (
            <ChartSkeleton />
          ) : (
            <>
              {clinics > 1 && (
                <p className="mb-3 text-[13px] text-muted-foreground">Seen at {clinics} clinics. Every visit is here, newest first.</p>
              )}
              <VisitTimeline records={visits.data.records} currentClinicId={clinicId} />
            </>
          )}
        </TabsContent>

        <TabsContent value="documents" className="pt-4">
          <DocumentsSection patientId={patient._id} canUpload />
        </TabsContent>
      </Tabs>
    </>
  );
}

function ChartSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  );
}
