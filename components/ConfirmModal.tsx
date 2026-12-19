"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notifyLine, type Audience } from "@/lib/notifications/notice";

/**
 * Asks before a step that is hard to undo. Built on the shadcn Dialog
 * (Radix): focus moves into the dialog and back afterwards, Escape and the
 * backdrop cancel, and screen readers hear the title and message.
 * `notify` adds "The patient will be notified." without naming a channel.
 * Callers render it only while a question is open.
 */
export default function ConfirmModal({
  title,
  message,
  notify,
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  onCancel,
  danger = false,
}: {
  title: string;
  message: string;
  notify?: Audience;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {message}
            {notify && ` ${notifyLine(notify)}`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            {cancelText}
          </Button>
          <Button
            onClick={onConfirm}
            className={danger ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
          >
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
