import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { AuthForm } from "@/components/auth-form";

export const metadata: Metadata = {
  title: "Create your account · Brandloomia",
  description:
    "Start building a beautiful website, shop, bookings and courses for your business — free for 14 days.",
};

export default function SignupPage() {
  return (
    <AuthShell
      title="Start building free"
      subtitle="Create your account and launch a world-class website in minutes."
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-fg underline underline-offset-4">
            Log in
          </Link>
        </>
      }
    >
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
