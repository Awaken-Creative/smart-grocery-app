"use client";

import type { Session } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { supabase } from "@/lib/supabase/client";
import type { Household, HouseholdRole, Member, Profile } from "@/lib/types";
import { SetupNotice } from "./setup-notice";
import { Spinner } from "./ui";

interface Membership {
  role: HouseholdRole;
  household: Household;
}

interface AppState {
  session: Session;
  userId: string;
  profile: Profile;
  memberships: Membership[];
  household: Household;
  role: HouseholdRole;
  members: Member[];
  memberName: (userId: string | null | undefined) => string;
  switchHousehold: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

/** Session only, for pages outside the signed-in app (onboarding, invites). */
export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(() => isSupabaseConfigured());
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, loading };
}

/**
 * Loads the signed-in user, their households and the active household, and
 * sends people who are not signed in (or have no household yet) to the right
 * screen.
 */
export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { session, loading: sessionLoading } = useSession();
  const [state, setState] = useState<Omit<AppState, "session" | "switchHousehold" | "refresh" | "memberName"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (s: Session) => {
    const sb = supabase();
    const userId = s.user.id;
    const [{ data: profile, error: pErr }, { data: rows, error: mErr }] = await Promise.all([
      sb.from("profiles").select("*").eq("id", userId).single(),
      sb.from("household_members").select("role, household:households(*)").eq("user_id", userId),
    ]);
    if (pErr || mErr || !profile) {
      setError(pErr?.message ?? mErr?.message ?? "Could not load your profile.");
      return;
    }
    const memberships = ((rows ?? []) as unknown as Membership[]).filter((m) => m.household);
    if (memberships.length === 0) {
      router.replace(`/onboarding${pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : ""}`);
      return;
    }
    const active = memberships.find((m) => m.household.id === profile.active_household_id) ?? memberships[0];
    if (active.household.id !== profile.active_household_id) {
      await sb.from("profiles").update({ active_household_id: active.household.id }).eq("id", userId);
    }
    const { data: memberRows } = await sb
      .from("household_members")
      .select("*, profile:profiles(id, display_name, avatar_url)")
      .eq("household_id", active.household.id);
    setState({
      userId,
      profile: profile as Profile,
      memberships,
      household: active.household,
      role: active.role,
      members: (memberRows ?? []) as Member[],
    });
  }, [router, pathname]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!session) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/home")}`);
      return;
    }
    // Loads data for the signed-in user; state is set after the requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load(session).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, sessionLoading]);

  const value = useMemo<AppState | null>(() => {
    if (!state || !session) return null;
    return {
      ...state,
      session,
      memberName: (id) => {
        if (!id) return "Someone";
        if (id === state.userId) return "You";
        return state.members.find((m) => m.user_id === id)?.profile?.display_name || "A member";
      },
      switchHousehold: async (id: string) => {
        await supabase().from("profiles").update({ active_household_id: id }).eq("id", state.userId);
        await load(session);
      },
      refresh: () => load(session),
    };
  }, [state, session, load]);

  if (!isSupabaseConfigured()) return <SetupNotice />;
  if (error) {
    return (
      <div className="mx-auto max-w-md p-6">
        <p className="rounded-2xl bg-danger-soft p-4 text-danger">Something went wrong loading Cartwise: {error}</p>
      </div>
    );
  }
  if (!value) return <Spinner label="Loading your household" />;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
