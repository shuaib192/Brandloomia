"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import type { MeResponse } from "@brandloomia/shared";
import { apiFetch, errorMessage, isUnauthenticated } from "@/lib/api";
import { BrandMark, Button } from "@/components/ui";
import { toast } from "@/components/toast";

interface AuthContextValue {
  me: MeResponse;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  switchTenant: (tenantId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}

function AuthLoading() {
  return (
    <div className="grid min-h-svh place-items-center bg-bg text-fg">
      <div className="flex flex-col items-center gap-3">
        <BrandMark />
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your workspace…
        </p>
      </div>
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const result = await apiFetch<MeResponse>("/auth/me", { signal: controller.signal });
        if (!active) return;
        setMe(result);
        setFailure(null);
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        if (isUnauthenticated(error)) {
          router.replace("/login");
          return;
        }
        setFailure(errorMessage(error));
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt, router]);

  const refresh = useCallback(async () => {
    const result = await apiFetch<MeResponse>("/auth/me");
    setMe(result);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch<{ message: string }>("/auth/logout", { method: "POST" });
    } catch (error) {
      if (!isUnauthenticated(error)) toast(errorMessage(error), "error");
    }
    setMe(null);
    router.replace("/login");
  }, [router]);

  const switchTenant = useCallback(
    async (tenantId: string) => {
      try {
        const result = await apiFetch<MeResponse>("/auth/active-tenant", {
          method: "POST",
          body: { tenantId },
        });
        setMe(result);
        toast("Workspace switched", "success");
      } catch (error) {
        toast(errorMessage(error), "error");
      }
    },
    [],
  );

  const value = useMemo<AuthContextValue | null>(
    () => (me ? { me, refresh, logout, switchTenant } : null),
    [me, refresh, logout, switchTenant],
  );

  const currentMe = me;
  if (!value || !currentMe) {
    if (failure) {
      return (
        <div className="grid min-h-svh place-items-center bg-bg px-5 text-fg">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-surface/60 p-6 text-center">
            <BrandMark className="mx-auto" />
            <h1 className="mt-4 text-lg font-semibold">We couldn&apos;t load your workspace</h1>
            <p className="mt-1 text-sm text-muted">{failure}</p>
            <Button size="sm" className="mt-5" onClick={() => setAttempt((n) => n + 1)}>
              <RefreshCw className="h-3.5 w-3.5" /> Try again
            </Button>
          </div>
        </div>
      );
    }
    return <AuthLoading />;
  }

  return (
    <AuthContext.Provider value={value}>
      <div key={currentMe.activeTenantId ?? "no-tenant"} className="contents">
        {children}
      </div>
    </AuthContext.Provider>
  );
}
