"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import ConfirmModal from "@/components/ConfirmModal";
import { Field } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/hooks/fetcher";
import type { Medication } from "./types";

const EMPTY = { name: "", dosage: "", frequency: "" };
type Saved = { currentMedications: Medication[] };

/**
 * A patient's current medicines, as their doctor edits them in the chart.
 * Each add or remove is saved at once; the server sends back the whole
 * list, so no second request is needed. If the list changed elsewhere
 * (another doctor), `onStale` reloads it.
 */
export function MedicinesEditor({
  patientId,
  medicines,
  onSaved,
  onStale,
}: {
  patientId: string;
  medicines: Medication[];
  onSaved: (list: Medication[]) => void;
  onStale: () => void;
}) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState<Medication | null>(null);
  const base = `/api/ehr/patients/${patientId}/medications`;

  const entry = { name: form.name.trim(), dosage: form.dosage.trim(), frequency: form.frequency.trim() };
  const duplicate = medicines.some((m) => m.name.toLowerCase() === entry.name.toLowerCase());
  const ready = Boolean(entry.name && entry.dosage && entry.frequency) && !duplicate;
  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  async function save(request: Promise<Saved>, done: string, failed: string) {
    setBusy(true);
    try {
      const { currentMedications } = await request;
      onSaved(currentMedications);
      toast.success(done);
      return true;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : failed);
      onStale();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    const saved = await save(
      api<Saved>(base, { method: "POST", body: JSON.stringify(entry) }),
      `${entry.name} added`,
      "Could not add the medicine. Please try again.",
    );
    if (saved) setForm(EMPTY);
  }

  function remove(m: Medication) {
    setToRemove(null);
    void save(api<Saved>(`${base}/${m._id}`, { method: "DELETE" }), `${m.name} removed`, "Could not remove the medicine. Please try again.");
  }

  return (
    <div className="space-y-3">
      {medicines.length === 0 ? (
        <p className="text-muted-foreground">No medicines recorded.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {medicines.map((m) => (
            <li key={m._id} className="flex items-center justify-between gap-2 py-1.5 pr-1.5 pl-3">
              <span className="min-w-0">
                <span className="font-medium">{m.name}</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {m.dosage} · {m.frequency}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" disabled={busy} onClick={() => setToRemove(m)} aria-label={`Remove ${m.name}`}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="grid gap-3 rounded-lg border border-dashed border-border p-3 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:items-end">
        <Field id="med-name" label="Medicine">
          <Input id="med-name" maxLength={200} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Metformin" />
        </Field>
        <Field id="med-dosage" label="Dose">
          <Input id="med-dosage" maxLength={100} value={form.dosage} onChange={(e) => set("dosage", e.target.value)} placeholder="500 mg" />
        </Field>
        <Field id="med-frequency" label="How often">
          <Input id="med-frequency" maxLength={100} value={form.frequency} onChange={(e) => set("frequency", e.target.value)} placeholder="Twice a day" />
        </Field>
        <Button type="submit" variant="outline" disabled={!ready || busy}>
          <Plus /> Add
        </Button>
        {duplicate && <p className="text-[13px] text-warning-text sm:col-span-4">{entry.name} is already on the list.</p>}
      </form>

      {toRemove && (
        <ConfirmModal
          title={`Remove ${toRemove.name}?`}
          message="It comes off the patient's current medicines. Past visit notes keep their prescriptions."
          confirmText="Remove"
          danger
          onConfirm={() => remove(toRemove)}
          onCancel={() => setToRemove(null)}
        />
      )}
    </div>
  );
}
