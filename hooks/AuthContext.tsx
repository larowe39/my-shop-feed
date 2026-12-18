// hooks/AuthContext.tsx
import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { supabase } from "../lib/supabase";
import type { Session, User } from "@supabase/supabase-js";

type AuthContextType = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function getDefaultDisplayName(user: User) {
  const metadata = user.user_metadata ?? {};
  const fromMetadata =
    metadata.full_name ??
    metadata.name ??
    metadata.preferred_username ??
    null;
  if (typeof fromMetadata === "string" && fromMetadata.trim()) {
    return fromMetadata.trim();
  }
  const email = user.email ?? "";
  const localPart = email.split("@")[0]?.trim();
  if (localPart) return localPart;
  return "Seller";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // INITIAL_SESSION runs after the client restores its stored session.
    // Keep state updates in one subscription so startup can't overwrite a
    // newer sign-in or sign-out with an earlier getSession response.
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession ?? null);
      if (event === "INITIAL_SESSION") setLoading(false);
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web") return;

    // Supabase handles browser visibility itself. On native, refresh while
    // foregrounded and stop the refresh timer when the app goes into background.
    const updateRefresh = (state: AppStateStatus | null) => {
      const refresh =
        state === "active" ? supabase.auth.startAutoRefresh() : supabase.auth.stopAutoRefresh();
      refresh.catch(() => console.warn("Could not update native auth refresh."));
    };
    const subscription = AppState.addEventListener("change", updateRefresh);
    updateRefresh(AppState.currentState);
    return () => {
      subscription.remove();
      updateRefresh(null);
    };
  }, []);

  useEffect(() => {
    const user = session?.user;
    if (!user?.id) return;

    const ensureUserProfile = async () => {
      // Ensures a profile ROW exists for display purposes only. Onboarding
      // eligibility (taste_onboarding_version) is NOT set here: it is
      // enrolled durably by the auth.users INSERT trigger in migration
      // 20261002, so a historical account whose profile happens to be
      // missing/delayed/failed is NEVER mistaken for a new account.
      const { error } = await supabase.from("user_profiles").insert({
        user_id: user.id,
        display_name: getDefaultDisplayName(user),
        avatar_url:
          typeof user.user_metadata?.avatar_url === "string"
            ? user.user_metadata.avatar_url
            : null,
        bio: null,
      });

      if (error && error.code !== "23505") {
        console.log("Error ensuring user profile", error);
      }
    };

    ensureUserProfile();
  }, [session?.user]);

  const signInWithEmail = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  };

  const signUpWithEmail = async (email: string, password: string) => {
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
  };

  const signOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  };

  const value = useMemo(() => {
    return {
      session,
      user: session?.user ?? null,
      loading,
      signInWithEmail,
      signUpWithEmail,
      signOut,
    };
  }, [session, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
