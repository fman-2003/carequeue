import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { SignupForm } from "@/components/auth/SignupForm";

export const metadata: Metadata = {
  title: "Create an account · CareQueue",
  description: "Create a CareQueue account to book clinic visits ahead, as a patient, a doctor or a clinic owner.",
};

export default function SignupPage() {
  return (
    <>
      <AuthHeader title="Create your account" prompt="Already have an account?" linkText="Sign in" href="/login" />
      <SignupForm />
    </>
  );
}
