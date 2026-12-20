import { useLayoutEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PhotoSuggestion, ReviewField, ReviewScope } from "../lib/photoSuggestionReview";

type Review = { suggestion: PhotoSuggestion; scope: ReviewScope };

export function PhotoSuggestionCard({
  photo, disabled, scan, apply,
}: {
  photo: object;
  disabled: boolean;
  scan: (signal: AbortSignal) => Promise<Review>;
  apply: (review: Review, fields: readonly ReviewField[]) => void;
}) {
  const active = useRef<AbortController | null>(null);
  const [state, setState] = useState<
    { photo: object; kind: "busy" | "error" } |
    { photo: object; kind: "ready"; review: Review } | null
  >(null);
  const [checked, setChecked] = useState<ReviewField[]>([]);
  const current = state?.photo === photo ? state : null;
  useLayoutEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, [photo]);

  const run = async () => {
    if (disabled || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setState({ photo, kind: "busy" });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const review = await Promise.race([
        scan(controller.signal),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("Scan deadline")), 7_000);
        }),
      ]);
      if (active.current !== controller || controller.signal.aborted) return;
      setChecked([]);
      setState({ photo, kind: "ready", review });
    } catch {
      if (active.current === controller) setState({ photo, kind: "error" });
    } finally {
      if (timeout) clearTimeout(timeout);
      controller.abort();
      if (active.current === controller) active.current = null;
    }
  };
  const fields: [ReviewField, string, string | undefined][] = current?.kind === "ready" ? [
    ["caption", "Caption", current.review.suggestion.caption],
    ["brand", "Brand", current.review.suggestion.brand],
    ["product", "Possible product", current.review.suggestion.model],
    ["category", "Category", current.review.suggestion.category],
  ] : [];
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>Offline photo suggestions preview</Text>
      <Text style={styles.text}>Optional. Review what to add. Nothing gets posted from here.</Text>
      {current?.kind === "busy" ? (
        <Text accessibilityLiveRegion="polite" style={styles.text}>Checking photo suggestions…</Text>
      ) : current?.kind === "ready" ? (
        <>
          {fields.map(([field, label, value]) => value ? (
            <Pressable key={field} accessibilityRole="checkbox" accessibilityState={{ checked: checked.includes(field), disabled }}
              accessibilityLabel={`Use suggested ${label.toLowerCase()}: ${value}`} style={styles.control} disabled={disabled}
              onPress={() => setChecked((prev) => prev.includes(field) ? prev.filter((item) => item !== field) : [...prev, field])}>
              <Text style={styles.text}>{checked.includes(field) ? "☑" : "☐"} {label}: {value}</Text>
            </Pressable>
          ) : null)}
          {!fields.some(([, , value]) => value) && <Text style={styles.text}>No suggestions for this photo. You can keep editing.</Text>}
          {!!checked.length && <Pressable accessibilityRole="button" disabled={disabled} style={styles.control}
            onPress={() => { apply(current.review, checked); setState(null); setChecked([]); }}>
            <Text style={styles.heading}>Apply selected suggestions</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" disabled={disabled} style={styles.control}
            onPress={() => { setState(null); setChecked([]); }}>
            <Text style={styles.heading}>Skip suggestions</Text>
          </Pressable>
        </>
      ) : (
        <>
          {current?.kind === "error" && <Text accessibilityRole="alert" style={styles.text}>Couldn’t get suggestions. You can keep editing or try again.</Text>}
          <Pressable accessibilityRole="button" disabled={disabled} style={styles.control} onPress={() => { void run(); }}>
            <Text style={styles.heading}>Suggest from photo</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, borderRadius: 12, backgroundColor: "#eaf0eb", gap: 8 },
  heading: { fontSize: 15, fontWeight: "700", color: "#14261c" },
  text: { fontSize: 14, color: "#25372d" },
  control: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8, borderRadius: 8, backgroundColor: "#f9fcfa" },
});
