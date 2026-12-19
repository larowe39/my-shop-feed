import React, { useLayoutEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { trackEvent } from "../lib/analytics";
import { supabase } from "../lib/supabase";

const REASONS = [
  ["nudity", "Nudity or sexual content"],
  ["violence", "Violence or graphic content"],
  ["hate", "Hate or harassment"],
  ["scam", "Scam or misleading listing"],
  ["illegal", "Illegal or prohibited item"],
  ["spam", "Spam"],
  ["other", "Other"],
] as const;

type Props = { visible: boolean; productId: string; onClose: () => void };
type Reason = (typeof REASONS)[number][0];
type ReportButton = React.ComponentRef<typeof Pressable>;
type ReasonKeyEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]>>[0];

export function ReportProductModal({ visible, productId, onClose }: Props) {
  const { user } = useAuth();
  const reporterId = user?.id;
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reasonButtons = useRef<Partial<Record<Reason, ReportButton | null>>>({});
  const doneButton = useRef<ReportButton>(null);
  const submitLock = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ title: string; message: string } | null>(null);

  useLayoutEffect(() => {
    if (Platform.OS === "web" && visible && confirmation) doneButton.current?.focus();
  }, [visible, confirmation]);

  const navigateReason = (event: ReasonKeyEvent, index: number) => {
    if (submitLock.current) return;
    const key = "key" in event ? event.key : event.nativeEvent.key;
    const count = REASONS.length;
    let next: number;
    if (key === "ArrowDown" || key === "ArrowRight") next = (index + 1) % count;
    else if (key === "ArrowUp" || key === "ArrowLeft") next = (index + count - 1) % count;
    else if (key === "Home") next = 0;
    else if (key === "End") next = count - 1;
    else return;
    event.stopPropagation();
    event.preventDefault();
    const [value] = REASONS[next];
    setReason(value);
    reasonButtons.current[value]?.focus();
  };

  const close = () => {
    if (submitLock.current) return;
    setReason(null);
    setDetails("");
    setFailure(null);
    setConfirmation(null);
    onClose();
  };

  const submit = async () => {
    if (!reporterId || !reason || submitLock.current || confirmation) return;
    submitLock.current = true;
    setSubmitting(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("product_reports").insert({
        product_id: productId,
        reporter_id: reporterId,
        reason,
        details: details.trim() || null,
      });
      if (!mounted.current) return;
      if (error?.code === "23505") {
        setConfirmation({ title: "Already reported", message: "You’ve already sent a report with this reason." });
      } else if (error) {
        setFailure("We couldn't submit your report right now. Please try again.");
      } else {
        trackEvent({ eventType: "product_report", productId, metadata: { reason }, expectedViewerId: reporterId });
        setConfirmation({ title: "Report submitted", message: "Thanks for letting us know." });
      }
    } catch {
      if (mounted.current) setFailure("We couldn't submit your report right now. Please try again.");
    } finally {
      submitLock.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  const submitDisabled = !reporterId || !reason || submitting;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.sheet} accessibilityViewIsModal>
          {confirmation ? (
            <>
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
                {confirmation.title}
              </Text>
              <Text>{confirmation.message}</Text>
              <View style={styles.actions}>
                <Pressable ref={doneButton} accessibilityRole="button" onPress={close} style={styles.submit}>
                  <Text style={styles.submitText}>Done</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={styles.title}>Report product</Text>
              <ScrollView style={styles.fields} contentContainerStyle={styles.fieldContent} keyboardShouldPersistTaps="handled">
                <View accessibilityRole="radiogroup" accessibilityLabel="Report reason">
                  {REASONS.map(([value, label], index) => (
                    <Pressable
                      key={value}
                      ref={(node) => { reasonButtons.current[value] = node; }}
                      style={styles.reason}
                      accessibilityRole="radio"
                      aria-checked={reason === value}
                      accessibilityState={{ checked: reason === value, disabled: submitting }}
                      disabled={submitting}
                      onPress={() => setReason(value)}
                      {...(Platform.OS === "web" ? {
                        tabIndex: !submitting && (reason === value || (reason === null && index === 0)) ? 0 : -1,
                        onKeyDown: (event: ReasonKeyEvent) => navigateReason(event, index),
                      } : {})}
                    >
                      <Text style={[styles.reasonText, reason === value && styles.selected]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  accessibilityLabel="Add details (optional)"
                  placeholder="Add details (optional)"
                  editable={!submitting}
                  multiline
                  style={styles.input}
                />
              </ScrollView>
              {failure && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failure}>{failure}</Text>}
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: submitting }}
                  disabled={submitting}
                  onPress={close}
                  style={styles.cancel}
                >
                  <Text>Cancel</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: submitDisabled, busy: submitting }}
                  disabled={submitDisabled}
                  onPress={submit}
                  style={[styles.submit, submitDisabled && styles.disabled]}
                >
                  <Text style={styles.submitText}>{submitting ? "Submitting…" : "Submit"}</Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, gap: 8, maxHeight: "100%" },
  fields: { flexGrow: 0, flexShrink: 1 },
  fieldContent: { paddingBottom: 2 },
  title: { fontSize: 20, fontWeight: "800", marginBottom: 6 },
  reason: { minHeight: 44, justifyContent: "center", paddingVertical: 9 },
  reasonText: { color: "#222", fontSize: 15 },
  selected: { fontWeight: "800", color: "#b00020" },
  failure: { color: "#b00020" },
  input: { minHeight: 64, marginTop: 8, borderWidth: 1, borderColor: "#ddd", borderRadius: 8, padding: 10, textAlignVertical: "top" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 8 },
  cancel: { padding: 12 },
  submit: { backgroundColor: "#111", borderRadius: 8, paddingHorizontal: 18, paddingVertical: 12 },
  disabled: { opacity: 0.4 },
  submitText: { color: "#fff", fontWeight: "700" },
});