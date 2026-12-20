import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { photoCanBeShared, publicPostShareHref, verifyGuestPostShare, type PublicPostShareRow } from "../lib/sharePublicPost";

const publicOrigin = process.env.EXPO_PUBLIC_POST_SHARE_ORIGIN;
const backend = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

type ShareState = "checking" | "ready" | "not_public" | "copied" | "manual";

export function SharePublicPost({ post }: { post: PublicPostShareRow & { title: string } }) {
  const href = publicPostShareHref(publicOrigin, post.id);
  const [state, setState] = useState<ShareState | null>(null);
  const request = useRef<AbortController | null>(null);
  const sharing = useRef(false);
  useEffect(() => () => request.current?.abort(), []);
  if (!href || !photoCanBeShared(post, backend)) return null;

  const check = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState("checking");
    try {
      const verified = await verifyGuestPostShare(backend, publicKey, post.id, fetch, controller.signal);
      if (!controller.signal.aborted) setState(verified ? "ready" : "not_public");
    } finally {
      if (request.current === controller) request.current = null;
    }
  };
  const share = async () => {
    if (sharing.current) return;
    sharing.current = true;
    try {
      if (Platform.OS === "web") {
        // Start from a second explicit gesture, not after the network await,
        // to work with browser clipboard/share gesture requirements.
        if (navigator.share) await navigator.share({ title: post.title, url: href });
        else {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await navigator.clipboard.writeText(href);
          setState("copied");
        }
      } else await Share.share({ title: post.title, message: href });
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setState("manual");
    } finally {
      sharing.current = false;
    }
  };
  const verifiedLink = state === "ready" || state === "copied" || state === "manual";

  return (
    <View style={styles.actions}>
      <Pressable style={styles.button} accessibilityRole="button" onPress={() => void check()}
        disabled={state === "checking"} accessibilityState={{ disabled: state === "checking", busy: state === "checking" }}>
        <Text style={styles.buttonText}>{state === "checking" ? "Checking post…" : "Share post"}</Text>
      </Pressable>
      {state === "not_public" && <Text accessibilityRole="alert" style={styles.copy}>
        We couldn’t confirm that someone without an account can open this post.
      </Text>}
      {verifiedLink && (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.copy}>
            {state === "copied" ? "PENCHANT post link copied." : "This link opens the PENCHANT photo, not the product’s store."}
          </Text>
          <Pressable style={styles.button} accessibilityRole="button" onPress={() => void share()}>
            <Text style={styles.buttonText}>{Platform.OS === "web" ? "Copy or share post link" : "Open share options"}</Text>
          </Pressable>
          {state === "manual" && <TextInput accessibilityLabel="PENCHANT post link to copy" style={styles.input}
            value={href} readOnly selectTextOnFocus autoCorrect={false} autoCapitalize="none" />}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { marginTop: 6, alignItems: "flex-start", gap: 3 },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, justifyContent: "center" },
  buttonText: { color: "#28546b", fontSize: 14, fontWeight: "700" },
  copy: { color: "#414a50", fontSize: 14, lineHeight: 20 },
  input: { minHeight: 44, width: "100%", borderWidth: 1, borderColor: "#777", borderRadius: 8, paddingHorizontal: 10 },
});
