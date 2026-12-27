import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { TwoStepForm } from "@/components/auth/TwoStepForm";

export const metadata: Metadata = {
  title: "Two-step sign-in · CareQueue",
  robots: { index: false },
};

export default function TwoStepPage() {
  return (
    <>
      <AuthHeader title="One more step" prompt="Not you?" linkText="Sign in again" href="/login" />
      <TwoStepForm />
    </>
  );
}
