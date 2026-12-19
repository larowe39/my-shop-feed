import { Pressable, StyleSheet, Text, View } from "react-native";
import { useProducts } from "../hooks/ProductsContext";

export function FollowStatusNotice() {
  const { followsStatus, refreshFollows } = useProducts();
  if (followsStatus === "loading") {
    return <Text accessibilityLiveRegion="polite" style={styles.message}>Checking who you follow…</Text>;
  }
  if (followsStatus !== "error") return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.message}>Couldn’t check who you follow.</Text>
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => void refreshFollows()}>
        <Text style={styles.label}>Retry follow status</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { gap: 4, paddingVertical: 8 },
  message: { color: "#626262", fontSize: 14, marginTop: 8 },
  button: {
    minHeight: 44, alignSelf: "flex-start", justifyContent: "center",
    paddingHorizontal: 12, borderWidth: 1, borderColor: "#777", borderRadius: 8,
  },
  label: { color: "#111", fontSize: 14, fontWeight: "600" },
});
