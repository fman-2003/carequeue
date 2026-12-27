"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { AuthField, DonePanel, FormError, SubmitButton } from "@/components/auth/parts";
import { BackupCodeList, codeReady, QrBlock, type QrSetup } from "@/components/auth/two-step-parts";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/hooks/fetcher";

/*
 * The second sign-in step for doctors and admins. The first time, they
 * scan a QR code into an authenticator app and get backup codes. After
 * that, they type the 6-digit code the app shows.
 */

type Step = "loading" | "expired" | "setup" | "verify";
const message = (err: unknown) => (err instanceof ApiError ? err.message : "Could not reach CareQueue. Check your connection and try again.");

export function TwoStepForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("loading");
  const [setup, setSetup] = useState<QrSetup | null>(null);
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [done, setDone] = useState<{ codes?: string[]; left?: number } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api<{ step: "setup" | "verify" }>("/api/auth/mfa")
      .then((data) => setStep(data.step))
      .catch((err) => {
        setStep("expired");
        setError(message(err));
      });
  }, []);

  async function run<T>(url: string, body: object, then: (data: T) => void) {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      then(await api<T>(url, { method: "POST", body: JSON.stringify(body) }));
    } catch (err) {
      setError(message(err));
      if (err instanceof ApiError && err.status === 401 && /expired/.test(err.message)) setStep("expired");
    } finally {
      setLoading(false);
    }
  }

  const goOn = () => router.replace("/dashboard");
  const ready = codeReady(code, backup && step === "verify");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return setError(backup ? "Enter a backup code (8 letters and numbers)." : "Enter the 6-digit code from your app.");
    if (step === "setup") return run<{ backupCodes: string[] }>("/api/auth/mfa/setup/confirm", { code }, (d) => setDone({ codes: d.backupCodes }));
    run<{ usedBackup: boolean; backupCodesLeft: number }>("/api/auth/mfa", { code }, (d) => (d.usedBackup ? setDone({ left: d.backupCodesLeft }) : goOn()));
  }

  if (step === "loading") return <Skeleton className="h-48 w-full rounded-2xl" aria-busy="true" aria-label="Loading" />;

  if (step === "expired") {
    return (
      <div className="space-y-4 text-center">
        <FormError message={error} />
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in again
        </Link>
      </div>
    );
  }

  if (done?.codes) {
    return (
      <DonePanel icon={ShieldCheck} title="Two-step sign-in is on">
        <div className="text-left">
          <BackupCodeList codes={done.codes} />
        </div>
        <ContinueButton onClick={goOn}>I saved them, continue</ContinueButton>
      </DonePanel>
    );
  }

  if (done) {
    return (
      <DonePanel icon={KeyRound} title="Signed in with a backup code">
        <p>
          You have {done.left} backup code{done.left === 1 ? "" : "s"} left. You can make new ones in Settings.
        </p>
        <ContinueButton onClick={goOn}>Continue</ContinueButton>
      </DonePanel>
    );
  }

  // First time: show the QR code only when asked, so one secret is made per click.
  if (step === "setup" && !setup) {
    return (
      <div className="space-y-4 text-[14.5px] leading-relaxed text-muted-foreground">
        <p>Doctors and admins sign in with a password and a code from an authenticator app, because they can see patients&apos; records.</p>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Install an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</li>
          <li>Scan the QR code on the next screen.</li>
          <li>Type the 6-digit code the app shows.</li>
        </ol>
        <FormError message={error} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run<QrSetup>("/api/auth/mfa/setup", {}, setSetup);
          }}
        >
          <SubmitButton ready loading={loading} loadingText="Making your QR code…">
            Show my QR code
          </SubmitButton>
        </form>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {setup && <QrBlock {...setup} />}
      <AuthField
        id="code"
        label={backup ? "Backup code" : "6-digit code from your app"}
        autoComplete="one-time-code"
        inputMode={backup ? "text" : "numeric"}
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={backup ? 12 : 7}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoFocus={!setup}
      />
      {step === "verify" && (
        <button
          type="button"
          onClick={() => {
            setBackup((v) => !v);
            setCode("");
            setError("");
          }}
          className="text-[13.5px] font-medium text-primary underline-offset-4 hover:underline"
        >
          {backup ? "Use a code from my app" : "Use a backup code instead"}
        </button>
      )}
      <FormError message={error} />
      <SubmitButton ready={ready} loading={loading} loadingText="Checking…">
        {step === "setup" ? "Turn on and sign in" : "Sign in"}
      </SubmitButton>
    </form>
  );
}

/** A full-width button that moves on to the dashboard. It stays busy while the dashboard loads. */
function ContinueButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        onClick();
      }}
    >
      <SubmitButton ready loading={busy} loadingText="Opening your dashboard…">
        {children}
      </SubmitButton>
    </form>
  );
}
