"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import ConfirmModal from "@/components/ConfirmModal";
import InviteCodesSection from "@/components/clinic/InviteCodeSection";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { cn } from "@/lib/utils";

/*
 * The admin's clinic. Before it exists: a one-time create form (a clinic
 * cannot be edited after). After: its details and the doctor invite codes.
 */

type Clinic = {
  _id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  state: string;
  lga: string;
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  workingDays: number[];
};

const STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta",
  "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi",
  "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SLOT_LENGTHS = [15, 20, 30, 45, 60];
// Same rule as the server (lib/validations/clinic.schema.ts), checked after spaces are removed.
const NG_PHONE = /^(\+234|0)[789][01]\d{8}$/;

export default function ClinicPage() {
  const { data, error, mutate } = useSWR<{ clinic: Clinic | null }>("/api/clinics/mine", fetcher);

  if (error && !data)
    return (
      <p className="text-sm text-error-text" role="alert">
        {error.message}
      </p>
    );
  if (!data)
    return (
      <div className="max-w-3xl space-y-4" aria-busy="true" aria-label="Loading clinic">
        <Skeleton className="h-56 w-full rounded-xl" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </div>
    );

  return data.clinic ? (
    <div className="max-w-3xl space-y-4">
      <ClinicDetails clinic={data.clinic} />
      <InviteCodesSection />
    </div>
  ) : (
    <CreateClinic onCreated={(clinic) => mutate({ clinic }, { revalidate: false })} />
  );
}

function ClinicDetails({ clinic }: { clinic: Clinic }) {
  const facts = [
    ["Address", `${clinic.address}, ${clinic.lga}, ${clinic.state}`],
    ["Phone", clinic.phone],
    ["Email", clinic.email],
    ["Hours", `${clinic.openingTime} to ${clinic.closingTime}`],
    ["Visit length", `${clinic.slotDurationMinutes} minutes`],
  ] as const;

  return (
    <DataCard title={clinic.name} description="Clinic details are fixed once created.">
      <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 break-words font-medium">{value}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted-foreground">Open on</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {DAYS.map((d, i) => (
              <span
                key={d}
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs",
                  clinic.workingDays.includes(i) ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground line-through",
                )}
              >
                {d}
              </span>
            ))}
          </dd>
        </div>
      </dl>
    </DataCard>
  );
}

function CreateClinic({ onCreated }: { onCreated: (clinic: Clinic) => void }) {
  const router = useRouter();
  const me = useSWR<{ user: { email: string } }>("/api/users/me", fetcher);
  const [form, setForm] = useState({
    name: "",
    address: "",
    phone: "",
    state: "",
    lga: "",
    openingTime: "08:00",
    closingTime: "17:00",
    slotDurationMinutes: 30,
    workingDays: [1, 2, 3, 4, 5],
  });
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));
  const email = me.data?.user.email ?? "";
  const phone = form.phone.replace(/[\s-]/g, "");

  const problems = [
    form.name.trim().length < 2 && "a clinic name",
    form.address.trim().length < 5 && "the street address",
    !form.state && "the state",
    form.lga.trim().length < 2 && "the LGA",
    !NG_PHONE.test(phone) && "a Nigerian phone number",
    form.closingTime <= form.openingTime && "closing time after opening time",
    form.workingDays.length === 0 && "at least one open day",
  ].filter(Boolean) as string[];

  async function create() {
    setConfirming(false);
    setSaving(true);
    setError("");
    try {
      const { clinic } = await api<{ clinic: Clinic }>("/api/clinics", {
        method: "POST",
        body: JSON.stringify({ ...form, phone, email, name: form.name.trim(), address: form.address.trim(), lga: form.lga.trim() }),
      });
      toast.success(`${clinic.name} is ready`);
      onCreated(clinic);
      // The server re-issued the session with the new clinic; reload it.
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the clinic. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex gap-3 rounded-xl border border-warning-text/20 bg-warning-light px-4 py-3 text-sm text-warning-text">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>You can create one clinic, and its details cannot be changed later. Please check each field.</p>
      </div>

      <DataCard title="Your clinic" description="Patients see the name, address and hours when they book.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="name" label="Clinic name" required>
              <Input id="name" maxLength={120} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="For example: Oke-Ado Family Clinic" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="address" label="Street address" required>
              <Input id="address" maxLength={200} value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
          </div>
          <Field id="state" label="State" required>
            <Select value={form.state} onValueChange={(v) => set("state", v)}>
              <SelectTrigger id="state" className="w-full">
                <SelectValue placeholder="Choose a state" />
              </SelectTrigger>
              <SelectContent>
                {STATES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field id="lga" label="LGA" required>
            <Input id="lga" maxLength={100} value={form.lga} onChange={(e) => set("lga", e.target.value)} placeholder="For example: Ilorin South" />
          </Field>
          <Field id="phone" label="Phone" required>
            <Input id="phone" type="tel" maxLength={20} value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="0803 000 0000" />
          </Field>
          <Field id="email" label="Email">
            <Input id="email" type="email" value={email} disabled />
          </Field>
        </div>
      </DataCard>

      <DataCard title="Opening hours" description="Booking slots are made from these.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="openingTime" label="Opens">
            <Input id="openingTime" type="time" value={form.openingTime} onChange={(e) => set("openingTime", e.target.value)} />
          </Field>
          <Field id="closingTime" label="Closes">
            <Input id="closingTime" type="time" value={form.closingTime} onChange={(e) => set("closingTime", e.target.value)} />
          </Field>
          <Field id="slot" label="Visit length">
            <Select value={String(form.slotDurationMinutes)} onValueChange={(v) => set("slotDurationMinutes", Number(v))}>
              <SelectTrigger id="slot" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SLOT_LENGTHS.map((m) => (
                  <SelectItem key={m} value={String(m)}>
                    {m} minutes
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-medium">Open on</legend>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d, i) => {
              const on = form.workingDays.includes(i);
              return (
                <Button
                  key={d}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  onClick={() => set("workingDays", on ? form.workingDays.filter((x) => x !== i) : [...form.workingDays, i].sort((a, b) => a - b))}
                >
                  {d}
                </Button>
              );
            })}
          </div>
        </fieldset>
      </DataCard>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
        <p className={cn("text-[13px]", error ? "text-error-text" : "text-muted-foreground")} role={error ? "alert" : undefined}>
          {error || (problems.length ? `Still needed: ${problems.join(", ")}.` : "Ready. You will be asked to confirm.")}
        </p>
        <Button onClick={() => setConfirming(true)} disabled={saving || problems.length > 0 || !email}>
          {saving ? "Creating…" : "Create clinic"}
        </Button>
      </div>

      {confirming && (
        <ConfirmModal
          title={`Create ${form.name.trim()}?`}
          message="Clinic details cannot be changed after this. Check the name, address and hours first."
          confirmText="Create clinic"
          onConfirm={create}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
