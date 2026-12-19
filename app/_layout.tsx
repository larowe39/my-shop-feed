// app/_layout.tsx
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Stack, useGlobalSearchParams, useRouter, useSegments } from "expo-router";
import { AuthProvider, useAuth } from "../hooks/AuthContext";
import { ProductsProvider } from "../hooks/ProductsContext";
import { SellerBlocksProvider } from "../hooks/SellerBlocksContext";
import {
  TasteOnboardingProvider,
  useTasteOnboarding,
} from "../hooks/TasteOnboardingContext";
import { resolveOnboardingGate } from "../lib/tasteOnboarding";
import {
  afterAuthReturnHref,
  authOnboardingHref,
  authReturnTargetForRoute,
} from "../lib/authReturn";

// The ONE centralized onboarding/auth routing decision (PR #35). Evaluated
// at the root navigation boundary so individual tabs never duplicate
// onboarding checks. While a redirect is pending — or while auth/onboarding
// state is still loading — an opaque veil covers the navigator so a required
// onboarding user never sees a flash of the normal app.
function OnboardingGate() {
  const { loading: authLoading } = useAuth();
  const { status } = useTasteOnboarding();
  const segments = useSegments();
  const router = useRouter();

  const params = useGlobalSearchParams<{
    id?: string | string[]; userId?: string | string[]; listing?: string | string[]; seller?: string | string[];
  }>();
  const inOnboarding = segments[0] === "onboarding";
  const target = authReturnTargetForRoute(segments, params);
  const kind = target?.kind;
  const id = target?.id;
  const decision = resolveOnboardingGate({ authLoading, status, inOnboarding });

  useEffect(() => {
    const continuation = kind === "upload" ? { kind } : id && kind ? { id, kind } : null;
    if (decision === "to_onboarding") {
      router.replace(authOnboardingHref(continuation));
    } else if (decision === "to_app") {
      // A signed-out or unenrolled session must not inherit a pending return.
      if (status === "completed" && continuation?.kind === "upload") router.dismissTo("/upload");
      else router.replace(status === "completed" ? afterAuthReturnHref(continuation) : "/");
    }
  }, [decision, id, kind, router, status]);

  if (decision === "loading" || decision === "to_onboarding" || decision === "to_app") {
    return (
      <View style={styles.veil} pointerEvents="auto">
        <ActivityIndicator color="#111" />
      </View>
    );
  }
  return null;
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <SellerBlocksProvider>
        <ProductsProvider>
          <TasteOnboardingProvider>
            <Stack screenOptions={{ headerShown: false }} />
            <OnboardingGate />
          </TasteOnboardingProvider>
        </ProductsProvider>
      </SellerBlocksProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  veil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
  },
});
