import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Log in · Brandloomia",
  description: "Log in to manage your Brandloomia website, orders and customers.",
};

export default function LoginPage() {
  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to manage your site, orders and customers."
      footer={
        <>
          New to Brandloomia?{" "}
          <Link href="/signup" className="font-medium text-fg underline underline-offset-4">
            Create an account
          </Link>
        </>
      }
    >
      <AuthForm mode="login" />
    </AuthShell>
  );
}
