"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { AuthField, EMAIL, FormError, SubmitButton, useAuthPost } from "@/components/auth/parts";
import { PasswordChecklist, passwordRules } from "@/components/forms/fields";
import { NG_PHONE } from "@/lib/constants";
import { cn } from "@/lib/utils";

/*
 * Email and password only (no Google or SSO). A doctor needs a one-time
 * invite code from their clinic's admin; the server checks it. A clinic
 * owner creates their clinic after signing up.
 */

const ROLES = [
  { value: "patient", label: "Patient", hint: "Book visits ahead and keep one record across clinics." },
  { value: "doctor", label: "Doctor", hint: "Join your clinic with the invite code its admin gave you." },
  { value: "admin", label: "Clinic owner", hint: "You set up your clinic right after signing up." },
] as const;
type Role = (typeof ROLES)[number]["value"];

/** Same pattern as the server (lib/validations/auth.schema.ts). */
const INVITE_CODE = /^[A-Za-z0-9-]+$/;

/** A role from the URL, if it is one of ours. Anything else means patient. */
const toRole = (value?: string): Role => ROLES.find((r) => r.value === value)?.value ?? "patient";

export function SignupForm({ initialRole }: { initialRole?: string }) {
  const [form, setForm] = useState({ role: toRole(initialRole), name: "", email: "", phone: "", inviteCode: "", password: "", confirm: "" });
  const [tried, setTried] = useState(false);
  const { post, error, loading } = useAuthPost("/api/auth/signup");
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const phone = form.phone.replace(/[\s-]/g, "");
  const code = form.inviteCode.trim();
  const rules = passwordRules(form.password, form.confirm);
  const errors = {
    name: form.name.trim().length < 2 ? "Enter your full name." : "",
    email: EMAIL.test(form.email.trim()) ? "" : "Enter a valid email address.",
    phone: phone && !NG_PHONE.test(phone) ? "Use a Nigerian number, for example 0803 000 0000." : "",
    inviteCode: form.role === "doctor" && !INVITE_CODE.test(code) ? "Enter the invite code from your clinic." : "",
    password: rules[0].ok && rules[1].ok ? "" : "Use 8 or more characters, with a letter and a number.",
    confirm: !form.confirm ? "Type the password again." : rules[2].ok ? "" : "The two passwords do not match.",
  };
  const firstError = (Object.keys(errors) as (keyof typeof errors)[]).find((key) => errors[key]);
  const show = (key: keyof typeof errors) => (tried ? errors[key] : "");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (firstError) return void document.getElementById(firstError)?.focus();
    post({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
      role: form.role,
      // Left out when empty: the server rejects a blank phone or code.
      ...(phone ? { phone } : {}),
      ...(form.role === "doctor" ? { inviteCode: code } : {}),
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <fieldset>
        <legend className="mb-2 px-1 text-[13px] text-muted-foreground">I am signing up as</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-input bg-card p-1">
          {ROLES.map((r) => {
            const on = form.role === r.value;
            return (
              <label
                key={r.value}
                className={cn(
                  "relative cursor-pointer rounded-lg px-1 py-2 text-center text-[14px] transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                  on ? "text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input type="radio" name="role" value={r.value} checked={on} onChange={() => set("role", r.value)} className="sr-only" />
                {/* One pill that slides to the chosen role. */}
                {on && <motion.span layoutId="role-pill" aria-hidden="true" className="absolute inset-0 rounded-lg bg-primary" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                <span className="relative">{r.label}</span>
              </label>
            );
          })}
        </div>
        <p className="mt-2 px-1 text-[12.5px] text-muted-foreground">{ROLES.find((r) => r.value === form.role)?.hint}</p>
      </fieldset>

      <AuthField id="name" label="Full name" autoComplete="name" maxLength={100} value={form.name} onChange={(e) => set("name", e.target.value)} error={show("name")} />
      <AuthField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        value={form.email}
        onChange={(e) => set("email", e.target.value)}
        error={show("email")}
      />
      <AuthField
        id="phone"
        label="Phone (optional)"
        type="tel"
        autoComplete="tel"
        maxLength={20}
        placeholder="0803 000 0000"
        value={form.phone}
        onChange={(e) => set("phone", e.target.value)}
        hint="For visit reminders on WhatsApp."
        error={show("phone")}
      />
      {form.role === "doctor" && (
        <AuthField
          id="inviteCode"
          label="Invite code"
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          value={form.inviteCode}
          onChange={(e) => set("inviteCode", e.target.value)}
          hint="A code works once and expires after 7 days."
          error={show("inviteCode")}
        />
      )}
      <AuthField
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        maxLength={72}
        value={form.password}
        onChange={(e) => set("password", e.target.value)}
        error={show("password")}
      />
      <AuthField
        id="confirm"
        label="Password again"
        type="password"
        autoComplete="new-password"
        maxLength={72}
        value={form.confirm}
        onChange={(e) => set("confirm", e.target.value)}
        error={show("confirm")}
      />
      <PasswordChecklist rules={rules} className="px-1" />
      <FormError message={error} />
      <SubmitButton ready={!firstError} loading={loading} loadingText="Creating your account…">
        Create account
      </SubmitButton>
    </form>
  );
}
