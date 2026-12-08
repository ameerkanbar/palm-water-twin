"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export type TeamRole = "super_admin" | "admin" | "job";

type AuthState = {
  /** False until the saved session has been read. */
  ready: boolean;
  user: User | null;
  teamRole: TeamRole | null;
  /** Can review plot requests: admins and super admins. */
  canReview: boolean;
  /** Can do everything in the control panel. */
  isSuperAdmin: boolean;
  /** Resolves once the account and its team role are loaded, so the next page knows who signed in. */
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves once the account is cleared. */
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState>({
  ready: false,
  user: null,
  teamRole: null,
  canReview: false,
  isSuperAdmin: false,
  signIn: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase);
  const [user, setUser] = useState<User | null>(null);
  const [teamRole, setTeamRole] = useState<TeamRole | null>(null);

  // Sets the account and its team role together, so a page never sees one without the other.
  const load = useCallback(async (session: Session | null) => {
    const next = session?.user ?? null;
    let role: TeamRole | null = null;
    if (next && supabase) {
      const { data } = await supabase.from("team_members").select("role").eq("user_id", next.id).maybeSingle();
      role = (data?.role as TeamRole | undefined) ?? null;
    }
    setUser(next);
    setTeamRole(role);
    setReady(true);
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    client.auth.getSession().then(({ data }) => load(data.session));
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      // Supabase asks not to await other calls inside this callback.
      setTimeout(() => load(session), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) return;
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await load(data.session);
    },
    [load],
  );

  const signOut = useCallback(async () => {
    await supabase?.auth.signOut();
    await load(null);
  }, [load]);

  const value = useMemo(
    () => ({
      ready,
      user,
      teamRole,
      canReview: teamRole === "super_admin" || teamRole === "admin",
      isSuperAdmin: teamRole === "super_admin",
      signIn,
      signOut,
    }),
    [ready, user, teamRole, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
