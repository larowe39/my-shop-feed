import type { ComponentProps, ComponentRef, Ref } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  loading: boolean;
  retrying?: boolean;
  retryingText?: string;
  retryRef?: Ref<ComponentRef<typeof Pressable>>;
  onRetry: NonNullable<ComponentProps<typeof Pressable>["onPress"]>;
  onStagingSignIn?: () => void;
};

export function BrowseCatalogStatus({ loading, retrying = false, retryingText = "Retrying products…", retryRef, onRetry, onStagingSignIn }: Props) {
  if (onStagingSignIn) return (
    <View style={styles.panel}>
      <Text accessibilityRole="alert" style={styles.title}>Sign in to browse Staging photos</Text>
      <Pressable accessibilityRole="button" style={styles.retry} onPress={onStagingSignIn}>
        <Text style={styles.retryLabel}>Sign in</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={styles.panel}>
      {loading || retrying ? (
        <>
          <ActivityIndicator color="#111" />
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{retrying ? retryingText : "Loading products…"}</Text>
        </>
      ) : <Text accessibilityRole="alert" style={styles.title}>Couldn’t load products right now.</Text>}
      {(!loading || retrying) && (
        <Pressable ref={retryRef} accessibilityRole="button" accessibilityLabel="Retry products"
          accessibilityState={{ busy: retrying, disabled: retrying }}
          aria-busy={retrying} disabled={Platform.OS !== "web" && retrying}
          onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryLabel}>{retrying ? "Retrying…" : "Retry products"}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function BrowsePhotoRefresh({ controlRef, onRefresh, label = "Refresh photos" }: {
  controlRef: Ref<ComponentRef<typeof Pressable>>;
  onRefresh: Props["onRetry"];
  label?: string;
}) {
  return (
    <Pressable ref={controlRef} accessibilityRole="button" style={styles.refresh} onPress={onRefresh}>
      <Text style={styles.refreshLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: { alignItems: "center", paddingHorizontal: 16, paddingVertical: 24, gap: 12 },
  title: { fontSize: 16, color: "#111", fontWeight: "700", textAlign: "center" },
  hint: { fontSize: 14, color: "#555" },
  retry: {
    minHeight: 44, paddingHorizontal: 18, justifyContent: "center",
    borderRadius: 999, backgroundColor: "#111",
  },
  retryLabel: { color: "#fff", fontWeight: "700" },
  refresh: { alignSelf: "flex-start", minHeight: 44, paddingRight: 14, justifyContent: "center" },
  refreshLabel: { color: "#07599b", fontSize: 13, fontWeight: "700" },
});
