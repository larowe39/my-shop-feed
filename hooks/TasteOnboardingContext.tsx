// hooks/TasteOnboardingContext.tsx
//
// Client state for PENCHANT's Taste Onboarding (PR #35).
//
// Loads the durable eligibility marker (user_profiles.taste_onboarding_version)
// and the authoritative onboarding state row (public.user_taste_onboarding)
// for the signed-in user and exposes the resolved OnboardingStatus consumed
// by the centralized gate in app/_layout.tsx.
//
// Eligibility is DB-AUTHORITATIVE: only the auth.users enrollment trigger
// (migration 20261002) sets the version marker, and only for accounts
// created after activation. A missing profile row therefore NEVER implies
// eligibility — a historical account without a profile resolves to
// "grandfathered", and a fetch that hasn't settled resolves to "loading"
// (fail-safe), so no race can either enroll a historical user or let a
// genuinely eligible new user permanently bypass onboarding.
import { describeSetupRead, isStagingEnvironment } from "../lib/stagingEnvironment";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { supabase } from "../lib/supabase";
import { useAuth } from "./AuthContext";
import {
  ONBOARDING_VERSION,
  resolveOnboardingStatus,
  validateOnboardingCompletion,
} from "../lib/tasteOnboarding";
import type { OnboardingStatus } from "../lib/tasteOnboarding";

export type TasteOnboardingStateRow = {
  user_id: string;
  version: number;
  status: string;
  selected_categories: string[];
  selected_product_ids: string[];
  started_at: string | null;
  completed_at: string | null;
};

type ProgressResult = "saved" | "unavailable" | "cancelled";

type CompleteResult = { ok: true } | { ok: false; error: string };

type TasteOnboardingContextType = {
  status: OnboardingStatus;
  state: TasteOnboardingStateRow | null;
  loadUnavailable: boolean;
  // Re-read profile + onboarding state (e.g. after completion).
  refresh: () => Promise<void>;
  // Persist in-progress selections to the state row (no taste events).
  saveProgress: (categories: string[], productIds: string[]) => Promise<ProgressResult>;
  // Atomically validate + persist completion via the RPC (state + events).
  skipOnboarding: () => Promise<CompleteResult>;
  completeOnboarding: (args: {
    categories: string[];
    productIds: string[];
    availableProductCount: number;
  }) => Promise<CompleteResult>;
};

const TasteOnboardingContext = createContext<TasteOnboardingContextType | undefined>(
  undefined
);

const PROFILE_RETRY_LIMIT = 5;
const PROFILE_RETRY_DELAY_MS = 500;

export function TasteOnboardingProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const viewerId = user?.id;
  const [snapshot, setSnapshot] = useState<{
    viewerId: string;
    profile?: { taste_onboarding_version: number | null } | null;
    state?: TasteOnboardingStateRow | null;
    unavailable?: boolean;
  } | null>(null);
  const loadSeqRef = useRef(0);
  const viewerRef = useRef(viewerId);
  const epochRef = useRef(0);

  useLayoutEffect(() => {
    viewerRef.current = viewerId;
    setSnapshot(null);
    return () => {
      viewerRef.current = undefined;
      epochRef.current += 1;
      loadSeqRef.current += 1;
    };
  }, [viewerId]);

  const load = useCallback(async () => {
    if (!viewerId || viewerRef.current !== viewerId) return;
    const seq = ++loadSeqRef.current;
    const isCurrent = () => viewerRef.current === viewerId && seq === loadSeqRef.current;
    setSnapshot((current) => current?.unavailable ? null : current);

    const fetchOnce = async () => {
      const [profileResult, stateResult] = await Promise.all([
        supabase
          .from("user_profiles")
          .select("taste_onboarding_version")
          .eq("user_id", viewerId)
          .maybeSingle(),
        supabase
          .from("user_taste_onboarding")
          .select(
            "user_id, version, status, selected_categories, selected_product_ids, started_at, completed_at"
          )
          .eq("user_id", viewerId)
          .maybeSingle(),
      ]);
      return { profileResult, stateResult };
    };

    let profileRow: { taste_onboarding_version: number | null } | null = null;
    let stateRow: TasteOnboardingStateRow | null = null;
    try {
      for (let attempt = 0; attempt < PROFILE_RETRY_LIMIT; attempt++) {
        const { profileResult, stateResult } = await fetchOnce();
        if (!isCurrent()) return;
        if (profileResult.error || stateResult.error) {
          if (isStagingEnvironment()) {
            console.info(`[PENCHANT Staging setup] profile: ${describeSetupRead(profileResult.error)}; progress: ${describeSetupRead(stateResult.error)}`);
          }
          throw new Error("Setup state unavailable");
        }

        stateRow = (stateResult.data as TasteOnboardingStateRow | null) ?? null;
        if (profileResult.data) {
          profileRow = profileResult.data as { taste_onboarding_version: number | null };
          break;
        }
        if (attempt + 1 < PROFILE_RETRY_LIMIT) {
          await new Promise((resolve) => setTimeout(resolve, PROFILE_RETRY_DELAY_MS));
          if (!isCurrent()) return;
        }
      }
    } catch {
      if (isCurrent()) setSnapshot({ viewerId, unavailable: true });
      return;
    }

    // A successful read with no profile preserves existing historical-account
    // behavior. An errored read above can never look like a missing marker.
    if (isCurrent()) setSnapshot({ viewerId, profile: profileRow, state: stateRow });
  }, [viewerId]);

  useEffect(() => {
    if (!authLoading) void load();
  }, [authLoading, load]);

  const current = snapshot?.viewerId === viewerId ? snapshot : null;
  const state = current?.state;
  const loadUnavailable = Boolean(current?.unavailable);
  const status = useMemo<OnboardingStatus>(
    () => resolveOnboardingStatus({
      userId: viewerId ?? null,
      profile: current?.profile,
      state,
    }),
    [viewerId, current, state]
  );

  const saveProgress = useCallback(
    async (categories: string[], productIds: string[]): Promise<ProgressResult> => {
      if (!viewerId || viewerRef.current !== viewerId || status !== "required") return "cancelled";
      const epoch = epochRef.current;
      let failed = false;
      try {
        const { error } = await supabase.from("user_taste_onboarding").upsert(
          {
            user_id: viewerId,
            version: ONBOARDING_VERSION,
            status: "in_progress",
            selected_categories: categories,
            selected_product_ids: productIds,
          },
          { onConflict: "user_id" }
        );
        failed = !!error;
      } catch {
        failed = true;
      }
      if (viewerRef.current !== viewerId || epochRef.current !== epoch) return "cancelled";
      return failed ? "unavailable" : "saved";
    },
    [viewerId, status]
  );

  const completeOnboarding = useCallback(
    async (args: {
      categories: string[];
      productIds: string[];
      availableProductCount: number;
    }): Promise<CompleteResult> => {
      if (!viewerId || viewerRef.current !== viewerId) return { ok: false, error: "Not signed in." };
      const epoch = epochRef.current;
      const sameSession = () => viewerRef.current === viewerId && epochRef.current === epoch;

      const validation = validateOnboardingCompletion({
        categoryIds: args.categories,
        productIds: args.productIds,
        availableProductCount: args.availableProductCount,
      });
      if (!validation.ok) return { ok: false, error: validation.error };

      // Atomic server-side completion: validates, persists the state row,
      // and emits/dedupes the explicit onboarding user_events in ONE
      // transaction. Intentional narrow exception to the
      // lib/analytics.ts-only client insert path (see docs/taste-onboarding.md).
      const { error } = await supabase.rpc("complete_taste_onboarding", {
        p_user_id: viewerId,
        p_categories: validation.categories,
        p_product_ids: validation.productIds,
      });
      if (!sameSession()) return { ok: false, error: "Sign-in changed." };
      if (error) {
        return { ok: false, error: error.message ?? "Could not finish onboarding." };
      }

      await load();
      return { ok: true };
    },
    [viewerId, load]
  );

  const skipOnboarding = useCallback(async (): Promise<CompleteResult> => {
    if (!viewerId || viewerRef.current !== viewerId || status !== "required") {
      return { ok: false, error: "Onboarding session changed." };
    }
    const epoch = epochRef.current;
    const sameSession = () => viewerRef.current === viewerId && epochRef.current === epoch;
    const { data, error } = await supabase.rpc("skip_taste_setup");
    if (!sameSession()) return { ok: false, error: "Sign-in changed." };
    if (error || data !== true) return { ok: false, error: "Couldn’t confirm the setup was skipped." };
    await load();
    return sameSession() ? { ok: true } : { ok: false, error: "Sign-in changed." };
  }, [viewerId, status, load]);

  const value = useMemo(
    () => ({
      status,
      state: state ?? null,
      loadUnavailable,
      refresh: load,
      saveProgress,
      skipOnboarding,
      completeOnboarding,
    }),
    [status, state, loadUnavailable, load, saveProgress, skipOnboarding, completeOnboarding]
  );

  return (
    <TasteOnboardingContext.Provider value={value}>
      {children}
    </TasteOnboardingContext.Provider>
  );
}

export function useTasteOnboarding() {
  const ctx = useContext(TasteOnboardingContext);
  if (!ctx) {
    throw new Error("useTasteOnboarding must be used inside TasteOnboardingProvider");
  }
  return ctx;
}
