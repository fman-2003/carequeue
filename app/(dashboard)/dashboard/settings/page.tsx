"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/layout/SessionProvider";
import ConfirmModal from "@/components/ConfirmModal";
import ChangeClinicFlow from "@/components/clinic/ChangeClinicFlow";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field, PasswordInput } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { cn } from "@/lib/utils";
import { TRANSFER_RULES, type Language } from "@/lib/constants";

/*
 * Account settings. Patients: their clinic (set once, then changed through
 * the guarded flow), preferred doctor and chat language. Doctors: their
 * clinic, read-only. Everyone: password.
 */

type Me = {
  clinicId?: string | { _id: string } | null;
  preferredDoctorId?: string | { _id: string } | null;
  preferredLanguage?: Language;
};
type Clinic = { _id: string; name: string; state?: string };
type Doctor = { _id: string; name: string };

const idOf = (v: Me["clinicId"]) => (v ? (typeof v === "string" ? v : v._id) : "");
const LANGUAGE_OPTIONS: { value: Language; label: string; note: string }[] = [
  { value: "en", label: "English", note: "The assistant replies in English." },
  { value: "yo", label: "Yorùbá", note: "Olùrànlọ́wọ́ yóò dáhùn ní Yorùbá." },
];

export default function SettingsPage() {
  const { role } = useSession();
  const me = useSWR<{ user: Me }>("/api/users/me", fetcher);
  const user = me.data?.user;
  const clinicId = idOf(user?.clinicId);

  return (
    <div className="max-w-3xl space-y-4">
      {me.error && !me.data ? (
        <p className="text-sm text-error-text" role="alert">
          {me.error.message}
        </p>
      ) : !user ? (
        <Skeleton className="h-40 w-full rounded-xl" aria-busy="true" aria-label="Loading settings" />
      ) : (
        <>
          {role !== "admin" && <ClinicCard role={role} clinicId={clinicId} onChanged={() => me.mutate()} />}
          {role === "patient" && clinicId && (
            // Keyed by clinic so a clinic change resets the choice.
            <PreferredDoctorCard key={clinicId} current={idOf(user.preferredDoctorId)} onSaved={() => me.mutate()} />
          )}
          {role === "patient" && <LanguageCard current={user.preferredLanguage ?? "en"} onSaved={() => me.mutate()} />}
        </>
      )}
      <PasswordCard />
    </div>
  );
}

function ClinicCard({ role, clinicId, onChanged }: { role: string; clinicId: string; onChanged: () => void }) {
  const router = useRouter();
  const { data } = useSWR<{ clinics: Clinic[] }>("/api/clinics/all", fetcher);
  const clinics = data?.clinics ?? [];
  const current = clinics.find((c) => c._id === clinicId);
  const [changing, setChanging] = useState(false);
  const [choice, setChoice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  // First clinic for a patient: free, not counted as a change.
  async function setFirstClinic() {
    setConfirming(false);
    setSaving(true);
    try {
      await api("/api/users/clinic", { method: "PATCH", body: JSON.stringify({ clinicId: choice }) });
      toast.success("Clinic saved");
      // The server re-issued the session with the clinic; reload it.
      router.refresh();
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DataCard
      title="Your clinic"
      description={
        role === "doctor"
          ? "Your clinic comes from your invite code and cannot be changed."
          : clinicId
            ? `You can change clinic up to ${TRANSFER_RULES.maxPerYear} times in 12 months.`
            : "Choose the clinic you visit. You can book there and its doctors can see your record."
      }
    >
      {clinicId ? (
        changing ? (
          <ChangeClinicFlow
            clinics={clinics}
            currentClinicId={clinicId}
            onCancel={() => setChanging(false)}
            onDone={() => {
              setChanging(false);
              toast.success("Clinic changed");
              onChanged();
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">{current?.name ?? (data ? "Your clinic" : "…")}</p>
              {current?.state && <p className="text-[13px] text-muted-foreground">{current.state}</p>}
            </div>
            {role === "patient" && (
              <Button variant="outline" onClick={() => setChanging(true)}>
                Change clinic
              </Button>
            )}
          </div>
        )
      ) : role === "patient" ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field id="firstClinic" label="Clinic">
              <Select value={choice} onValueChange={setChoice}>
                <SelectTrigger id="firstClinic" className="w-full">
                  <SelectValue placeholder="Choose a clinic" />
                </SelectTrigger>
                <SelectContent>
                  {clinics.map((c) => (
                    <SelectItem key={c._id} value={c._id}>
                      {c.name}
                      {c.state ? ` · ${c.state}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Button onClick={() => setConfirming(true)} disabled={!choice || saving}>
            {saving ? "Saving…" : "Save clinic"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Your account is not linked to a clinic. Ask your clinic admin for a new invite code.</p>
      )}

      {confirming && (
        <ConfirmModal
          title={`Choose ${clinics.find((c) => c._id === choice)?.name ?? "this clinic"}?`}
          message={`Later changes are limited to ${TRANSFER_RULES.maxPerYear} in 12 months.`}
          confirmText="Save clinic"
          onConfirm={setFirstClinic}
          onCancel={() => setConfirming(false)}
        />
      )}
    </DataCard>
  );
}

function PreferredDoctorCard({ current, onSaved }: { current: string; onSaved: () => void }) {
  const { data, error } = useSWR<{ doctors: Doctor[] }>("/api/users", fetcher);
  const [choice, setChoice] = useState(current);
  const [saving, setSaving] = useState(false);
  const doctors = data?.doctors ?? [];

  async function save() {
    setSaving(true);
    try {
      await api("/api/users/preferred-doctor", { method: "PATCH", body: JSON.stringify({ preferredDoctorId: choice || null }) });
      toast.success(choice ? "Preferred doctor saved" : "Preferred doctor removed");
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const options = [{ _id: "", name: "No preference" }, ...doctors];

  return (
    <DataCard title="Preferred doctor" description="Booking starts with this doctor. You can still see others.">
      {error ? (
        <p className="text-sm text-error-text">{error.message}</p>
      ) : !data ? (
        <Skeleton className="h-24 w-full" />
      ) : doctors.length === 0 ? (
        <p className="text-sm text-muted-foreground">Your clinic has no doctors yet.</p>
      ) : (
        <div className="space-y-4">
          <RadioGroup value={choice} onValueChange={setChoice} className="grid gap-2 sm:grid-cols-2" aria-label="Preferred doctor">
            {options.map((d) => (
              <Label
                key={d._id || "none"}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
              >
                <RadioGroupItem value={d._id} />
                <span className={cn(!d._id && "text-muted-foreground")}>{d.name}</span>
              </Label>
            ))}
          </RadioGroup>
          <div className="flex justify-end">
            <Button onClick={save} disabled={saving || choice === current}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      )}
    </DataCard>
  );
}

function LanguageCard({ current, onSaved }: { current: Language; onSaved: () => void }) {
  const [saving, setSaving] = useState<Language | null>(null);

  async function choose(value: Language) {
    if (value === current) return;
    setSaving(value);
    try {
      await api("/api/users/profile", { method: "PATCH", body: JSON.stringify({ preferredLanguage: value }) });
      toast.success(value === "yo" ? "Language set to Yorùbá" : "Language set to English");
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <DataCard title="Language" description="For the booking assistant. You can also switch inside the chat.">
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Language">
        {LANGUAGE_OPTIONS.map((o) => {
          const on = (saving ?? current) === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!!saving}
              onClick={() => choose(o.value)}
              className={cn(
                "flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors",
                on ? "border-primary bg-accent" : "border-border hover:bg-muted/50",
              )}
            >
              <span>
                <span className="block font-medium">{o.label}</span>
                <span className="block text-[13px] text-muted-foreground">{o.note}</span>
              </span>
              {on && <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </DataCard>
  );
}

const EMPTY_PASSWORDS = { currentPassword: "", newPassword: "", confirmPassword: "" };

function PasswordCard() {
  const [form, setForm] = useState(EMPTY_PASSWORDS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  // The server rules (lib/validations/auth.schema.ts), shown as a checklist.
  const rules = [
    { ok: form.newPassword.length >= 8, label: "8 or more characters" },
    { ok: /[a-zA-Z]/.test(form.newPassword) && /[0-9]/.test(form.newPassword), label: "A letter and a number" },
    { ok: !!form.confirmPassword && form.newPassword === form.confirmPassword, label: "Both new passwords match" },
  ];
  const ready = !!form.currentPassword && rules.every((r) => r.ok);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setSaving(true);
    setError("");
    try {
      await api("/api/users/change-password", { method: "PATCH", body: JSON.stringify(form) });
      setForm(EMPTY_PASSWORDS);
      toast.success("Password changed. Use the new one next time you sign in.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not change the password. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DataCard title="Password" description="Enter your current password to set a new one.">
      <form onSubmit={save} className="space-y-4">
        <Field id="currentPassword" label="Current password">
          <PasswordInput id="currentPassword" autoComplete="current-password" maxLength={72} value={form.currentPassword} onChange={(e) => set("currentPassword", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="newPassword" label="New password">
            <PasswordInput id="newPassword" autoComplete="new-password" maxLength={72} value={form.newPassword} onChange={(e) => set("newPassword", e.target.value)} />
          </Field>
          <Field id="confirmPassword" label="New password again">
            <PasswordInput id="confirmPassword" autoComplete="new-password" maxLength={72} value={form.confirmPassword} onChange={(e) => set("confirmPassword", e.target.value)} />
          </Field>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]" aria-label="Password rules">
          {rules.map((r) => (
            <li key={r.label} className={cn("flex items-center gap-1.5", r.ok ? "text-success-text" : "text-muted-foreground")}>
              <Check className={cn("size-3.5", !r.ok && "opacity-30")} aria-hidden="true" />
              {r.label}
              <span className="sr-only">{r.ok ? "(done)" : "(not yet)"}</span>
            </li>
          ))}
        </ul>
        {error && (
          <p className="text-sm text-error-text" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={!ready || saving}>
            {saving ? "Saving…" : "Change password"}
          </Button>
        </div>
      </form>
    </DataCard>
  );
}
