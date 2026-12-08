import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Choose a new password · CareQueue",
  description: "Set a new password for your CareQueue account.",
  // A page reached only from a private email link has no place in search results.
  robots: { index: false },
};

export default function ResetPasswordPage() {
  return (
    <>
      <AuthHeader title="Choose a new password" prompt="Remembered it?" linkText="Sign in" href="/login" />
      <ResetPasswordForm />
    </>
  );
}
