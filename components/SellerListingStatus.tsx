import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSellerBlocks } from "../hooks/SellerBlocksContext";

export function SellerListingStatus() {
  const { status, retry } = useSellerBlocks();
  if (status !== "loading" && status !== "error") return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityLiveRegion="polite">
        {status === "loading"
          ? "Checking who you’ve blocked…"
          : "Couldn’t check who you’ve blocked. Other creators’ posts are paused."}
      </Text>
      {status === "error" && (
        <Pressable accessibilityRole="button" onPress={retry}>
          <Text style={styles.retry}>Retry block check</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { padding: 12, gap: 8, backgroundColor: "#f4f4f4", borderRadius: 8 },
  retry: { fontWeight: "700", color: "#0b4ea2" },
});
