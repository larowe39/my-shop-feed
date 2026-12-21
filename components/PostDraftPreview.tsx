import React, { useId, useRef, useState } from "react";
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export function PostDraftPreview({ photoUri, caption, onClose }: {
  photoUri: string;
  caption: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [unavailable, setUnavailable] = useState(false);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}
      {...(Platform.OS === "web" ? { "aria-labelledby": titleId } : {})}
      onShow={() => {
        if (Platform.OS === "web") requestAnimationFrame(() => {
          const node: unknown = closeRef.current;
          if (node instanceof HTMLElement && node.isConnected) node.focus({ preventScroll: true });
        });
      }}>
      <View style={styles.backdrop}>
        <View accessibilityViewIsModal style={styles.panel}>
          <View style={styles.headingRow}>
            <Text nativeID={titleId} accessibilityRole="header" style={styles.heading}>Preview your post</Text>
            <Pressable ref={closeRef} accessibilityRole="button" onPress={onClose} style={styles.close}>
              <Text style={styles.closeText}>Back to draft</Text>
            </Pressable>
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.hint}>Just the photo and caption. Product details and any source link appear separately.</Text>
            {unavailable
              ? <Text accessibilityRole="alert" style={styles.hint}>This device couldn’t show the selected photo. Your draft is still here.</Text>
              : <Image source={{ uri: photoUri }} resizeMode="contain" style={styles.image} accessible
                accessibilityLabel="Selected post photo preview" onError={() => setUnavailable(true)} />}
            {caption
              ? <Text style={styles.caption}>{caption}</Text>
              : <Text style={styles.hint}>You haven’t added a caption yet.</Text>}
            <Text style={styles.hint}>Nothing has been published from this preview.</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "#111A13B0", justifyContent: "center", padding: 12 },
  panel: { width: "100%", maxWidth: 500, maxHeight: "92%", alignSelf: "center", backgroundColor: "#FFF", borderRadius: 16, overflow: "hidden" },
  headingRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingTop: 8 },
  heading: { color: "#18291F", fontWeight: "800", fontSize: 20 },
  close: { minHeight: 44, paddingHorizontal: 6, justifyContent: "center" },
  closeText: { color: "#245842", fontWeight: "700" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 14, gap: 12 },
  hint: { color: "#48584F", lineHeight: 20 },
  image: { width: "100%", aspectRatio: 1.15, borderRadius: 12, backgroundColor: "#EEF2EE" },
  caption: { color: "#19281F", fontWeight: "600", fontSize: 17, lineHeight: 24 },
});
