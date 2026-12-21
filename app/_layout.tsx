import { REQUIRE_APP_ACCOUNT } from "../lib/requireAppAccount";
// app/_layout.tsx
import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, useGlobalSearchParams, useRouter, useSegments } from "expo-router";
import { AuthProvider, useAuth } from "../hooks/AuthContext";
import { useSignOutFeedback } from "../hooks/use-sign-out-feedback";
import { ProductsProvider } from "../hooks/ProductsContext";
import { SellerBlocksProvider } from "../hooks/SellerBlocksContext";
import FeedbackLedger from "../components/FeedbackLedger";
import { LedgerEntryProvider } from "../hooks/LedgerEntryContext";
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
  const { requestSignOut, signingOut, signOutError } = useSignOutFeedback();
  const { status, loadUnavailable, refresh } = useTasteOnboarding();
  const segments = useSegments();
  const router = useRouter();

  const params = useGlobalSearchParams<{
    id?: string | string[]; userId?: string | string[]; listing?: string | string[]; seller?: string | string[];
    upload?: string | string[]; history?: string | string[]; following?: string | string[]; profile?: string | string[]; search?: string | string[];
    returnBrand?: string | string[]; returnCategory?: string | string[]; brand?: string | string[]; category?: string | string[];
    galleryTag?: string | string[]; galleryOrigin?: string | string[]; fromDiscover?: string | string[];
  }>();
  const inOnboarding = segments[0] === "onboarding";
  const target = authReturnTargetForRoute(segments, params);
  const kind = target?.kind;
  const id = target?.id;
  const galleryTag = target?.kind === "listing" ? target.gallery?.tag : undefined;
  const galleryOrigin = target?.kind === "listing" ? target.gallery?.origin : undefined;
  const fromDiscover = target?.kind === "listing" ? target.fromDiscover : undefined;
  const decision = resolveOnboardingGate({ authLoading, status, inOnboarding });

  useEffect(() => {
    const continuation = kind === "upload" || kind === "history" || kind === "following" || kind === "profile" || kind === "search"
      ? { kind } : id && kind === "listing"
        ? { id, kind, ...(galleryTag ? { gallery: { tag: galleryTag, ...(galleryOrigin ? { origin: galleryOrigin } : {}) } } : fromDiscover ? { fromDiscover } : {}) }
        : id && kind ? { id, kind } : null;
    if (decision === "to_onboarding") {
      router.replace(authOnboardingHref(continuation));
    } else if (decision === "to_app") {
      // A signed-out or unenrolled session must not inherit a pending return.
      if (status === "completed" && (continuation?.kind === "upload" || continuation?.kind === "history" || continuation?.kind === "profile" || continuation?.kind === "search" || continuation?.kind === "brand" || continuation?.kind === "category" || (continuation?.kind === "listing" && galleryTag))) {
        router.dismissTo(afterAuthReturnHref(continuation));
      }
      else router.replace(status === "completed" ? afterAuthReturnHref(continuation) : "/");
    }
  }, [decision, id, kind, galleryTag, galleryOrigin, fromDiscover, router, status]);

  if (decision === "loading" && loadUnavailable && !authLoading) {
    return (
      <View style={styles.veil} pointerEvents="auto">
        <View style={styles.recovery}>
          <Text accessibilityRole="alert" style={styles.recoveryTitle}>Couldn’t check your setup status.</Text>
          <Text style={styles.recoveryCopy}>Try again to pick up where you left off.</Text>
          <Pressable accessibilityRole="button" style={styles.recoveryAction} onPress={() => void refresh()}>
            <Text style={styles.actionText}>Retry setup check</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Sign out" disabled={signingOut}
            accessibilityState={{ busy: signingOut, disabled: signingOut }} onPress={() => void requestSignOut()}>
            <Text style={styles.actionText}>{signingOut ? "Signing out…" : "Sign out"}</Text>
          </Pressable>
          {signOutError && <Text accessibilityRole="alert" style={styles.recoveryCopy}>Couldn’t sign out. You’re still signed in. Try again.</Text>}
        </View>
      </View>
    );
  }

  if (decision === "loading" || decision === "to_onboarding" || decision === "to_app") {
    return (
      <View style={styles.veil} pointerEvents="auto">
        <ActivityIndicator color="#111" />
      </View>
    );
  }
  return null;
}

function AppNavigation({ ledgerEnabled }: { ledgerEnabled: boolean }) {
  const { user, loading } = useAuth();
  if (!REQUIRE_APP_ACCOUNT) return <>
    {ledgerEnabled && <FeedbackLedger />}
    <Stack screenOptions={{ headerShown: false }} />
    <OnboardingGate />
  </>;
  if (loading) return <View style={styles.veil} accessibilityLabel="Checking account">
    <ActivityIndicator color="#111" />
  </View>;
  return <>
    {ledgerEnabled && user && <FeedbackLedger />}
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="sign-in" />
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="[id]" />
        <Stack.Screen name="brand/[brand]" />
        <Stack.Screen name="category/[category]" />
        <Stack.Screen name="delete-account" />
        <Stack.Screen name="edit-profile" />
        <Stack.Screen name="edit/[id]" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="recently-viewed" />
        <Stack.Screen name="seller-followers" />
        <Stack.Screen name="seller-following" />
        <Stack.Screen name="seller-follows" />
        <Stack.Screen name="seller/[userId]" />
        <Stack.Screen name="shoe-brands" />
        <Stack.Screen name="shoe-products" />
        <Stack.Screen name="tagged/[tagId]" />
      </Stack.Protected>
    </Stack>
    {user && <OnboardingGate />}
  </>;
}

export default function RootLayout() {
  const ledgerEnabled = process.env.EXPO_PUBLIC_ENABLE_LEDGER === "1";
  return (
    <AuthProvider>
      <SellerBlocksProvider>
        <ProductsProvider>
          <TasteOnboardingProvider>
            <LedgerEntryProvider enabled={ledgerEnabled}>
              <AppNavigation ledgerEnabled={ledgerEnabled} />
            </LedgerEntryProvider>
          </TasteOnboardingProvider>
        </ProductsProvider>
      </SellerBlocksProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  recovery: { alignItems: "center", gap: 14, paddingHorizontal: 24 },
  recoveryTitle: { fontSize: 18, fontWeight: "700", textAlign: "center" },
  recoveryCopy: { color: "#525252", textAlign: "center" },
  recoveryAction: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: "#f3f4f6", borderRadius: 8 },
  actionText: { color: "#125096", fontWeight: "700", paddingVertical: 4 },
  veil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 100,
  },
});
