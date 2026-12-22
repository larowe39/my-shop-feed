import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LOCAL_LABEL_CATEGORY_TITLES, localWebLabelSuggestion, type LocalWebLabelPick } from "../lib/localWebLabelSuggestion";
import { readLocalWebLabel } from "../lib/readLocalWebLabel";
import { WebLocalLabelCrop } from "./WebLocalLabelCrop";
import type { LocalWebLabelReviewProps } from "./LocalWebLabelReview";

type Status = "idle" | "reading" | "same-photo" | "unsupported" | "unavailable" | "empty" | "review";
const hints: Partial<Record<Status, string>> = {
  reading: "Reading the selected label on this device…",
  "same-photo": "Choose a different close-up. The post photo wasn’t scanned.",
  unsupported: "Choose a JPEG or PNG close-up under 4 MB.",
  unavailable: "The local label reader is unavailable. You can type a brand or leave product details blank.",
  empty: "No supported product label was recognized. Your photo and caption are unchanged.",
};

export function LocalWebLabelReview({ postPhoto, disabled, selectedCategory, onApply }: LocalWebLabelReviewProps) {
  const input = useRef<HTMLInputElement | null>(null);
  const active = useRef(false);
  const request = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [cropMode, setCropMode] = useState(false);
  const [pick, setPick] = useState<LocalWebLabelPick | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const clear = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setFile(null);
    setCropMode(false);
    setPick(null);
    setStatus("idle");
    if (input.current) input.current.value = "";
  }, []);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => {
      active.current = false;
      clear();
    };
  }, [clear]));
  useLayoutEffect(() => { clear(); }, [postPhoto, disabled, selectedCategory, clear]);
  useEffect(() => {
    const hidden = () => { if (document.hidden) clear(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", clear);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", clear);
    };
  }, [clear]);

  const choose = (next: File | null) => {
    if (disabled || !active.current || !next) return;
    clear();
    const original = (postPhoto as { file?: File }).file;
    if (original && (original === next || (original.name === next.name && original.size === next.size &&
        original.lastModified === next.lastModified))) {
      setStatus("same-photo");
      return;
    }
    setFile(next);
  };

  const invalidateCrop = () => {
    request.current?.abort();
    request.current = null;
    setPick(null);
    setStatus("idle");
  };
  const read = async (source: Blob | null) => {
    if (!active.current || disabled || !source || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPick(null);
    setStatus("reading");
    const stillCurrent = () => active.current && !controller.signal.aborted && request.current === controller;
    try {
      const result = await readLocalWebLabel(source, controller.signal);
      if (!stillCurrent()) return;
      if (result.state !== "read") {
        setStatus(result.state === "unsupported" ? "unsupported" : "unavailable");
        return;
      }
      const next = localWebLabelSuggestion(result.labels, selectedCategory);
      setPick(next);
      setStatus(next ? "review" : "empty");
    } catch {
      if (stillCurrent()) setStatus("unavailable");
    } finally {
      if (request.current === controller) request.current = null;
    }
  };

  const sourceFile = (postPhoto as { file?: File }).file;
  const canCrop = typeof Blob !== "undefined" && sourceFile instanceof Blob &&
    ["image/jpeg", "image/png"].includes(sourceFile.type);
  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.title}>Read a printed product label</Text>
      <Text style={styles.hint}>Optional browser pilot for a few printed labels and model names. It does not read logos. The close-up stays on this device and is never posted.</Text>
      <input ref={input} type="file" accept="image/jpeg,image/png" aria-label="Separate product label file" tabIndex={-1}
        hidden disabled={disabled} onChange={(event) => choose(event.currentTarget.files?.[0] ?? null)} />
      <Pressable accessibilityRole="button" style={styles.action} disabled={disabled} onPress={() => input.current?.click()}>
        <Text style={styles.actionText}>{file ? "Change label close-up" : "Choose a separate label close-up"}</Text>
      </Pressable>
      {canCrop && !cropMode && (
        <Pressable accessibilityRole="button" style={styles.action} disabled={disabled} onPress={() => {
          clear();
          setCropMode(true);
        }}>
          <Text style={styles.actionText}>Crop a label from this photo</Text>
        </Pressable>
      )}
      {cropMode && sourceFile && (
        <>
          <WebLocalLabelCrop photo={sourceFile} disabled={disabled || status === "reading"}
            onInvalidate={invalidateCrop} onRead={(image) => void read(image)} />
          <Pressable accessibilityRole="button" disabled={disabled} style={styles.action} onPress={clear}>
            <Text style={styles.actionText}>Clear label crop</Text>
          </Pressable>
        </>
      )}
      {file ? (
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || status === "reading", busy: status === "reading" }}
            disabled={disabled || status === "reading"} style={styles.action} onPress={() => void read(file)}>
            <Text style={styles.actionText}>Read label privately</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={disabled} style={styles.action} onPress={clear}>
            <Text style={styles.actionText}>Clear label close-up</Text>
          </Pressable>
        </View>
      ) : null}
      {hints[status] ? <Text accessibilityLiveRegion="polite" style={styles.hint}>{hints[status]}</Text> : null}
      {pick && status === "review" ? (
        <View>
          <Text accessibilityLiveRegion="polite" style={styles.hint}>Suggested from the label: {pick.product.name} · {LOCAL_LABEL_CATEGORY_TITLES[pick.product.category]}. No product link will be added.</Text>
          <Pressable accessibilityRole="button" disabled={disabled} style={styles.action} onPress={() => {
            if (!active.current || disabled) return;
            onApply(pick);
            clear();
          }}>
            <Text style={styles.actionText}>Use label suggestion</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 12, borderWidth: 1, borderColor: "#bec9b9", borderRadius: 10, marginBottom: 10 },
  title: { fontSize: 16, fontWeight: "700", color: "#1d3327" },
  hint: { fontSize: 14, color: "#3f4942", lineHeight: 20, marginTop: 6 },
  action: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, backgroundColor: "#e7ede5", marginTop: 8, alignSelf: "flex-start" },
  actionText: { color: "#264432", fontSize: 14, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", columnGap: 8 },
});
