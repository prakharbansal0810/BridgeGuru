"use client";

// Session/region bootstrap — the React-context equivalent of
// src/frontend/screens/shared/data.js's Bridge.SESSION/REGIONS/ready. Every
// page that needs auth or region state reads it via useSession()/useRegions()
// instead of awaiting a global Bridge.ready promise; the provider does that
// waiting once, at the root layout, via a client component.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, type PublicUser, type Region, type Role } from "./api";

export interface Persona {
  key: Role;
  label: string;
  href: string;
}

interface SessionContextValue {
  user: PublicUser | null;
  loading: boolean;
  isSignedIn: boolean;
  hasRole: (role: Role) => boolean;
  isChild: boolean;
  /**
   * Mirrors the server's assertVerified gate (lib/server/session.ts):
   * true if the account has no email/phone at all (child accounts — nothing
   * to verify), or if at least one channel it does have is verified. Used
   * to show a proactive "verify to unlock this" notice before the user
   * attempts a gated action, rather than only reacting to a 403.
   */
  isVerified: boolean;
  myPersonas: Persona[];
  refresh: () => Promise<PublicUser | null>;
  logout: () => Promise<void>;
}

interface RegionsContextValue {
  regions: Record<string, Region>;
  regionsLoading: boolean;
  /** Provider (instructor/host) annual registration fee, per region code. */
  providerFee: Record<string, number>;
  /** Learner/seeker annual registration fee, per region code. */
  seekerFee: Record<string, number>;
}

const SessionContext = createContext<SessionContextValue | null>(null);
const RegionsContext = createContext<RegionsContextValue | null>(null);

const PERSONA_DEFS: { role: Role; label: string; href: string }[] = [
  { role: "learner", label: "Learner", href: "/learner-dashboard" },
  { role: "instructor", label: "Instructor", href: "/instructor-dashboard" },
  { role: "host", label: "Partner host", href: "/host-dashboard" },
  { role: "seeker", label: "Partner seeker", href: "/seeker-dashboard" },
  { role: "admin", label: "Admin", href: "/admin" },
];

export function BridgeProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [regions, setRegions] = useState<Record<string, Region>>({});
  const [regionsLoading, setRegionsLoading] = useState(true);
  const [providerFee, setProviderFee] = useState<Record<string, number>>({});
  const [seekerFee, setSeekerFee] = useState<Record<string, number>>({});

  const loadSession = useCallback(async () => {
    try {
      const currentUser = await api.me();
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null); // 401 (not signed in) is expected, not an error to surface
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Mount-time data fetch (session + regions) — the standard React
    // pattern for "load once on mount" (react.dev/learn/synchronizing-with-effects#fetching-data),
    // not a render-triggered cascade; there's no external subscription to
    // synchronize against here.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSession();

    api
      .listRegions()
      .then((list) => {
        const byCode: Record<string, Region> = {};
        const pFee: Record<string, number> = {};
        const sFee: Record<string, number> = {};
        for (const r of list) {
          byCode[r.code] = r;
          for (const f of r.fees) {
            if (f.feeType === "provider") pFee[r.code] = f.amount;
            if (f.feeType === "seeker") sFee[r.code] = f.amount;
          }
        }
        setRegions(byCode);
        setProviderFee(pFee);
        setSeekerFee(sFee);
      })
      .finally(() => setRegionsLoading(false));
  }, [loadSession]);

  const hasRole = useCallback((role: Role) => !!user && user.roles.includes(role), [user]);
  const isChild = !!user?.guardian;
  const isVerified = useMemo(() => {
    if (!user) return true; // signed-out — not this hook's concern, don't block on it
    const hasContactChannel = user.email !== null || user.phone !== null;
    const hasVerifiedChannel = user.emailVerified || user.phoneVerified;
    return !hasContactChannel || hasVerifiedChannel;
  }, [user]);

  const myPersonas = useMemo<Persona[]>(() => {
    if (!user) return [];
    return PERSONA_DEFS.filter((p) => user.roles.includes(p.role)).map((p) => ({
      key: p.role,
      label: p.label,
      href: p.href,
    }));
  }, [user]);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, []);

  const sessionValue: SessionContextValue = {
    user,
    loading,
    isSignedIn: !!user,
    hasRole,
    isChild,
    isVerified,
    myPersonas,
    refresh: loadSession,
    logout,
  };

  const regionsValue: RegionsContextValue = { regions, regionsLoading, providerFee, seekerFee };

  return (
    <SessionContext.Provider value={sessionValue}>
      <RegionsContext.Provider value={regionsValue}>{children}</RegionsContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within BridgeProvider");
  return ctx;
}

export function useRegions(): RegionsContextValue {
  const ctx = useContext(RegionsContext);
  if (!ctx) throw new Error("useRegions must be used within BridgeProvider");
  return ctx;
}
