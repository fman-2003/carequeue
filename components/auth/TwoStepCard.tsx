"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { BackupCodeList, codeReady, QrBlock, type QrSetup } from "@/components/auth/two-step-parts";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";

/*
 * Settings, doctors and admins: two-step sign-in. Both actions need a
 * current code first: new backup codes, or moving to a new phone.
 */

type Status = { enabledAt: string | null; backupCodesLeft: number };
type Action = "backup_codes" | "new_app";
const FEW_CODES = 3;

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" });

export function TwoStepCard() {
  const status = useSWR<Status>("/api/users/mfa", fetcher);
  const [code, setCode] = useState("");
  const [newCode, setNewCode] = useState("");
  const [setup, setSetup] = useState<QrSetup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<"" | Action | "confirm">("");
  const [error, setError] = useState("");

  async function send<T>(name: typeof busy, url: string, body: object): Promise<T | null> {
    setBusy(name);
    setError("");
    try {
      return await api<T>(url, { method: "POST", body: JSON.stringify(body) });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach CareQueue. Please try again.");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function act(action: Action) {
    if (!codeReady(code, false) && !codeReady(code, true)) return setError("Enter the 6-digit code from your app, or a backup code.");
    const data = await send<{ backupCodes?: string[] } & Partial<QrSetup>>(action, "/api/users/mfa", { code, action });
    if (!data) return;
    setCode("");
    if (data.backupCodes) {
      setCodes(data.backupCodes);
      status.mutate();
    } else if (data.qr && data.secret) {
      setSetup({ qr: data.qr, secret: data.secret });
    }
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    if (!codeReady(newCode, false)) return setError("Enter the 6-digit code from the new phone.");
    const data = await send<{ backupCodes: string[] }>("confirm", "/api/users/mfa/confirm", { code: newCode });
    if (!data) return;
    setSetup(null);
    setNewCode("");
    setCodes(data.backupCodes);
    status.mutate();
    toast.success("Your new phone is set up. Other devices were signed out.");
  }

  const left = status.data?.backupCodesLeft ?? 0;
  const errorLine = error && (
    <p className="text-sm text-error-text" role="alert">
      {error}
    </p>
  );

  return (
    <DataCard
      title="Two-step sign-in"
      description={status.data?.enabledAt ? `On since ${day(status.data.enabledAt)}. ${left} backup code${left === 1 ? "" : "s"} left.` : "Required for doctors and admins."}
      loading={status.isLoading}
    >
      {codes ? (
        <div className="space-y-4">
          <BackupCodeList codes={codes} />
          <div className="flex justify-end">
            <Button onClick={() => setCodes(null)}>I saved them</Button>
          </div>
        </div>
      ) : setup ? (
        <form onSubmit={confirm} className="space-y-4">
          <p className="text-sm text-muted-foreground">Scan this with the authenticator app on your new phone, then type the code it shows.</p>
          <QrBlock {...setup} />
          <Field id="newCode" label="6-digit code from the new phone">
            <Input id="newCode" autoComplete="one-time-code" inputMode="numeric" maxLength={7} value={newCode} onChange={(e) => setNewCode(e.target.value)} />
          </Field>
          {errorLine}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSetup(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy !== ""}>
              {busy === "confirm" ? "Checking…" : "Use the new phone"}
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
          {left <= FEW_CODES && <p className="text-sm text-warning-text">You are running out of backup codes. Make new ones below.</p>}
          <Field id="mfaCode" label="Code from your app (or a backup code)">
            <Input id="mfaCode" autoComplete="one-time-code" spellCheck={false} maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          {errorLine}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy !== ""} onClick={() => act("new_app")}>
              {busy === "new_app" ? "Checking…" : "Move to a new phone"}
            </Button>
            <Button type="button" disabled={busy !== ""} onClick={() => act("backup_codes")}>
              {busy === "backup_codes" ? "Checking…" : "Make new backup codes"}
            </Button>
          </div>
        </form>
      )}
    </DataCard>
  );
}
