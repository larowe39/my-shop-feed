import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

type Props = { loading: boolean; onRetry: () => void };

export function BrowseCatalogStatus({ loading, onRetry }: Props) {
  return (
    <View style={styles.panel}>
      {loading ? (
        <>
          <ActivityIndicator color="#111" />
          <Text accessibilityLiveRegion="polite" style={styles.hint}>Loading products…</Text>
        </>
      ) : (
        <>
          <Text accessibilityRole="alert" style={styles.title}>Couldn’t load products right now.</Text>
          <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
            <Text style={styles.retryLabel}>Retry products</Text>
          </Pressable>
        </>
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
