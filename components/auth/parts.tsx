"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LoaderCircle, type LucideIcon } from "lucide-react";
import { Mark } from "@/components/layout/Mark";
import { api, ApiError } from "@/lib/hooks/fetcher";
import { cn } from "@/lib/utils";

/** Shared pieces of the auth forms (sign in, sign up, forgot and reset password). */

export const EMAIL = /^\S+@\S+\.\S+$/;

/** The logo (a link home), the page title and the line that links to the other form. */
export function AuthHeader({ title, prompt, linkText, href }: { title: string; prompt: string; linkText: string; href: string }) {
  return (
    <div className="mb-7 flex flex-col items-center text-center">
      <Link href="/" aria-label="CareQueue home" className="rounded-xl transition-transform hover:-translate-y-0.5">
        <Mark className="size-11 rounded-xl" />
      </Link>
      <h1 className="mt-5 font-heading text-[28px] leading-tight tracking-[-0.03em]">{title}</h1>
      <p className="mt-1.5 text-[14.5px] text-muted-foreground">
        {prompt}{" "}
        <Link href={href} className="font-medium text-primary underline-offset-4 hover:underline">
          {linkText}
        </Link>
      </p>
    </div>
  );
}

type AuthFieldProps = Omit<React.ComponentProps<"input">, "id"> & {
  id: string;
  label: string;
  hint?: string;
  error?: string;
};

/**
 * A boxed input with its label inside the box, so the label stays visible
 * while typing. A password field gets a show/hide button.
 */
export function AuthField({ id, label, hint, error, type = "text", className, ...input }: AuthFieldProps) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const note = error || hint;

  return (
    <div className={className}>
      <div
        className={cn(
          "relative rounded-xl border bg-card transition-[border-color,box-shadow] focus-within:border-foreground/60 focus-within:ring-3 focus-within:ring-ring/25",
          error ? "border-error-text/60" : "border-input",
        )}
      >
        <label htmlFor={id} className="block px-3.5 pt-2.5 text-[12px] leading-none text-muted-foreground">
          {label}
        </label>
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className={cn("h-9 w-full bg-transparent px-3.5 pb-1 text-[15px] outline-none", isPassword && "pr-12")}
          {...input}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((v) => !v)}
            aria-label={shown ? "Hide password" : "Show password"}
            aria-pressed={shown}
            className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:text-foreground"
          >
            {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={cn("mt-1.5 px-1 text-[12.5px]", error ? "text-error-text" : "text-muted-foreground")}>
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Full-width submit. It looks muted until the form is complete, but stays
 * clickable, so a click shows what is still missing.
 */
export function SubmitButton({ ready, loading, loadingText, children }: { ready: boolean; loading: boolean; loadingText: string; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={loading}
      className={cn(
        "flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-medium transition-[background-color,color,transform] duration-200 active:scale-[0.98] disabled:cursor-wait",
        ready || loading ? "bg-primary text-primary-foreground hover:bg-primary/90" : "bg-foreground/10 text-foreground/60 hover:bg-foreground/15",
      )}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
      {loading ? loadingText : children}
    </button>
  );
}

/** A server or network error above the submit button. */
export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-error-text/20 bg-error-light px-3.5 py-2.5 text-[13.5px] text-error-text">
      {message}
    </p>
  );
}

/**
 * The panel that replaces a form once it has worked. Focus moves to it,
 * so keyboard and screen reader users land on the result.
 */
export function DonePanel({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => panel.current?.focus(), []);
  return (
    <div ref={panel} tabIndex={-1} role="status" className="rounded-2xl border border-border bg-card p-6 text-center outline-none">
      <span className="mx-auto grid size-11 place-items-center rounded-full bg-success-light text-success-text">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-4 font-heading text-xl tracking-[-0.02em]">{title}</h2>
      <div className="mt-2 space-y-4 text-[14.5px] leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

/**
 * Posts the form to an auth route. By default it then moves on to the
 * dashboard (the server set the session cookie); `replace` keeps the form
 * out of the back button. Pass `onDone` to do something else on success.
 */
export function useAuthPost(url: string, onDone?: () => void) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function post(body: object) {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const data = await api<{ mfa?: "setup" | "verify" }>(url, { method: "POST", body: JSON.stringify(body) });
      // Doctors and admins: the password was right, now the code step.
      if (data.mfa) {
        router.replace("/two-step");
        return;
      }
      if (onDone) {
        onDone();
        setLoading(false);
        return;
      }
      router.replace("/dashboard");
      // Loading stays on while the dashboard loads.
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach CareQueue. Check your connection and try again.");
      setLoading(false);
    }
  }

  return { post, error, loading };
}
