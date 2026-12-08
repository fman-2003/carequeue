"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthField, EMAIL, FormError, SubmitButton, useAuthPost } from "@/components/auth/parts";

export function LoginForm() {
  const [form, setForm] = useState({ email: "", password: "" });
  const [tried, setTried] = useState(false);
  const { post, error, loading } = useAuthPost("/api/auth/login");
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const errors = {
    email: EMAIL.test(form.email.trim()) ? "" : "Enter your email address.",
    password: form.password ? "" : "Enter your password.",
  };
  const ready = !errors.email && !errors.password;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ready) return void document.getElementById(errors.email ? "email" : "password")?.focus();
    post({ email: form.email.trim(), password: form.password });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <AuthField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        value={form.email}
        onChange={(e) => set("email", e.target.value)}
        error={tried ? errors.email : ""}
      />
      <AuthField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        maxLength={72}
        value={form.password}
        onChange={(e) => set("password", e.target.value)}
        error={tried ? errors.password : ""}
      />
      <p className="-mt-1 text-right">
        <Link href="/forgot-password" className="text-[13.5px] font-medium text-primary underline-offset-4 hover:underline">
          Forgot password?
        </Link>
      </p>
      <FormError message={error} />
      <SubmitButton ready={ready} loading={loading} loadingText="Signing in…">
        Sign in
      </SubmitButton>
    </form>
  );
}
