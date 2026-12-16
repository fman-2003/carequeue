"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { TriangleAlert } from "lucide-react";
import { Field, PasswordInput } from "@/components/forms/fields";
import { PrivacyNote } from "@/components/doctor/PrivacyNote";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { formatDay } from "@/lib/utils/time";
import { cn } from "@/lib/utils";
import { TRANSFER_REASONS, TRANSFER_REASON_LABELS, TRANSFER_RULES, type TransferReason } from "@/lib/constants";

type Clinic = { _id: string; name: string; state?: string };
type TransferStatus = {
  changesLeft: number;
  nextAllowedAt: string | null;
  canTransfer: boolean;
  blockedReason: string | null;
  toCancel: { _id: string; date: string; timeSlot: string; doctorId?: { name: string } | null }[];
};

const STEPS = ["Clinic", "Reason", "Review", "Confirm"] as const;

/**
 * A patient changing clinic, in four steps: pick the clinic, give a
 * reason, review what will change, then consent and re-enter the password.
 * The server checks every rule again; this only explains them up front.
 */
export default function ChangeClinicFlow({
  clinics,
  currentClinicId,
  onDone,
  onCancel,
}: {
  clinics: Clinic[];
  currentClinicId: string;
  onDone: (clinicId: string) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const { data: status, error: loadError } = useSWR<TransferStatus>("/api/users/clinic/transfer", fetcher, { revalidateOnFocus: false });
  const [step, setStep] = useState(0);
  const [toClinicId, setToClinicId] = useState("");
  const [reason, setReason] = useState<TransferReason | "">("");
  const [note, setNote] = useState("");
  const [consent, setConsent] = useState(false);
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  if (loadError) return <p className="text-sm text-error-text">{loadError.message}</p>;
  if (!status) return <Skeleton className="h-32 w-full" />;

  if (!status.canTransfer) {
    return (
      <div className="space-y-3">
        <div className="flex gap-3 rounded-lg bg-warning-light px-4 py-3 text-sm text-warning-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div>
            <p>{status.blockedReason}</p>
            {status.nextAllowedAt && <p className="mt-1">You can change clinic again from {formatDay(status.nextAllowedAt)}.</p>}
          </div>
        </div>
        <Button variant="outline" onClick={onCancel}>
          Close
        </Button>
      </div>
    );
  }

  const target = clinics.find((c) => c._id === toClinicId);
  const noteOk = reason !== "other" || note.trim().length >= 10;
  const canNext = [Boolean(toClinicId), Boolean(reason) && noteOk, true][step] ?? false;

  async function submit() {
    setSaving(true);
    setError("");
    try {
      await api("/api/users/clinic/transfer", {
        method: "POST",
        body: JSON.stringify({ toClinicId, reason, note: note.trim() || undefined, consent, password }),
      });
      setPassword("");
      // The server re-issued the session cookie with the new clinic.
      router.refresh();
      onDone(toClinicId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not change clinic. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 text-sm">
      <ol className="grid grid-cols-4 gap-2" aria-label="Steps">
        {STEPS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined} className="space-y-1.5">
            <span className={cn("block h-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />
            <span className={cn("block text-xs", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>
              {i + 1}. {label}
            </span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <Field id="toClinic" label="New clinic">
          <Select value={toClinicId} onValueChange={setToClinicId}>
            <SelectTrigger id="toClinic" className="w-full">
              <SelectValue placeholder="Choose a clinic" />
            </SelectTrigger>
            <SelectContent>
              {clinics
                .filter((c) => c._id !== currentClinicId)
                .map((c) => (
                  <SelectItem key={c._id} value={c._id}>
                    {c.name}
                    {c.state ? ` · ${c.state}` : ""}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      {step === 1 && (
        <fieldset className="space-y-3">
          <legend className="mb-2 font-medium">Why are you changing clinic?</legend>
          <RadioGroup value={reason} onValueChange={(v) => setReason(v as TransferReason)} className="gap-2">
            {TRANSFER_REASONS.map((value) => (
              <Label key={value} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
                <RadioGroupItem value={value} />
                {TRANSFER_REASON_LABELS[value]}
              </Label>
            ))}
          </RadioGroup>
          {reason === "other" && (
            <Field id="note" label="Tell us more (10 to 300 characters)">
              <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} />
            </Field>
          )}
        </fieldset>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <p>
            You are moving to <strong>{target?.name}</strong>. After this you have{" "}
            <strong>
              {status.changesLeft - 1} of {TRANSFER_RULES.maxPerYear}
            </strong>{" "}
            changes left in the next 12 months, and must wait {TRANSFER_RULES.cooldownDays} days before the next one.
          </p>
          {status.toCancel.length > 0 ? (
            <div className="rounded-lg bg-warning-light px-4 py-3 text-warning-text">
              <p className="font-medium">These upcoming visits will be cancelled:</p>
              <ul className="mt-1 list-disc pl-5">
                {status.toCancel.map((a) => (
                  <li key={a._id}>
                    {formatDay(a.date)} · {a.timeSlot.slice(0, 5)}
                    {a.doctorId?.name ? ` · ${a.doctorId.name}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground">You have no upcoming visits to cancel.</p>
          )}
          <p className="text-muted-foreground">
            Your old clinic will no longer see your records. Your doctor choice ends too, along with any request still
            waiting: you start at the new clinic with no preferred doctor.
          </p>
          <PrivacyNote clinicName={target?.name} />
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <Label className="flex cursor-pointer items-start gap-3 font-normal leading-snug">
            <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
            My medical records will be shared with {target?.name}.
          </Label>
          <Field id="transferPassword" label="Your password">
            <PasswordInput id="transferPassword" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
      )}

      {error && (
        <p className="text-error-text" role="alert">
          {error}
        </p>
      )}

      <div className="flex justify-between gap-3">
        <Button variant="outline" onClick={() => (step === 0 ? onCancel() : setStep((s) => s - 1))} disabled={saving}>
          {step === 0 ? "Cancel" : "Back"}
        </Button>
        {step < 3 ? (
          <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
            Next
          </Button>
        ) : (
          <Button onClick={submit} disabled={!consent || !password || saving}>
            {saving ? "Changing clinic…" : "Change clinic"}
          </Button>
        )}
      </div>
    </div>
  );
}
