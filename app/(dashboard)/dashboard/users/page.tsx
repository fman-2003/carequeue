"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { useSession } from "@/components/layout/SessionProvider";
import ClinicGuard from "@/components/ClinicGuard";
import SearchInput from "@/components/ui/SearchInput";
import Pagination from "@/components/ui/Pagination";
import PageTour from "@/components/ui/PageTour";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TOURS } from "@/lib/tour";
import { fetcher } from "@/lib/hooks/fetcher";
import { formatDay } from "@/lib/utils/time";

/*
 * The admin's people: the doctors and patients of their clinic. A row opens
 * a side sheet. Doctors show their booking numbers; patients show contact
 * details only (admins do not see clinical records).
 */

type Person = {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: "doctor" | "patient";
  createdAt: string;
  preferredDoctorId?: string | null;
};
type DoctorStats = {
  total: number;
  completed: number;
  pending: number;
  cancelled: number;
  noShow: number;
  waitlistCount: number;
  completionRate: number;
  noShowRate: number;
};

const PER_PAGE = 15;

export default function UsersPage() {
  const { clinicId } = useSession();
  const { data, error } = useSWR<{ doctors: Person[]; patients: Person[] }>(clinicId ? "/api/admin/users" : null, fetcher);
  const [selected, setSelected] = useState<Person | null>(null);
  const doctors = data?.doctors ?? [];
  const doctorName = (id?: string | null) => doctors.find((d) => d._id === id)?.name;

  return (
    <ClinicGuard hasClinic={!!clinicId} role="admin">
      <PageTour tourId="admin-users" steps={TOURS.admin.users} />
      {error && !data ? (
        <p className="text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : (
        <Tabs defaultValue="doctors">
          <TabsList>
            <TabsTrigger value="doctors">Doctors{data && ` (${data.doctors.length})`}</TabsTrigger>
            <TabsTrigger value="patients">Patients{data && ` (${data.patients.length})`}</TabsTrigger>
          </TabsList>
          <TabsContent value="doctors" className="pt-2">
            <PeopleTable
              title="Doctors"
              description="Doctors join with an invite code from the Clinic page."
              people={data?.doctors}
              onOpen={setSelected}
            />
          </TabsContent>
          <TabsContent value="patients" className="pt-2">
            <PeopleTable
              title="Patients"
              description="Patients whose current clinic is yours."
              people={data?.patients}
              onOpen={setSelected}
              extra={(p) => doctorName(p.preferredDoctorId) ?? "–"}
              extraLabel="Preferred doctor"
            />
          </TabsContent>
        </Tabs>
      )}

      <Sheet open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
          {selected && <PersonDetail person={selected} preferredDoctor={doctorName(selected.preferredDoctorId)} />}
        </SheetContent>
      </Sheet>
    </ClinicGuard>
  );
}

function PeopleTable({
  title,
  description,
  people,
  onOpen,
  extra,
  extraLabel,
}: {
  title: string;
  description: string;
  people?: Person[];
  onOpen: (p: Person) => void;
  extra?: (p: Person) => string;
  extraLabel?: string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const found = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = [...(people ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    return q ? all.filter((p) => [p.name, p.email, p.phone].some((v) => v?.toLowerCase().includes(q))) : all;
  }, [people, search]);
  const totalPages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const shown = found.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  return (
    <DataCard
      title={title}
      description={description}
      flush
      action={
        <div className="w-full sm:w-72">
          <SearchInput
            placeholder="Search by name, email or phone"
            onSearch={(q) => {
              setSearch(q);
              setPage(1);
            }}
          />
        </div>
      }
    >
      {!people ? (
        <div className="space-y-2 p-5" aria-busy="true" aria-label="Loading">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyNote>{search ? "Nobody matches your search." : `No ${title.toLowerCase()} yet.`}</EmptyNote>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5">Name</TableHead>
              <TableHead className="hidden md:table-cell">Phone</TableHead>
              {extraLabel && <TableHead className="hidden lg:table-cell">{extraLabel}</TableHead>}
              <TableHead className="hidden pr-5 text-right sm:table-cell">Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((p) => (
              <TableRow key={p._id}>
                <TableCell className="max-w-0 pl-5 sm:max-w-none">
                  <button type="button" onClick={() => onOpen(p)} className="block w-full truncate text-left font-medium hover:underline">
                    {p.name}
                  </button>
                  <span className="block truncate text-[13px] text-muted-foreground">{p.email}</span>
                </TableCell>
                <TableCell className="hidden text-muted-foreground tabular-nums md:table-cell">{p.phone || "–"}</TableCell>
                {extra && <TableCell className="hidden text-muted-foreground lg:table-cell">{extra(p)}</TableCell>}
                <TableCell className="hidden pr-5 text-right text-muted-foreground tabular-nums sm:table-cell">{formatDay(p.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {people && (
        <div className="px-5 pb-4">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setPage}
            summary={`${found.length} ${found.length === 1 ? title.toLowerCase().slice(0, -1) : title.toLowerCase()}${search ? " found" : ""}`}
          />
        </div>
      )}
    </DataCard>
  );
}

function PersonDetail({ person, preferredDoctor }: { person: Person; preferredDoctor?: string }) {
  const isDoctor = person.role === "doctor";
  const { data, error } = useSWR<{ stats: DoctorStats | null }>(isDoctor ? `/api/admin/doctor-stats?doctorId=${person._id}` : null, fetcher);
  const s = data?.stats;

  const facts: [string, string][] = [
    ["Email", person.email],
    ["Phone", person.phone || "–"],
    ["Joined", formatDay(person.createdAt)],
    ...(isDoctor ? [] : ([["Preferred doctor", preferredDoctor ?? "Not chosen"]] as [string, string][])),
  ];

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle className="text-xl">{person.name}</SheetTitle>
        <SheetDescription className="capitalize">{person.role}</SheetDescription>
      </SheetHeader>
      <div className="space-y-5 px-4 pb-6 text-sm">
        <dl className="grid grid-cols-2 gap-2">
          {facts.map(([label, value]) => (
            <div key={label} className="min-w-0 rounded-lg bg-muted/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-0.5 truncate font-medium">{value}</dd>
            </div>
          ))}
        </dl>

        {isDoctor && (
          <section>
            <h3 className="mb-2 font-sans text-xs font-medium uppercase tracking-wide text-muted-foreground">All-time bookings</h3>
            {error ? (
              <p className="text-error-text">{error.message}</p>
            ) : !data ? (
              <Skeleton className="h-32 w-full" />
            ) : !s || s.total === 0 ? (
              <p className="text-muted-foreground">No bookings yet.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  [
                    ["Bookings", s.total],
                    ["Completed", s.completed],
                    ["Pending", s.pending],
                    ["Cancelled", s.cancelled],
                    ["No-shows", s.noShow],
                    ["On waitlist", s.waitlistCount],
                    ["Completion rate", `${s.completionRate}%`],
                    ["No-show rate", `${s.noShowRate}%`],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-border px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 text-lg font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        )}
      </div>
    </>
  );
}
