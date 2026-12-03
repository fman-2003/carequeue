"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { Camera } from "lucide-react";
import { toast } from "sonner";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field } from "@/components/forms/fields";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { AVATAR_MAX_BYTES } from "@/lib/constants";
import { cn } from "@/lib/utils";

/*
 * The signed-in person's own details: photo, name, email and phone.
 * The role is fixed at sign-up. The server checks the photo's real file
 * type, not just its name.
 */

type User = { name: string; email: string; phone?: string; role: string; profilePicture?: string };

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const NG_PHONE = /^(\+234|0)[789][01]\d{8}$/;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

export default function ProfilePage() {
  const { data, error, mutate } = useSWR<{ user: User }>("/api/users/profile", fetcher, { revalidateOnFocus: false });

  if (error && !data)
    return (
      <p className="text-sm text-error-text" role="alert">
        {error.message}
      </p>
    );
  if (!data)
    return (
      <div className="max-w-3xl space-y-4" aria-busy="true" aria-label="Loading profile">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );

  return (
    <div className="max-w-3xl space-y-4">
      <PhotoCard user={data.user} onSaved={(user) => mutate({ user }, { revalidate: false })} />
      <DetailsForm user={data.user} onSaved={(user) => mutate({ user }, { revalidate: false })} />
    </div>
  );
}

function PhotoCard({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return void toast.error("Use a JPG, PNG or WEBP photo.");
    if (file.size > AVATAR_MAX_BYTES) return void toast.error(`The photo must be under ${AVATAR_MAX_BYTES / (1024 * 1024)} MB.`);

    const form = new FormData();
    form.append("profilePicture", file);
    setUploading(true);
    try {
      const { user: saved } = await api<{ user: User }>("/api/users/profile", { method: "PATCH", body: form });
      onSaved(saved);
      toast.success("Photo updated");
      router.refresh(); // the sidebar avatar reads the session
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <DataCard>
      <div className="flex items-center gap-5">
        <div className="relative">
          <Avatar className="size-20">
            {user.profilePicture && <AvatarImage src={user.profilePicture} alt="" className="object-cover" />}
            <AvatarFallback className="bg-accent text-xl text-primary">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={uploading}
            aria-label="Change photo"
            className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full border-2 border-card bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            <Camera className="size-4" />
          </button>
        </div>
        <div className="min-w-0">
          <p className="truncate font-heading text-xl">{user.name}</p>
          <p className="text-sm capitalize text-muted-foreground">{user.role}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {uploading ? "Uploading…" : `JPG, PNG or WEBP, up to ${AVATAR_MAX_BYTES / (1024 * 1024)} MB`}
          </p>
        </div>
        <input ref={input} type="file" accept={PHOTO_TYPES.join(",")} onChange={upload} className="sr-only" tabIndex={-1} aria-hidden="true" />
      </div>
    </DataCard>
  );
}

function DetailsForm({ user, onSaved }: { user: User; onSaved: (u: User) => void }) {
  const router = useRouter();
  const [form, setForm] = useState({ name: user.name, email: user.email, phone: user.phone ?? "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const phone = form.phone.replace(/[\s-]/g, "");
  const changed = form.name.trim() !== user.name || form.email.trim().toLowerCase() !== user.email || phone !== (user.phone ?? "");
  const problem =
    form.name.trim().length < 2
      ? "Your name needs at least 2 letters."
      : !/^\S+@\S+\.\S+$/.test(form.email.trim())
        ? "Enter a valid email address."
        : phone && !NG_PHONE.test(phone)
          ? "Use a Nigerian number, for example 0803 000 0000."
          : "";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (problem || !changed) return;
    setSaving(true);
    setError("");
    try {
      const { user: saved } = await api<{ user: User }>("/api/users/profile", {
        method: "PATCH",
        // The server cannot clear a phone, so an empty one is left out.
        body: JSON.stringify({ name: form.name.trim(), email: form.email.trim(), ...(phone ? { phone } : {}) }),
      });
      onSaved(saved);
      toast.success("Profile saved");
      router.refresh(); // a new email re-issues the session
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DataCard title="Your details" description="Clinics use these to reach you about your visits.">
      <form onSubmit={save} className="space-y-4">
        <Field id="name" label="Full name">
          <Input id="name" autoComplete="name" maxLength={100} value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="email" label="Email">
            <Input id="email" type="email" autoComplete="email" maxLength={254} value={form.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field id="phone" label="Phone">
            <Input id="phone" type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="0803 000 0000" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className={cn("text-[13px]", error || (changed && problem) ? "text-error-text" : "text-muted-foreground")} role={error ? "alert" : undefined}>
            {error || (changed && problem) || "Your role is set at sign-up and cannot be changed."}
          </p>
          <Button type="submit" disabled={saving || !changed || !!problem}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </DataCard>
  );
}
