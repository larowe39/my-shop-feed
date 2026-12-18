import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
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

export function ReportProductModal({ visible, productId, onClose }: Props) {
  const { user } = useAuth();
  const reporterId = user?.id;
  const [reason, setReason] = useState<(typeof REASONS)[number][0] | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ title: string; message: string } | null>(null);

  const close = () => {
    if (submitting) return;
    setReason(null);
    setDetails("");
    setFailure(null);
    setConfirmation(null);
    onClose();
  };

  const submit = async () => {
    if (!reporterId || !reason || submitting) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const { error } = await supabase.from("product_reports").insert({
        product_id: productId,
        reporter_id: reporterId,
        reason,
        details: details.trim() || null,
      });
      if (error?.code === "23505") {
        setConfirmation({ title: "Already reported", message: "Thanks. You've already reported this product." });
      } else if (error) {
        setFailure("We couldn't submit your report right now. Please try again.");
      } else {
        trackEvent({ eventType: "product_report", productId, metadata: { reason } });
        setConfirmation({ title: "Report submitted", message: "Thanks for letting us know." });
      }
    } catch {
      setFailure("We couldn't submit your report right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const submitDisabled = !reporterId || !reason || submitting;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          {confirmation ? (
            <>
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
                {confirmation.title}
              </Text>
              <Text>{confirmation.message}</Text>
              <View style={styles.actions}>
                <Pressable accessibilityRole="button" onPress={close} style={styles.submit}>
                  <Text style={styles.submitText}>Done</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text accessibilityRole="header" style={styles.title}>Report product</Text>
              {REASONS.map(([value, label]) => (
                <Pressable
                  key={value}
                  style={styles.reason}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: reason === value, disabled: submitting }}
                  disabled={submitting}
                  onPress={() => setReason(value)}
                >
                  <Text style={[styles.reasonText, reason === value && styles.selected]}>{label}</Text>
                </Pressable>
              ))}
              <TextInput
                value={details}
                onChangeText={setDetails}
                accessibilityLabel="Add details (optional)"
                placeholder="Add details (optional)"
                editable={!submitting}
                multiline
                style={styles.input}
              />
              {failure && <Text accessibilityRole="alert" style={styles.selected}>{failure}</Text>}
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
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 20, gap: 8 },
  title: { fontSize: 20, fontWeight: "800", marginBottom: 6 },
  reason: { paddingVertical: 9 },
  reasonText: { color: "#222", fontSize: 15 },
  selected: { fontWeight: "800", color: "#b00020" },
  input: { minHeight: 64, borderWidth: 1, borderColor: "#ddd", borderRadius: 8, padding: 10, textAlignVertical: "top" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 8 },
  cancel: { padding: 12 },
  submit: { backgroundColor: "#111", borderRadius: 8, paddingHorizontal: 18, paddingVertical: 12 },
  disabled: { opacity: 0.4 },
  submitText: { color: "#fff", fontWeight: "700" },
});