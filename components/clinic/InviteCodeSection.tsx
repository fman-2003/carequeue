"use client";

import { useState } from "react";
import useSWR from "swr";
import { Check, Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { DataCard } from "@/components/dashboard/DataCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";

/*
 * Doctor invite codes. A code works once and expires after 7 days. An
 * open code is a key to the clinic's patient records, so unused codes
 * can be revoked here. The server caps open codes at 10.
 */

type Code = {
  code: string;
  role: string;
  expiresAt: string | null;
  usedBy: { name: string } | null;
  usedAt: string | null;
  isUsed: boolean;
};

const when = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });

/** Unused and not yet expired. Checked against the clock on each render. */
const isOpen = (c: Code, now = Date.now()) => !c.isUsed && !!c.expiresAt && new Date(c.expiresAt).getTime() > now;

export default function InviteCodesSection() {
  const { data, error, mutate } = useSWR<{ codes: Code[] }>("/api/clinics/invite", fetcher);
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState("");

  const codes = data?.codes ?? [];
  const open = codes.filter((c) => isOpen(c));
  const used = codes.filter((c) => c.isUsed);

  async function generate() {
    setBusy("new");
    try {
      const { code } = await api<{ code: string }>("/api/clinics/invite", {
        method: "POST",
        body: JSON.stringify({ role: "doctor" }),
      });
      toast.success(`New code ${code}`);
      mutate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not make a code. Please try again.");
    } finally {
      setBusy("");
    }
  }

  async function revoke(code: string) {
    setBusy(code);
    try {
      await api(`/api/clinics/invite?code=${encodeURIComponent(code)}`, { method: "DELETE" });
      mutate({ codes: codes.filter((c) => c.code !== code) }, { revalidate: false });
      toast.success(`${code} revoked`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not revoke the code.");
    } finally {
      setBusy("");
    }
  }

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      setTimeout(() => setCopied((c) => (c === code ? "" : c)), 2000);
    } catch {
      toast.error("Could not copy. Select the code and copy it by hand.");
    }
  }

  return (
    <DataCard
      title="Doctor invite codes"
      description="A doctor enters the code when signing up. Each works once and expires after 7 days."
      action={
        <Button onClick={generate} disabled={busy === "new" || !data}>
          <Plus /> {busy === "new" ? "Making…" : "New code"}
        </Button>
      }
    >
      {error && !data ? (
        <p className="text-sm text-error-text">{error.message}</p>
      ) : !data ? (
        <Skeleton className="h-24 w-full" aria-busy="true" aria-label="Loading codes" />
      ) : (
        <div className="space-y-5">
          {open.length === 0 ? (
            <p className="text-sm text-muted-foreground">No open codes. Make one when a doctor is ready to join.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {open.map((c) => (
                <li key={c.code} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block select-all break-all font-mono text-sm font-medium">{c.code}</span>
                    <span className="text-xs text-muted-foreground">Expires {when.format(new Date(c.expiresAt!))}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => copy(c.code)} aria-label={`Copy ${c.code}`}>
                      {copied === c.code ? <Check /> : <Copy />} {copied === c.code ? "Copied" : "Copy"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-error-text"
                      disabled={busy === c.code}
                      onClick={() => revoke(c.code)}
                    >
                      Revoke
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {used.length > 0 && (
            <section>
              <h3 className="mb-2 font-sans text-xs font-medium uppercase tracking-wide text-muted-foreground">Used</h3>
              <ul className="space-y-1 text-sm">
                {used.map((c) => (
                  <li key={c.code} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="break-all font-mono text-muted-foreground line-through">{c.code}</span>{" "}
                      {c.usedBy?.name ?? "A doctor"}
                    </span>
                    {c.usedAt && <span className="text-muted-foreground">{when.format(new Date(c.usedAt))}</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </DataCard>
  );
}
