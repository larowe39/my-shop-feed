import { REQUIRE_APP_ACCOUNT } from "../lib/requireAppAccount";
import { StagingEnvironmentNotice } from "../components/StagingEnvironmentNotice";
// app/sign-in.tsx
import { SafeAreaView } from "react-native-safe-area-context";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../lib/supabase";
import { useAuth } from "../hooks/AuthContext";
import { afterAuthReturnHref, authReturnTarget } from "../lib/authReturn";

export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ listing?: string | string[]; seller?: string | string[]; upload?: string | string[]; history?: string | string[]; following?: string | string[]; profile?: string | string[]; search?: string | string[]; returnBrand?: string | string[]; returnCategory?: string | string[]; galleryTag?: string | string[]; galleryOrigin?: string | string[] }>();
  const target = authReturnTarget(params);
  const { signInWithEmail, signUpWithEmail, user } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [slowAuth, setSlowAuth] = useState(false);
  const submitInFlight = useRef(false);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showEmailConfirmation, setShowEmailConfirmation] = useState(false);

  useFocusEffect(useCallback(() => () => setShowPassword(false), []));
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") setShowPassword(false);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlowAuth(true), 6_000);
    return () => clearTimeout(timer);
  }, [busy]);

  const finishSignIn = () => {
    if (target?.kind === "upload" || target?.kind === "history" || target?.kind === "profile" || target?.kind === "search" || target?.kind === "brand" || target?.kind === "category" || (target?.kind === "listing" && target.gallery)) router.dismissTo(afterAuthReturnHref(target));
    else router.replace(afterAuthReturnHref(target));
  };

  const accountDestination = afterAuthReturnHref(target);
  useEffect(() => {
    if (REQUIRE_APP_ACCOUNT && user && !busy) router.replace(accountDestination);
  }, [accountDestination, busy, router, user]);

  const leaveSignIn = () => {
    if (submitInFlight.current) return;
    if (router.canGoBack()) router.back();
    else router.replace(afterAuthReturnHref(target));
  };

  const onSubmit = async () => {
    if (submitInFlight.current) return;
    setShowPassword(false);
    const e = email.trim();
    if (!e || !password) {
      setAuthError(!e && !password ? "Enter your email and password."
        : !e ? "Enter your email." : "Enter your password.");
      return;
    }
    submitInFlight.current = true;
    setSlowAuth(false);
    setBusy(true);
    setAuthError(null);
    try {

      if (mode === "signin") {
        await signInWithEmail(e, password);
        // Onboarding still runs at the root. A return changes the screen
        // only; it never performs the action that led to sign-in.
        finishSignIn();
        return;
      }

      // SIGN UP
      await signUpWithEmail(e, password);

      // If email confirmation is ON, Supabase will often return NO session here.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setPassword("");
        setShowEmailConfirmation(true);
        setMode("signin");
        return;
      }

      finishSignIn();
    } catch {
      setAuthError(mode === "signin"
        ? "Couldn’t sign in. Check your email and password, then try again."
        : "Couldn’t create your account. Check your information and try again.");
    } finally {
      submitInFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            {(!REQUIRE_APP_ACCOUNT || user) ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Back from sign-in"
              accessibilityState={{ disabled: busy }} disabled={busy} onPress={leaveSignIn} style={styles.back}>
              <Text style={styles.link}>Back</Text>
            </Pressable>
            ) : <Text accessibilityRole="header" style={styles.hint}>PENCHANT · Account required</Text>}
            <Text style={styles.title}>
              {mode === "signin" ? "Sign in" : "Create account"}
            </Text>
            <StagingEnvironmentNotice />
            {target && <Text style={styles.hint}>
              {target.kind === "listing" ? "After signing in, you’ll return to this listing."
                : target.kind === "upload" ? "After signing in, you’ll return to Post a Photo."
                : target.kind === "history" ? "After signing in, you’ll return to Recently Viewed."
                : target.kind === "search" ? "After signing in, you’ll return to Search."
                : target.kind === "profile" ? "After signing in, you’ll return to Profile."
                : target.kind === "following" ? "After signing in, you’ll return to Following."
                : target.kind === "brand" ? "After signing in, you’ll return to this brand."
                : target.kind === "category" ? "After signing in, you’ll return to this category."
                : "After signing in, you’ll return to this seller."}
            </Text>}
            {showEmailConfirmation && (
              <View accessibilityLiveRegion="polite" role={Platform.OS === "web" ? "status" : undefined}
                style={styles.confirmation}>
                <Text style={styles.confirmationTitle}>Check your email</Text>
                <Text style={styles.confirmationText}>If a confirmation link arrives, open it before signing in here.</Text>
              </View>
            )}
            {authError && <Text accessibilityRole="alert" style={styles.error}>{authError}</Text>}

            <TextInput
              style={styles.input}
              placeholder="Email"
              accessibilityLabel="Email"
              autoComplete="email"
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
              value={email}
              onChangeText={setEmail}
            />
            <View style={styles.passwordRow}>
              <TextInput
                ref={passwordInput}
                style={styles.passwordInput}
                placeholder="Password"
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                secureTextEntry={!showPassword}
                returnKeyType="go"
                onSubmitEditing={onSubmit}
                value={password}
                onChangeText={setPassword}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                style={styles.passwordToggle}
                onPress={() => setShowPassword((show) => !show)}
              >
                <Text style={styles.passwordToggleText}>{showPassword ? "Hide" : "Show"}</Text>
              </Pressable>
            </View>

            {busy && (
              <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.hint}>
                {mode === "signin"
                  ? slowAuth ? "Still waiting to sign in. No need to submit again." : "Signing in…"
                  : slowAuth ? "Still waiting to create your account. No need to submit again." : "Creating your account…"}
              </Text>
            )}
            <TouchableOpacity
              style={styles.button}
              onPress={onSubmit}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: busy }}
            >
              <Text style={styles.buttonText}>
                {mode === "signin" ? "Sign in" : "Sign up"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => {
                if (submitInFlight.current) return;
                setAuthError(null);
                setShowEmailConfirmation(false);
                setShowPassword(false);
                setPassword("");
                setMode((m) => (m === "signin" ? "signup" : "signin"));
              }}
              style={{ marginTop: 14 }}
            >
              <Text style={styles.link}>
                {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  back: { alignSelf: "flex-start", minHeight: 44, minWidth: 60, justifyContent: "center" },
  safe: { flex: 1, backgroundColor: "#fff" },
  flex: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: 18 },
  card: { borderWidth: 1, borderColor: "#eee", borderRadius: 12, padding: 16 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 14 },
  hint: { color: "#444", marginBottom: 12 },
  error: { color: "#a61b1b", marginBottom: 12 },
  confirmation: { backgroundColor: "#edf5fb", borderRadius: 8, padding: 10, marginBottom: 12 },
  confirmationTitle: { color: "#173e59", fontWeight: "700", marginBottom: 3 },
  confirmationText: { color: "#173e59" },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  passwordRow: {
    flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#ddd",
    borderRadius: 10, marginBottom: 10,
  },
  passwordInput: { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 12, paddingVertical: 10 },
  passwordToggle: { minHeight: 44, minWidth: 56, justifyContent: "center", alignItems: "center", paddingHorizontal: 10 },
  passwordToggleText: { color: "#07599b", fontWeight: "700" },
  button: { backgroundColor: "#111", padding: 14, borderRadius: 12, alignItems: "center", marginTop: 4 },
  buttonText: { color: "#fff", fontWeight: "800" },
  link: { color: "#0a66c2", fontWeight: "700", textAlign: "center" },
});
