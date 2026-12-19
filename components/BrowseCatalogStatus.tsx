import type { ComponentProps } from "react";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from "react-native";

type Props = { loading: boolean; retrying?: boolean; onRetry: NonNullable<ComponentProps<typeof Pressable>["onPress"]> };

export function BrowseCatalogStatus({ loading, retrying = false, onRetry }: Props) {
  return (
    <View style={styles.panel}>
      {loading || retrying ? (
        <>
          <ActivityIndicator color="#111" />
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{retrying ? "Retrying products…" : "Loading products…"}</Text>
        </>
      ) : <Text accessibilityRole="alert" style={styles.title}>Couldn’t load products right now.</Text>}
      {(!loading || retrying) && (
        <Pressable accessibilityRole="button" accessibilityLabel="Retry products"
          accessibilityState={{ busy: retrying, disabled: retrying }}
          aria-busy={retrying} disabled={Platform.OS !== "web" && retrying}
          onPress={onRetry} style={styles.retry}>
          <Text style={styles.retryLabel}>{retrying ? "Retrying…" : "Retry products"}</Text>
        </Pressable>
      )}
    </View>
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
});
