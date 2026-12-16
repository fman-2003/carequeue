"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import ConfirmModal from "@/components/ConfirmModal";
import { DataCard } from "@/components/dashboard/DataCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { doctorTitle } from "@/lib/utils/text";
import { formatMoment } from "@/lib/utils/time";
import { DOCTOR_REQUEST_DAYS } from "@/lib/constants";
import { PrivacyNote, noDoctorNote } from "./PrivacyNote";
import { DOCTOR_STATUS_URL, type DoctorOption, type DoctorStatus } from "./types";

/*
 * The patient's doctor, in Settings. Choosing a doctor sends a request:
 * the doctor accepts, or declines with a reason, within a few days. Until
 * then booking is paused, and the request can be withdrawn. "No preferred
 * doctor" lets the patient book with anyone, and lets every doctor at the
 * clinic see their records (the note says so before it is chosen).
 */
export function PreferredDoctorCard({ onChanged }: { onChanged: () => void }) {
  const status = useSWR<DoctorStatus>(DOCTOR_STATUS_URL, fetcher);
  const [choosing, setChoosing] = useState(false);
  const [confirmNone, setConfirmNone] = useState(false);
  const [busy, setBusy] = useState(false);
  const data = status.data;

  async function act(request: () => Promise<{ message: string }>) {
    setBusy(true);
    try {
      const { message } = await request();
      toast.success(message);
      setChoosing(false);
      await status.mutate();
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const sendRequest = (doctorId: string) =>
    act(() => api(DOCTOR_STATUS_URL, { method: "POST", body: JSON.stringify({ doctorId }) }));
  const withdraw = () => act(() => api(`${DOCTOR_STATUS_URL}/request`, { method: "DELETE" }));
  const chooseNone = () => {
    setConfirmNone(false);
    void act(() => api(DOCTOR_STATUS_URL, { method: "DELETE" }));
  };

  return (
    <DataCard title="Your doctor" description="A doctor you choose must accept you. Then only your doctor can see your full health record.">
      {status.error && !data ? (
        <p className="text-sm text-error-text" role="alert">
          {status.error.message}
        </p>
      ) : !data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="space-y-4">
          {data.doctor ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-medium">{doctorTitle(data.doctor.name)}</p>
                {data.doctor.hours && <p className="text-[13px] text-muted-foreground">Works {data.doctor.hours}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!choosing && !data.pending && (
                  <Button variant="outline" size="sm" onClick={() => setChoosing(true)}>
                    Change doctor
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => setConfirmNone(true)} disabled={busy}>
                  No preferred doctor
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <PrivacyNote clinicName={data.clinicName} />
              {!choosing && !data.pending && (
                <Button size="sm" onClick={() => setChoosing(true)}>
                  Choose a doctor
                </Button>
              )}
            </div>
          )}

          {data.pending && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
              <div>
                <p className="font-medium">Waiting for {doctorTitle(data.pending.doctorName)} to answer</p>
                <p className="text-[13px] text-muted-foreground">
                  Sent {formatMoment(data.pending.createdAt)}. Answer due by {formatMoment(data.pending.expiresAt)}. Booking is
                  paused until then.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={withdraw} disabled={busy}>
                Withdraw request
              </Button>
            </div>
          )}

          {data.lastAnswer && !data.pending && (
            <p className="text-[13px] text-muted-foreground" role="status">
              {data.lastAnswer.status === "declined"
                ? `${doctorTitle(data.lastAnswer.doctorName)} could not accept you.${data.lastAnswer.reason ? ` They said: "${data.lastAnswer.reason}"` : ""}`
                : `${doctorTitle(data.lastAnswer.doctorName)} did not answer your request in time.`}
            </p>
          )}

          {choosing && (
            <DoctorPicker current={data.doctor?._id} busy={busy} onPick={sendRequest} onCancel={() => setChoosing(false)} />
          )}
        </div>
      )}

      {confirmNone && (
        <ConfirmModal
          title="Have no preferred doctor?"
          message={noDoctorNote(data?.clinicName)}
          confirmText="No preferred doctor"
          onConfirm={chooseNone}
          onCancel={() => setConfirmNone(false)}
        />
      )}
    </DataCard>
  );
}

/** The clinic's other doctors, each with their days and hours. */
function DoctorPicker({
  current,
  busy,
  onPick,
  onCancel,
}: {
  current?: string;
  busy: boolean;
  onPick: (doctorId: string) => void;
  onCancel: () => void;
}) {
  const { data, error } = useSWR<{ doctors: DoctorOption[] }>("/api/users", fetcher);
  const [choice, setChoice] = useState("");
  const doctors = (data?.doctors ?? []).filter((d) => d._id !== current);

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="text-sm font-medium">Choose a doctor</p>
      {error ? (
        <p className="text-sm text-error-text">{error.message}</p>
      ) : !data ? (
        <Skeleton className="h-20 w-full" />
      ) : doctors.length === 0 ? (
        <p className="text-sm text-muted-foreground">There are no other doctors at your clinic yet.</p>
      ) : (
        <RadioGroup value={choice} onValueChange={setChoice} className="grid gap-2 sm:grid-cols-2" aria-label="Doctor">
          {doctors.map((d) => (
            <Label
              key={d._id}
              htmlFor={`doctor-${d._id}`}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border px-3 py-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
            >
              <RadioGroupItem id={`doctor-${d._id}`} value={d._id} className="mt-0.5" />
              <span>
                <span className="block font-medium">{doctorTitle(d.name)}</span>
                {d.hours && <span className="block text-[13px] text-muted-foreground">{d.hours}</span>}
              </span>
            </Label>
          ))}
        </RadioGroup>
      )}
      <p className="text-[13px] text-muted-foreground">
        The doctor has {DOCTOR_REQUEST_DAYS} days to accept. Booking is paused until they answer.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" onClick={() => onPick(choice)} disabled={!choice || busy}>
          {busy ? "Sending…" : "Send request"}
        </Button>
      </div>
    </div>
  );
}
