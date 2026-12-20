import { useRouter, useSegments } from "expo-router";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ledgerDraft, ledgerSendWithinDeadline, ledgerSectionLabel, ledgerSurface, LEDGER_MAX_LENGTH, type LedgerKind, type LedgerSurface } from "../lib/feedbackLedger";
import { supabase } from "../lib/supabase";
import { useLedgerEntry } from "../hooks/LedgerEntryContext";
import { useAuth } from "../hooks/AuthContext";
import { profileSignInHref, searchSignInHref } from "../lib/authReturn";

const options: readonly { value: LedgerKind; text: string }[] = [
  { value: "blocked", text: "I got stuck" },
  { value: "disliked", text: "I didn’t like something" },
  { value: "suggestion", text: "I have a suggestion" },
];

export default function FeedbackLedger() {
  const { user } = useAuth();
  return <LedgerForm key={user?.id ?? "guest"} viewerId={user?.id ?? null} />;
}

function LedgerForm({ viewerId }: { viewerId: string | null }) {
  const canSubmit = Boolean(viewerId);
  const router = useRouter();
  const segments = useSegments();
  const entry = useLedgerEntry();
  const [origin, setOrigin] = useState<LedgerSurface | null>(null);
  const [kind, setKind] = useState<LedgerKind | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [retryNeeded, setRetryNeeded] = useState(false);
  const [hadUnconfirmedSend, setHadUnconfirmedSend] = useState(false);
  const [reviewDiscard, setReviewDiscard] = useState(false);
  const opener = useRef<React.ComponentRef<typeof Pressable>>(null);
  const openerTarget = useRef<HTMLElement | null>(null);
  const keepEditing = useRef<React.ComponentRef<typeof Pressable>>(null);
  const editor = useRef<React.ComponentRef<typeof TextInput>>(null);
  const returnTarget = useRef<"opener" | "discard" | "editor" | null>(null);
  const lock = useRef(false);
  const live = useRef(false);
  const pendingRequest = useRef<{ id: string; draftKey: string } | null>(null);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web" || !returnTarget.current) return;
    const target = returnTarget.current;
    if (target === "opener" || (target === "discard" && !reviewDiscard) ||
        (target === "editor" && (reviewDiscard || origin === null))) return;
    const frame = requestAnimationFrame(() => {
      returnTarget.current = null;
      if (target === "editor") editor.current?.focus();
      else {
        const current: unknown = keepEditing.current;
        if (current instanceof HTMLElement && current.isConnected) current.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [origin, reviewDiscard]);

  const open = (trigger: unknown) => {
    if (origin !== null || lock.current) return;
    openerTarget.current = Platform.OS === "web" && trigger instanceof HTMLElement ? trigger : null;
    returnTarget.current = null;
    setReviewDiscard(false);
    pendingRequest.current = null;
    setOrigin(ledgerSurface(segments));
    setKind(null);
    setText("");
    setError("");
    setSent(false);
    setRetryNeeded(false);
    setHadUnconfirmedSend(false);
  };
  // The screen shortcut carries only its focus target, not draft data.
  useLayoutEffect(() => entry?.connect(open));
  const restoreOpener = () => {
    if (Platform.OS !== "web" || returnTarget.current !== "opener") return;
    returnTarget.current = null;
    const saved = openerTarget.current;
    openerTarget.current = null;
    requestAnimationFrame(() => {
      if (!live.current) return;
      const target: unknown = saved?.isConnected ? saved : opener.current;
      if (target instanceof HTMLElement && target.getClientRects().length &&
          !target.closest('[aria-hidden="true"], [inert]')) target.focus({ preventScroll: true });
    });
  };
  const finishClose = (restoreFocus = true) => {
    if (lock.current) return;
    returnTarget.current = restoreFocus ? "opener" : null;
    pendingRequest.current = null;
    setReviewDiscard(false);
    setOrigin(null);
    setText("");
    setError("");
    setRetryNeeded(false);
  };
  const resumeEditing = () => {
    returnTarget.current = "editor";
    setReviewDiscard(false);
  };
  const close = () => {
    if (lock.current) return;
    if (reviewDiscard) {
      resumeEditing();
    } else if (canSubmit && !sent && (text.trim() || hadUnconfirmedSend)) {
      returnTarget.current = "discard";
      setReviewDiscard(true);
    } else {
      finishClose();
    }
  };
  const submit = async () => {
    if (lock.current || !origin || sent || !canSubmit || reviewDiscard) return;
    const draft = ledgerDraft(origin, kind, text);
    if ("error" in draft) {
      setError(draft.error ?? "");
      return;
    }
    lock.current = true;
    setSending(true);
    setError("");
    setRetryNeeded(false);
    let attemptedSend = false;
    try {
      const result = await ledgerSendWithinDeadline(async (signal) => {
        const draftKey = JSON.stringify(draft.entry);
        let requestId = pendingRequest.current?.draftKey === draftKey ? pendingRequest.current.id : null;
        if (!requestId) {
          const { data: id, error: idError } = await supabase.rpc("new_ledger_request_id").abortSignal(signal);
          if (signal.aborted || !live.current) return null;
          if (idError || typeof id !== "string") throw new Error("Missing request ID");
          pendingRequest.current = { id, draftKey };
          requestId = id;
        }
        if ((await supabase.auth.getSession()).data.session?.user.id !== viewerId ||
            signal.aborted || !live.current) return null;
        attemptedSend = true;
        return supabase.rpc("accept_ledger_feedback", {
          p_request_id: requestId, p_surface: draft.entry.surface,
          p_kind: draft.entry.kind, p_body: draft.entry.body,
        }).abortSignal(signal);
      });
      if (!live.current || !result) return;
      const { data, error: submitError } = result;
      if (submitError) throw new Error("Unconfirmed feedback");
      if (data !== true) {
        setError("Ledger is busy right now. Try again later. Your text is still here.");
        setRetryNeeded(true);
        return;
      }
      pendingRequest.current = null;
      setSent(true);
      setText("");
    } catch {
      if (live.current) {
        // Editing a local draft cannot retract a write whose receipt was lost.
        if (attemptedSend) setHadUnconfirmedSend(true);
        setError(attemptedSend ? "Couldn’t confirm that your feedback was sent. Your text is still here."
          : "Couldn’t start sending your feedback. Your text is still here.");
        setRetryNeeded(true);
      }
    } finally {
      lock.current = false;
      if (live.current) setSending(false);
    }
  };

  return (
    <SafeAreaView edges={["top"]} style={styles.bar}>
      <Pressable ref={opener} accessibilityRole="button" accessibilityHint="Open a private feedback form" onPress={() => open(opener.current)} style={styles.open}>
        <Text style={styles.openText}>Ledger</Text>
      </Pressable>
      <Modal visible={origin !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={close} onDismiss={restoreOpener}>
        <SafeAreaView style={styles.page} accessibilityViewIsModal>
          <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title}>PENCHANT Ledger</Text>
                <Pressable style={styles.close} onPress={close} accessibilityRole="button" disabled={sending}>
                  <Text style={styles.openText}>Close</Text>
                </Pressable>
              </View>
              {reviewDiscard ? (
                <>
                  <Text accessibilityRole="alert" style={styles.copy}>Discard this feedback draft?</Text>
                  <Text style={styles.copy}>{hadUnconfirmedSend
                    ? "Clearing this draft won’t undo feedback that was already received."
                    : "Closing clears this draft. Keep editing if you want to finish it."}</Text>
                  <Pressable ref={keepEditing} accessibilityRole="button" style={styles.submit} onPress={resumeEditing}>
                    <Text style={styles.submitText}>Keep editing</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.close} onPress={() => finishClose()}>
                    <Text style={styles.openText}>Discard draft</Text>
                  </Pressable>
                </>
              ) : sent ? (
                <Text accessibilityRole="text" accessibilityLiveRegion="polite" style={styles.copy}>Feedback sent privately. Thanks for helping improve PENCHANT.</Text>
              ) : !canSubmit ? (
                <>
                  <Text style={styles.copy}>Ledger is private feedback for the PENCHANT operator. Sign in to tell us what you didn’t like, what blocked you, or what could work better.</Text>
                  <Pressable accessibilityRole="button" style={styles.submit}
                    onPress={() => {
                      // A fixed section only: no search terms, photo IDs, or
                      // draft state are carried across authentication.
                      const href = origin === "search" ? searchSignInHref
                        : origin === "profile" ? profileSignInHref : "/sign-in";
                      finishClose(false);
                      router.push(href);
                    }}>
                    <Text style={styles.submitText}>Sign in to send feedback</Text>
                  </Pressable>
                </>
              ) : (
                <>
                  <Text style={styles.copy}>Tell us what you didn’t like, what stopped you, or what could work better. Only the PENCHANT operator can read your feedback.</Text>
                  {origin && <Text style={styles.sectionContext}>Feedback about: {ledgerSectionLabel(origin)}</Text>}
                  <Text style={styles.copy}>We include the section, not the page address. Don’t include passwords or personal details.</Text>
                  <View style={styles.choices}>
                    {options.map(({ value, text: label }) => (
                      <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: kind === value }}
                        aria-pressed={kind === value} disabled={sending} style={[styles.choice, kind === value && styles.selected]}
                        onPress={() => { setKind(value); setError(""); setRetryNeeded(false); }}>
                        <Text style={styles.openText}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput ref={editor} accessibilityLabel="Your feedback" placeholder="What happened?" multiline value={text}
                    editable={!sending} onChangeText={(value) => { setText(value); setError(""); setRetryNeeded(false); }}
                    onKeyPress={Platform.OS === "web" ? (event) => {
                      if (event.nativeEvent.key !== "Escape") return;
                      event.preventDefault();
                      event.stopPropagation();
                      close();
                    } : undefined}
                    maxLength={LEDGER_MAX_LENGTH} style={styles.input} textAlignVertical="top" />
                  {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
                  <Pressable accessibilityRole="button" accessibilityState={{ disabled: sending, busy: sending }}
                    disabled={sending} onPress={() => void submit()} style={styles.submit}>
                    <Text style={styles.submitText}>{sending ? "Sending…" : retryNeeded ? "Retry sending privately" : "Send privately"}</Text>
                  </Pressable>
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  bar: { alignItems: "flex-end", paddingHorizontal: 16, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#eee" },
  open: { minHeight: 44, minWidth: 58, justifyContent: "center", alignItems: "center" },
  openText: { color: "#193b52", fontWeight: "700", fontSize: 15 },
  page: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 20, gap: 14 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  title: { fontSize: 24, fontWeight: "800", color: "#17242c" },
  close: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  copy: { fontSize: 15, lineHeight: 22, color: "#36424a" },
  sectionContext: { fontSize: 15, fontWeight: "700", color: "#193b52" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 44, padding: 10, borderWidth: 1, borderColor: "#9caeb9", borderRadius: 9, justifyContent: "center" },
  selected: { backgroundColor: "#dbeaf3", borderColor: "#315970" },
  input: { minHeight: 130, borderWidth: 1, borderColor: "#637985", borderRadius: 9, padding: 12, fontSize: 16, color: "#111" },
  error: { color: "#a62222", fontSize: 15 },
  submit: { minHeight: 44, borderRadius: 9, backgroundColor: "#193b52", alignItems: "center", justifyContent: "center" },
  submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
