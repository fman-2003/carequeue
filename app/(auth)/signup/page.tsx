import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = {
  title: "Create an account · CareQueue",
  description: "Create a CareQueue account to book clinic visits ahead, as a patient, a doctor or a clinic owner.",
};

/** `?role=doctor` (from the landing page buttons) picks that role first. The form checks the value. */
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ role?: string | string[] }> }) {
  const { role } = await searchParams;
  return (
    <>
      <AuthHeader title="Create your account" prompt="Already have an account?" linkText="Sign in" href="/login" />
      <SignupForm initialRole={typeof role === "string" ? role : undefined} />
    </>
  );
}
