import { useFocusEffect } from "expo-router";
import React, { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { catalogReadWithDeadline } from "../lib/catalogReadDeadline";
import { supabase } from "../lib/supabase";
import { exactTaggedProductLabel, validCatalogTagId } from "../lib/taggedProductLabel";

type DetailsState = { status: "closed" | "loading" | "missing" | "error" } |
  { status: "ready"; name: string; model: string };

export function TaggedProductDetails({ tagId, focusId, onBrowse }: {
  tagId: string;
  focusId?: string;
  onBrowse?: (event: GestureResponderEvent) => void;
}) {
  const controlsId = useId();
  const [details, setDetails] = useState<DetailsState>({ status: "closed" });
  const active = useRef<AbortController | null>(null);
  const focusSource = useRef<HTMLElement | null>(null);
  const showButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const cancel = useCallback(() => {
    const previous = active.current;
    active.current = null;
    previous?.abort();
    focusSource.current = null;
  }, []);
  useFocusEffect(useCallback(() => () => {
    cancel();
    setDetails({ status: "closed" });
  }, [cancel]));

  const read = async (event?: GestureResponderEvent) => {
    if (active.current || !validCatalogTagId(tagId)) return;
    const target = event?.target;
    if (Platform.OS === "web" && target instanceof HTMLElement) {
      const button = target.closest<HTMLElement>('[role="button"]');
      if (button === document.activeElement) focusSource.current = button;
    }
    const request = new AbortController();
    active.current = request;
    setDetails({ status: "loading" });
    try {
      const response = await catalogReadWithDeadline((signal) => supabase.from("catalog_products")
        .select("id,name,model_number").eq("id", tagId).limit(1).abortSignal(signal).maybeSingle(), 4_000, request.signal);
      if (active.current !== request) return;
      if (response.error) throw response.error;
      const label = exactTaggedProductLabel(tagId, response.data);
      setDetails(label ? { status: "ready", ...label } : { status: "missing" });
    } catch {
      if (active.current === request) setDetails({ status: "error" });
    } finally {
      if (active.current === request) active.current = null;
    }
  };

  useLayoutEffect(() => {
    if (Platform.OS !== "web" || details.status === "loading") return;
    const source = focusSource.current;
    focusSource.current = null;
    if (!source || source.isConnected || (document.activeElement !== document.body && document.activeElement !== source)) return;
    const button: unknown = showButton.current;
    if (button instanceof HTMLElement && button.isConnected && button.getClientRects().length) button.focus({ preventScroll: true });
  }, [details.status]);

  const expanded = details.status !== "closed";
  return (
    <View style={styles.section}>
      <Pressable nativeID={focusId} ref={showButton} style={styles.action} accessibilityRole="button"
        accessibilityState={{ expanded }}
        {...(Platform.OS === "web" ? { "aria-controls": controlsId, "aria-expanded": expanded } : {})}
        onPress={() => {
          if (expanded) { cancel(); setDetails({ status: "closed" }); }
          else void read();
        }}>
        <Text style={styles.actionText}>{expanded ? "Hide tagged product" : "Show tagged product"}</Text>
      </Pressable>
      <View nativeID={controlsId}>
        {details.status === "loading" && (
          <Text accessibilityLiveRegion="polite" style={styles.note}>Checking the tagged product…</Text>
        )}
        {details.status === "ready" && (
          <View style={styles.details} accessibilityLiveRegion="polite">
            <Text accessibilityRole="header" style={styles.name}>{details.name}</Text>
            {!!details.model && <Text style={styles.note}>Model: {details.model}</Text>}
            {!!onBrowse && (
              <Pressable style={styles.action} accessibilityRole="button" onPress={onBrowse}>
                <Text style={styles.actionText}>More photos with this tag</Text>
              </Pressable>
            )}
          </View>
        )}
        {(details.status === "error" || details.status === "missing") && (
          <View style={styles.details}>
            <Text accessibilityRole="alert" style={styles.note}>Couldn’t check the tagged product.</Text>
            <Pressable style={styles.action} accessibilityRole="button" onPress={(event) => void read(event)}>
              <Text style={styles.actionText}>Retry tagged product</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 10, borderWidth: 1, borderColor: "#E2E9E3", borderRadius: 10, paddingHorizontal: 12 },
  action: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  actionText: { color: "#245842", fontWeight: "700" },
  details: { gap: 4, paddingBottom: 8 },
  name: { color: "#19281F", fontSize: 16, fontWeight: "700" },
  note: { color: "#48584F", lineHeight: 20, marginBottom: 4 },
});
