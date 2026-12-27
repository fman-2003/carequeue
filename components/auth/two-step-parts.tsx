"use client";

import { useState } from "react";
import Image from "next/image";
import { Check, Copy } from "lucide-react";

/** Pieces shared by the two-step sign-in page and the settings card. */

export type QrSetup = { qr: string; secret: string };

/** The QR code to scan, and the same key as text for typing in by hand. */
export function QrBlock({ qr, secret }: QrSetup) {
  return (
    <div className="space-y-3 text-center">
      <Image src={qr} alt="QR code for your authenticator app" width={220} height={220} unoptimized className="mx-auto rounded-xl border border-border bg-white p-2" />
      <p className="text-[13px] text-muted-foreground">
        Cannot scan it? Choose &quot;enter a setup key&quot; in the app and type:
        <span className="mt-1 block font-mono text-[14px] tracking-wider text-foreground select-all">{secret}</span>
      </p>
    </div>
  );
}

/** Backup codes, shown once, with a copy button. */
export function BackupCodeList({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false); // no clipboard access: the codes are still on screen to write down
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-[13.5px] text-muted-foreground">
        Each code works once, if your phone is not with you. Keep them somewhere safe, like a password manager. They are not shown again.
      </p>
      <ul className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-3 font-mono text-[14px] tracking-wider">
        {codes.map((code) => (
          <li key={code} className="text-center">
            {code}
          </li>
        ))}
      </ul>
      <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-primary underline-offset-4 hover:underline">
        {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        {copied ? "Copied" : "Copy the codes"}
      </button>
    </div>
  );
}

/** Spaces and dashes are allowed while typing; the server ignores them. */
export const codeReady = (code: string, backup: boolean) => {
  const clean = code.replace(/[\s-]/g, "");
  return backup ? /^[A-Za-z0-9]{8}$/.test(clean) : /^\d{6}$/.test(clean);
};
