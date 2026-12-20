import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { createDeviceCaptionDraft } from "../lib/deviceCaptionDraft";

export function DeviceCaptionBackup({
  owner, caption, disabled, publishedId, onRestore, store,
}: {
  owner: string;
  caption: string;
  disabled: boolean;
  publishedId: string | null | undefined;
  onRestore: (caption: string) => void;
  store: ReturnType<typeof createDeviceCaptionDraft>;
}) {
  const [saved, setSaved] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const operation = useRef(false);
  useEffect(() => {
    let live = true;
    const readGeneration = generation.current;
    void store.read(owner).then((value) => {
      if (live && generation.current === readGeneration) {
        setSaved(value);
        if (publishedId && !value) setNotice("");
      }
    }).catch(() => {
      if (live && generation.current === readGeneration) setNotice("Couldn’t open the caption backup on this phone.");
    });
    return () => { live = false; };
  }, [owner, publishedId, store]);
  useEffect(() => () => { generation.current++; }, []);

  const change = async (action: "save" | "restore" | "remove") => {
    if (disabled || operation.current) return;
    const version = ++generation.current;
    operation.current = true;
    setBusy(true);
    try {
      if (action === "remove") await store.remove(owner);
      const next = action === "save" ? await store.save(owner, caption) :
        action === "restore" ? await store.read(owner) : null;
      if (generation.current === version) {
        setSaved(next);
        if (action === "restore") {
          if (next) onRestore(next);
          setNotice(next ? "" : "There’s no saved caption to restore.");
        } else {
          setNotice(action === "remove" ? "Saved caption removed from this phone." : "Caption saved on this phone.");
        }
      }
    } catch {
      if (generation.current === version) setNotice("Couldn’t change the caption backup. Your current caption is still here.");
    } finally {
      operation.current = false;
      if (generation.current === version) setBusy(false);
    }
  };
  if (!caption.trim() && !saved && !notice) return null;
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Back up just the caption on this phone for up to a day. The photo is not saved here.</Text>
      {!!caption.trim() && (
        <Pressable accessibilityRole="button" disabled={disabled || busy} style={styles.button} onPress={() => { void change("save"); }}>
          <Text style={styles.action}>Save caption on this phone</Text>
        </Pressable>
      )}
      {saved && !caption.trim() && (
        <Pressable accessibilityRole="button" disabled={disabled || busy} style={styles.button} onPress={() => { void change("restore"); }}>
          <Text style={styles.action}>Restore saved caption</Text>
        </Pressable>
      )}
      {!!saved && (
        <Pressable accessibilityRole="button" disabled={disabled || busy} style={styles.button} onPress={() => { void change("remove"); }}>
          <Text style={styles.action}>Remove saved caption</Text>
        </Pressable>
      )}
      {!!notice && <Text accessibilityLiveRegion="polite" style={styles.text}>{notice}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 12, gap: 4 },
  text: { fontSize: 13, color: "#37473d" },
  button: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  action: { color: "#194d39", textDecorationLine: "underline", fontSize: 14, fontWeight: "700" },
});
