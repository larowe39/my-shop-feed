import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { accountDeletionEnabled, isAccountDeletionConfirmed, isAccountDeletionSuccess } from "../lib/accountDeletion";
import { recentlyViewed } from "../lib/recentlyViewed";
import { recentSearchesStore } from "../lib/recentSearches";
import { savedPhotoLists } from "../lib/savedPhotoLists";
import { supabase } from "../lib/supabase";

type Phase = "confirm" | "unconfirmed" | "deleted" | "cleanup_failed";

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const inFlight = useRef(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("confirm");

  const returnToProfile = () => router.replace("/profile");

  const clearLocalSession = async () => {
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      setPhase(signOutError ? "cleanup_failed" : "deleted");
    } catch {
      setPhase("cleanup_failed");
    }
  };

  const submit = async () => {
    if (!accountDeletionEnabled || phase !== "confirm" || !user?.email || !password ||
        !isAccountDeletionConfirmed(confirmation) || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);

    try {
      let freshToken: string;
      try {
        const { data, error: reauthError } = await supabase.auth.signInWithPassword({
          email: user.email,
          password,
        });
        if (reauthError || !data.session || data.user?.id !== user.id) {
          setError("Couldn’t verify your password. Check it and try again.");
          return;
        }
        freshToken = data.session.access_token;
      } catch {
        setError("Couldn’t verify your password right now. Try again later.");
        return;
      } finally {
        setPassword("");
      }

      // No automatic retry after the deletion request: a missing reply does
      // not prove that the server made no changes.
      try {
        const { data, error: deletionError, response } = await supabase.functions.invoke("delete-account", {
          body: { confirmation },
          headers: { Authorization: `Bearer ${freshToken}` },
        });
        if (deletionError || !isAccountDeletionSuccess(response?.status, data)) {
          setPhase("unconfirmed");
          return;
        }
      } catch {
        setPhase("unconfirmed");
        return;
      }

      // Only after a confirmed server deletion. A local storage error must
      // not prevent the existing session cleanup from running.
      await Promise.allSettled([
        recentlyViewed.removeForDeletedAccount(user.id),
        recentSearchesStore.clear(user.id),
        savedPhotoLists.clear(user.id),
      ]);
      await clearLocalSession();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const retryLocalSignOut = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      await clearLocalSession();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const backButton = (label: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={returnToProfile}
      style={styles.secondary}
    >
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );

  const enabled = accountDeletionEnabled && !loading && Boolean(user?.email);
  const canSubmit = enabled && !busy && !!password && isAccountDeletionConfirmed(confirmation);

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {phase === "deleted" || phase === "cleanup_failed" ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>Account deleted</Text>
            <Text>Your PENCHANT account was permanently deleted.</Text>
            {phase === "cleanup_failed" ? (
              <>
                <Text accessibilityRole="alert">This device couldn’t finish signing out. Try signing out again.</Text>
                <Pressable accessibilityRole="button" disabled={busy} onPress={retryLocalSignOut} style={styles.secondary}>
                  <Text style={styles.secondaryText}>{busy ? "Signing out…" : "Retry sign out"}</Text>
                </Pressable>
              </>
            ) : backButton("Done")}
          </>
        ) : phase === "unconfirmed" ? (
          <>
            <Text accessibilityRole="header" style={styles.title}>Deletion not confirmed</Text>
            <Text accessibilityRole="alert">We couldn’t confirm your account was deleted. The app won’t retry automatically.</Text>
            {backButton("Back to profile")}
          </>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.title}>Delete account</Text>
            {!accountDeletionEnabled ? (
              <>
                <Text>Account deletion isn’t available in this build.</Text>
                {backButton("Back to profile")}
              </>
            ) : !enabled ? (
              <>
                <Text>{loading ? "Checking your session…" : "Sign in with your email and password to delete your account."}</Text>
                {backButton("Back to profile")}
              </>
            ) : (
              <>
                <Text>This permanently deletes your PENCHANT account. You can’t undo it.</Text>
                <Text style={styles.account}>{user?.email}</Text>
                <Text>Type DELETE and enter your account password to confirm.</Text>
                <TextInput
                  accessibilityLabel="Type DELETE"
                  placeholder="DELETE"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!busy}
                  value={confirmation}
                  onChangeText={setConfirmation}
                  style={styles.input}
                />
                <TextInput
                  accessibilityLabel="Account password"
                  placeholder="Account password"
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  editable={!busy}
                  value={password}
                  onChangeText={setPassword}
                  style={styles.input}
                />
                {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !canSubmit, busy }}
                  disabled={!canSubmit}
                  onPress={submit}
                  style={[styles.danger, !canSubmit && styles.disabled]}
                >
                  <Text style={styles.dangerText}>{busy ? "Deleting account…" : "Permanently delete my account"}</Text>
                </Pressable>
                {backButton("Cancel")}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: "800", color: "#111" },
  account: { fontWeight: "700" },
  input: { borderWidth: 1, borderColor: "#999", padding: 12, borderRadius: 8 },
  danger: { padding: 14, backgroundColor: "#990f24", borderRadius: 8, alignItems: "center" },
  dangerText: { color: "#fff", fontWeight: "700" },
  disabled: { opacity: 0.45 },
  secondary: { padding: 12, alignItems: "center" },
  secondaryText: { color: "#111", fontWeight: "700" },
  error: { color: "#990f24", fontWeight: "600" },
});
