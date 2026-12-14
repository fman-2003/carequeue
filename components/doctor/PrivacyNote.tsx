import { ShieldAlert } from "lucide-react";

/** What having no preferred doctor means, in one place for every screen that says it. */
export const noDoctorNote = (clinicName?: string | null) =>
  `With no preferred doctor, any doctor at ${clinicName || "your clinic"} can see your health records, and you can book with any of them. You have less control over who sees your records.`;

export function PrivacyNote({ clinicName }: { clinicName?: string | null }) {
  return (
    <p className="flex gap-2 rounded-lg bg-warning-light px-3 py-2.5 text-[13px] text-warning-text">
      <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{noDoctorNote(clinicName)}</span>
    </p>
  );
}
