"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { useSession } from "@/components/layout/SessionProvider";
import SearchInput from "@/components/ui/SearchInput";
import Pagination from "@/components/ui/Pagination";
import PageTour from "@/components/ui/PageTour";
import { VisitTimeline } from "@/components/ehr/VisitTimeline";
import type { VisitRecord } from "@/components/ehr/types";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TOURS } from "@/lib/tour";
import { fetcher } from "@/lib/hooks/fetcher";

/*
 * The patient's own record: every visit from every clinic, and who has
 * opened it ("Who viewed my records", from the access log).
 */

type View = {
  _id: string;
  createdAt: string;
  resource: "profile" | "visits" | "documents" | "chart";
  viewerId: { name: string } | null;
  clinicId: { name: string } | null;
};

const PER_PAGE = 10;
const RESOURCE_LABELS: Record<View["resource"], string> = {
  profile: "Health profile",
  visits: "Visit records",
  documents: "Documents",
  chart: "Full chart",
};
const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

export default function MyRecordsPage() {
  return (
    <div className="space-y-4">
      <PageTour tourId="patient-my-records" steps={TOURS.patient["my-records"]} />
      <Tabs defaultValue="visits">
        <TabsList>
          <TabsTrigger value="visits">Visits</TabsTrigger>
          <TabsTrigger value="views">Who viewed my records</TabsTrigger>
        </TabsList>
        <TabsContent value="visits" className="pt-2">
          <Visits />
        </TabsContent>
        <TabsContent value="views" className="pt-2">
          <Views />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Visits() {
  const { clinicId } = useSession();
  const { data, error } = useSWR<{ records: VisitRecord[] }>("/api/ehr/visits/my-records", fetcher);
  const [search, setSearch] = useState("");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  const records = useMemo(() => {
    const q = search.trim().toLowerCase();
    const found = (data?.records ?? []).filter(
      (r) =>
        !q ||
        [r.doctorId?.name, r.clinicId?.name, r.diagnosis, ...(r.prescriptions ?? []).map((rx) => rx.medication)].some((v) =>
          v?.toLowerCase().includes(q),
        ),
    );
    const time = (r: VisitRecord) => new Date(r.appointmentId?.date ?? r.createdAt).getTime();
    return found.sort((a, b) => (order === "asc" ? time(a) - time(b) : time(b) - time(a)));
  }, [data, search, order]);

  const clinics = new Set((data?.records ?? []).map((r) => r.clinicId?._id).filter(Boolean)).size;
  const totalPages = Math.max(1, Math.ceil(records.length / PER_PAGE));
  const shown = records.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  return (
    <DataCard
      title="Your visits"
      description={
        clinics > 1
          ? `From ${clinics} clinics. Your record follows you, so every CareQueue clinic you visit adds to it.`
          : "Your record follows you, so every CareQueue clinic you visit adds to it."
      }
    >
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="min-w-52 flex-1">
          <SearchInput
            placeholder="Search by doctor, clinic, diagnosis or medicine"
            onSearch={(q) => {
              setSearch(q);
              setPage(1);
            }}
          />
        </div>
        <Select
          value={order}
          onValueChange={(v) => {
            setOrder(v as "desc" | "asc");
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Order" className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="desc">Newest first</SelectItem>
            <SelectItem value="asc">Oldest first</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && !data ? (
        <p className="text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : !data ? (
        <ListSkeleton />
      ) : shown.length === 0 ? (
        <EmptyNote>{search ? "No visits match your search." : "No visit records yet. They appear here after a doctor writes up your visit."}</EmptyNote>
      ) : (
        <VisitTimeline records={shown} currentClinicId={clinicId} showNotes={false} />
      )}

      {data && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
          summary={`${records.length} visit${records.length === 1 ? "" : "s"}${search ? " found" : ""}`}
        />
      )}
    </DataCard>
  );
}

function Views() {
  const { data, error } = useSWR<{ views: View[] }>("/api/ehr/access-log", fetcher);
  const views = data?.views ?? [];

  return (
    <DataCard
      title="Who viewed my records"
      description="Each time a doctor opens your records, it is listed here for a year."
      flush
    >
      {error && !data ? (
        <p className="p-5 text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : !data ? (
        <div className="p-5">
          <ListSkeleton />
        </div>
      ) : views.length === 0 ? (
        <EmptyNote>No doctor has opened your records yet.</EmptyNote>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Doctor</TableHead>
              <TableHead>Clinic</TableHead>
              <TableHead>What they opened</TableHead>
              <TableHead className="pr-5 text-right">When</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {views.map((v) => (
              <TableRow key={v._id}>
                <TableCell className="pl-5 font-medium">{v.viewerId?.name ?? "A doctor"}</TableCell>
                <TableCell className="text-muted-foreground">{v.clinicId?.name ?? "–"}</TableCell>
                <TableCell>{RESOURCE_LABELS[v.resource] ?? v.resource}</TableCell>
                <TableCell className="pr-5 text-right text-muted-foreground tabular-nums">{when.format(new Date(v.createdAt))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </DataCard>
  );
}
