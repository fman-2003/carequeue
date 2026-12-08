"use client";

import { useState } from "react";
import { Check, Eye, EyeOff, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Shared form pieces for the health profile and visit pages. */

/** A label (with an optional "required" star) over one control. */
export function Field({ id, label, required, children }: { id: string; label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-error-text"> *</span>}
      </Label>
      {children}
    </div>
  );
}

/** A list of short items: type, press Enter (or Add), remove with the x. */
export function ListField({
  id,
  label,
  placeholder,
  tone,
  items,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  tone: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const value = draft.trim().slice(0, 200);
    if (value && !items.some((i) => i.toLowerCase() === value.toLowerCase())) onChange([...items, value]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          maxLength={200}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
        />
        <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()}>
          <Plus /> Add
        </Button>
      </div>
      {items.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={label}>
          {items.map((item) => (
            <li key={item} className={cn("flex items-center gap-1 rounded-full py-1 pl-2.5 pr-1 text-xs", tone)}>
              {item}
              <button
                type="button"
                onClick={() => onChange(items.filter((i) => i !== item))}
                className="grid size-5 place-items-center rounded-full hover:bg-black/10"
                aria-label={`Remove ${item}`}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The server's password rules (lib/validations/auth.schema.ts), checked as the user types. */
export function passwordRules(password: string, confirm: string) {
  return [
    { ok: password.length >= 8, label: "8 or more characters" },
    { ok: /[a-zA-Z]/.test(password) && /[0-9]/.test(password), label: "A letter and a number" },
    { ok: !!confirm && password === confirm, label: "Both passwords match" },
  ];
}

/** The rules above as a live checklist under a new-password field. */
export function PasswordChecklist({ rules, className }: { rules: ReturnType<typeof passwordRules>; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-x-4 gap-y-1 text-[13px]", className)} aria-label="Password rules">
      {rules.map((r) => (
        <li key={r.label} className={cn("flex items-center gap-1.5", r.ok ? "text-success-text" : "text-muted-foreground")}>
          <Check className={cn("size-3.5", !r.ok && "opacity-30")} aria-hidden="true" />
          {r.label}
          <span className="sr-only">{r.ok ? "(done)" : "(not yet)"}</span>
        </li>
      ))}
    </ul>
  );
}

/** A password input with a show/hide button. Takes the usual input props. */
export function PasswordInput(props: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className={cn("pr-10", props.className)} />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-md text-muted-foreground hover:text-foreground"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}
