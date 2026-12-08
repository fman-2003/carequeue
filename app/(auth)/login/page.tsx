import type { Metadata } from "next";
import { AuthHeader } from "@/components/auth/parts";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in · CareQueue",
  description: "Sign in to CareQueue to book and manage your clinic visits.",
};

export default function LoginPage() {
  return (
    <>
      <AuthHeader title="Welcome back" prompt="New to CareQueue?" linkText="Create an account" href="/signup" />
      <LoginForm />
    </>
  );
}
