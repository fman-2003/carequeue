"use client";

import { useState } from "react";
import { MailCheck } from "lucide-react";
import { AuthField, DonePanel, EMAIL, FormError, SubmitButton, useAuthPost } from "@/components/auth/parts";
import { RESET_LINK_MINUTES } from "@/lib/constants";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [sentTo, setSentTo] = useState("");
  const { post, error, loading } = useAuthPost("/api/auth/forgot-password", () => setSentTo(email.trim()));
  const emailError = EMAIL.test(email.trim()) ? "" : "Enter your email address.";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (emailError) return void document.getElementById("email")?.focus();
    post({ email: email.trim() });
  }

  if (sentTo) {
    // The same message whether or not the account exists, as on the server.
    return (
      <DonePanel icon={MailCheck} title="Check your email">
        <p>
          If an account uses <span className="font-medium break-all text-foreground">{sentTo}</span>, we have sent it a link to reset
          the password. The link works for {RESET_LINK_MINUTES} minutes. Check your spam folder if it does not arrive.
        </p>
        <button type="button" onClick={() => setSentTo("")} className="font-medium text-primary underline-offset-4 hover:underline">
          Use a different email
        </button>
      </DonePanel>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="pb-1 text-center text-[14.5px] text-muted-foreground">Enter the email you signed up with. We will send you a link to choose a new password.</p>
      <AuthField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={tried ? emailError : ""}
      />
      <FormError message={error} />
      <SubmitButton ready={!emailError} loading={loading} loadingText="Sending link…">
        Send reset link
      </SubmitButton>
    </form>
  );
}
