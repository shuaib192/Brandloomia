"use client";

import { useState, useSyncExternalStore } from "react";
import { AuthShell } from "@/components/auth-shell";
import { Button } from "@/components/ui";
import { apiFetch, errorMessage } from "@/lib/api";

/** The `?token=` from an emailed link; null on the server and when it is missing. */
export function useLinkToken(): string | null {
  return useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("token"),
    () => null,
  );
}

interface Props { title: string; subtitle: string; action: string; path: string; done: string; next: string; nextLabel: string }

// A button, not an automatic call: mail scanners open links and would use up the one-time token.
export function TokenAction({ title, subtitle, action, path, done, next, nextLabel }: Props) {
  const token = useLinkToken();
  const [state, setState] = useState<{ busy?: boolean; ok?: boolean; error?: string }>({});

  async function run() {
    setState({ busy: true });
    try {
      await apiFetch(path, { method: "POST", body: { token } });
      setState({ ok: true });
    } catch (error) {
      setState({ error: errorMessage(error) });
    }
  }

  return (
    <AuthShell title={title} subtitle={subtitle} footer={null}>
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm">
        {state.ok ? (
          <>
            <p className="text-fg">{done}</p>
            <Button size="sm" href={next} className="mt-4">{nextLabel}</Button>
          </>
        ) : (
          <>
            {state.error ? <p role="alert" className="mb-4 text-brand">{state.error}</p> : null}
            {!token ? <p className="mb-4 text-muted">Open the full link from your email.</p> : null}
            <Button size="md" onClick={() => void run()} disabled={!token || state.busy}>{state.busy ? "Please wait…" : action}</Button>
          </>
        )}
      </div>
    </AuthShell>
  );
}
