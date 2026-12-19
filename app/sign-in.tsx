// app/sign-in.tsx
import React, { useState } from "react";
import {
  Alert,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { supabase } from "../lib/supabase";
import { useAuth } from "../hooks/AuthContext";
import { afterAuthReturnHref, authReturnTarget } from "../lib/authReturn";

export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ listing?: string | string[]; seller?: string | string[] }>();
  const target = authReturnTarget(params);
  const { signInWithEmail, signUpWithEmail } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const onSubmit = async () => {
    try {
      setBusy(true);
      setAuthError(null);

      const e = email.trim();
      if (!e || !password) {
        Alert.alert("Missing info", "Enter email + password.");
        return;
      }

      if (mode === "signin") {
        await signInWithEmail(e, password);
        // Onboarding still runs at the root. Returning to the listing never
        // performs the like or save that led here.
        router.replace(afterAuthReturnHref(target));
        return;
      }

      // SIGN UP
      await signUpWithEmail(e, password);

      // If email confirmation is ON, Supabase will often return NO session here.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        Alert.alert(
          "Check your email",
          "Your account was created. Please confirm your email, then return and sign in."
        );
        setMode("signin");
        return;
      }

      router.replace(afterAuthReturnHref(target));
    } catch {
      setAuthError(mode === "signin"
        ? "Couldn’t sign in. Check your email and password, then try again."
        : "Couldn’t create your account. Check your information and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <Text style={styles.title}>
          {mode === "signin" ? "Sign in" : "Create account"}
        </Text>
        {target && <Text style={styles.hint}>
          {target.kind === "listing" ? "After signing in, you’ll return to this listing."
            : "After signing in, you’ll return to this seller."}
        </Text>}
        {authError && <Text accessibilityRole="alert" style={styles.error}>{authError}</Text>}

        <TextInput
          style={styles.input}
          placeholder="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity
          style={styles.button}
          onPress={onSubmit}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
        >
          <Text style={styles.buttonText}>
            {busy ? "..." : mode === "signin" ? "Sign in" : "Sign up"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            setAuthError(null);
            setMode((m) => (m === "signin" ? "signup" : "signin"));
          }}
          style={{ marginTop: 14 }}
        >
          <Text style={styles.link}>
            {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff", justifyContent: "center", padding: 18 },
  card: { borderWidth: 1, borderColor: "#eee", borderRadius: 12, padding: 16 },
  title: { fontSize: 22, fontWeight: "800", marginBottom: 14 },
  hint: { color: "#444", marginBottom: 12 },
  error: { color: "#a61b1b", marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  button: { backgroundColor: "#111", padding: 14, borderRadius: 12, alignItems: "center", marginTop: 4 },
  buttonText: { color: "#fff", fontWeight: "800" },
  link: { color: "#0a66c2", fontWeight: "700", textAlign: "center" },
});
