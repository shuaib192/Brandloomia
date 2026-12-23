"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { InvitationPreviewResponse } from "@brandloomia/shared";
import { AuthShell } from "@/components/auth-shell";
import { useLinkToken } from "@/components/token-action";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";

type Preview = (typeof InvitationPreviewResponse)["_output"];
const field = "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-sm text-fg";

export default function Page() {
  const router = useRouter();
  const token = useLinkToken();
  const [invite, setInvite] = useState<Preview | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiFetch<Preview>(`/staff-invitations/preview?token=${encodeURIComponent(token)}`)
      .then(setInvite)
      .catch((err: unknown) => setError(errorMessage(err)));
  }, [token]);

  async function accept(event: FormEvent) {
    event.preventDefault();
    if (!invite) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/staff-invitations/accept", { method: "POST", body: invite.accountExists ? { token } : { token, name, password } });
      router.push("/dashboard");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Join the team" subtitle={invite ? `You've been invited to ${invite.tenantName} as ${invite.email}.` : "Checking your invitation…"} footer={null}>
      {error ? <p role="alert" className="mb-4 rounded-xl border border-brand/30 bg-brand/10 px-3.5 py-2.5 text-sm">{error}</p> : null}
      {invite ? (
        <form onSubmit={(event) => void accept(event)} className="space-y-4">
          {invite.accountExists ? (
            <p className="text-sm text-muted">You already have an account. <a href="/login" className="underline">Log in</a> with that email first, then open this link again.</p>
          ) : (
            <>
              <input className={field} required placeholder="Your name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
              <input className={field} required type="password" placeholder="Choose a password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </>
          )}
          <Button size="md" disabled={busy} type="submit">{busy ? "Joining…" : "Accept invitation"}</Button>
        </form>
      ) : !token ? (
        <p className="text-sm text-muted">Open the full link from your invitation email.</p>
      ) : null}
    </AuthShell>
  );
}
