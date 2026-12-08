import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Forgot password · CareQueue",
  description: "Get a link to reset your CareQueue password.",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeader title="Forgot your password?" prompt="Remembered it?" linkText="Sign in" href="/login" />
      <ForgotPasswordForm />
    </>
  );
}
