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
import { PreferredDoctorCard } from "@/components/doctor/PreferredDoctorCard";
import { noDoctorNote } from "@/components/doctor/PrivacyNote";
import { ScheduleCard } from "@/components/doctor/ScheduleCard";
import { TwoStepCard } from "@/components/auth/TwoStepCard";
import { Field, PasswordChecklist, PasswordInput, passwordRules } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { cn } from "@/lib/utils";
import { TRANSFER_RULES, type Language } from "@/lib/constants";

/*
 * Account settings. Patients: their clinic (set once, then changed through
 * the guarded flow), their doctor (a request the doctor answers) and
 * whether Tunji may read their records. Doctors: their clinic, read-only,
 * and their own days and hours. Doctors and admins: two-step sign-in.
 * Everyone: Tunji's language and password.
 */

type Me = {
  clinicId?: string | { _id: string } | null;
  preferredLanguage?: Language;
  aiConsentAt?: string | null;
};
type Clinic = { _id: string; name: string; state?: string };

const idOf = (v: Me["clinicId"]) => (v ? (typeof v === "string" ? v : v._id) : "");
const LANGUAGE_OPTIONS: { value: Language; label: string; note: string }[] = [
  { value: "en", label: "English", note: "Tunji replies in English." },
  { value: "yo", label: "Yorùbá", note: "Tunji yóò dáhùn ní Yorùbá." },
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
            // Keyed by clinic so a clinic change resets the card.
            <PreferredDoctorCard key={clinicId} onChanged={() => me.mutate()} />
          )}
          {role === "doctor" && clinicId && <ScheduleCard />}
          <LanguageCard current={user.preferredLanguage ?? "en"} onSaved={() => me.mutate()} />
          {role === "patient" && <AiConsentCard on={Boolean(user.aiConsentAt)} onSaved={() => me.mutate()} />}
        </>
      )}
      <PasswordCard />
      {(role === "doctor" || role === "admin") && <TwoStepCard />}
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
          message={`Later changes are limited to ${TRANSFER_RULES.maxPerYear} in 12 months. You start with no preferred doctor. ${noDoctorNote(clinics.find((c) => c._id === choice)?.name)}`}
          confirmText="Save clinic"
          onConfirm={setFirstClinic}
          onCancel={() => setConfirming(false)}
        />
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
    <DataCard title="Language" description="For Tunji, the CareQueue assistant. You can also switch inside the chat.">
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

const CONSENT_OPTIONS = [
  { value: false, label: "Off", note: "Tunji cannot read your health records." },
  { value: true, label: "On", note: "Tunji may read your records to answer you, and to help your doctor summarise them." },
];

/**
 * Separate consent for AI use of health records. Off by default; the
 * patient can turn it off again at any time. Booking help works either way.
 */
function AiConsentCard({ on, onSaved }: { on: boolean; onSaved: () => void }) {
  const [saving, setSaving] = useState<boolean | null>(null);

  async function choose(value: boolean) {
    if (value === on) return;
    setSaving(value);
    try {
      await api("/api/users/profile", { method: "PATCH", body: JSON.stringify({ aiConsent: value }) });
      toast.success(value ? "Tunji may now read your records" : "Tunji can no longer read your records");
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <DataCard
      title="Tunji and your health records"
      description="Tunji is an AI assistant. If you turn this on, it may read your health profile, medicines and visit records when you ask, or when your doctor asks it for a summary. Your doctor's private notes are never shown to you. Records are sent to the AI service only to write each answer. You can turn this off at any time; that also clears your chat with Tunji."
    >
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Let Tunji read my health records">
        {CONSENT_OPTIONS.map((o) => {
          const chosen = (saving ?? on) === o.value;
          return (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={chosen}
              disabled={saving !== null}
              onClick={() => choose(o.value)}
              className={cn(
                "flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-left transition-colors",
                chosen ? "border-primary bg-accent" : "border-border hover:bg-muted/50",
              )}
            >
              <span>
                <span className="block font-medium">{o.label}</span>
                <span className="block text-[13px] text-muted-foreground">{o.note}</span>
              </span>
              {chosen && <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />}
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

  const rules = passwordRules(form.newPassword, form.confirmPassword);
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
        <PasswordChecklist rules={rules} />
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
