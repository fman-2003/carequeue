"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CircleCheck, LoaderCircle } from "lucide-react";
import { AuthField, DonePanel, FormError, SubmitButton, useAuthPost } from "@/components/auth/parts";
import { PasswordChecklist, passwordRules } from "@/components/forms/fields";

const LINK_BUTTON =
  "flex h-11 w-full items-center justify-center rounded-xl bg-primary text-[15px] font-medium text-primary-foreground transition-[background-color,transform] duration-200 hover:bg-primary/90 active:scale-[0.98]";
const TEXT_LINK = "font-medium text-primary underline-offset-4 hover:underline";

/**
 * The emailed link looks like /reset-password#token=…. The token is read
 * once, then removed from the address bar and history, so it is not left
 * on screen or in the browser's history.
 */
function readToken() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  if (window.location.hash) history.replaceState(null, "", window.location.pathname);
  return token;
}

export function ResetPasswordForm() {
  // null until the browser has read the link (the server cannot see "#").
  const [token, setToken] = useState<string | null>(null);
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const { post, error, loading } = useAuthPost("/api/auth/reset-password", () => setDone(true));

  // Read once, after the first render. The ref stops a second read in
  // development, where React runs effects twice (the first read already
  // removed the token from the URL).
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only readable in the browser
    setToken(readToken());
  }, []);

  const rules = passwordRules(form.password, form.confirm);
  const errors = {
    password: rules[0].ok && rules[1].ok ? "" : "Use 8 or more characters, with a letter and a number.",
    confirm: !form.confirm ? "Type the password again." : rules[2].ok ? "" : "The two passwords do not match.",
  };
  const ready = !errors.password && !errors.confirm;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ready) return void document.getElementById(errors.password ? "password" : "confirm")?.focus();
    post({ token, password: form.password });
  }

  if (token === null) {
    return <LoaderCircle className="mx-auto size-6 animate-spin text-muted-foreground" aria-label="Loading" />;
  }

  if (!token) {
    return (
      <p className="rounded-2xl border border-border bg-card p-6 text-center text-[14.5px] leading-relaxed text-muted-foreground">
        This page needs the link from your reset email, and this one is incomplete. Open the link from the email again, or{" "}
        <Link href="/forgot-password" className={TEXT_LINK}>
          request a new link
        </Link>
        .
      </p>
    );
  }

  if (done) {
    return (
      <DonePanel icon={CircleCheck} title="Password updated">
        <p>Your new password is set, and every device that was signed in has been signed out.</p>
        <Link href="/login" className={LINK_BUTTON}>
          Sign in
        </Link>
      </DonePanel>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <AuthField
        id="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        maxLength={72}
        value={form.password}
        onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
        error={tried ? errors.password : ""}
      />
      <AuthField
        id="confirm"
        label="New password again"
        type="password"
        autoComplete="new-password"
        maxLength={72}
        value={form.confirm}
        onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
        error={tried ? errors.confirm : ""}
      />
      <PasswordChecklist rules={rules} className="px-1" />
      <FormError message={error} />
      <SubmitButton ready={ready} loading={loading} loadingText="Saving…">
        Save new password
      </SubmitButton>
      <p className="pt-1 text-center text-[13.5px] text-muted-foreground">
        Link expired?{" "}
        <Link href="/forgot-password" className={TEXT_LINK}>
          Request a new one
        </Link>
      </p>
    </form>
  );
}
