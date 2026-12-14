"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { DECLINE_REASON_KEYS, DOCTOR_DECLINE_REASONS, type DoctorDeclineReason } from "@/lib/constants";

/** A doctor declining a patient picks one reason. The patient sees its text. */
export function DeclineReasonDialog({
  patientText,
  busy,
  onConfirm,
  onCancel,
}: {
  patientText: string;
  busy: boolean;
  onConfirm: (reason: DoctorDeclineReason) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState<DoctorDeclineReason | "">("");

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Why are you declining?</DialogTitle>
          <DialogDescription>{patientText}</DialogDescription>
        </DialogHeader>

        <RadioGroup
          value={reason}
          onValueChange={(value) => setReason(value as DoctorDeclineReason)}
          className="max-h-80 gap-2 overflow-y-auto"
          aria-label="Reason"
        >
          {DECLINE_REASON_KEYS.map((key) => (
            <Label
              key={key}
              htmlFor={`reason-${key}`}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
            >
              <RadioGroupItem id={`reason-${key}`} value={key} className="mt-0.5" />
              <span>
                <span className="block font-medium">{DOCTOR_DECLINE_REASONS[key].short}</span>
                <span className="text-[13px] text-muted-foreground">{DOCTOR_DECLINE_REASONS[key].text}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>

        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Back
          </Button>
          <Button onClick={() => reason && onConfirm(reason)} disabled={!reason || busy}>
            {busy ? "Declining…" : "Decline"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
