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
          ? "Checking blocked sellers…"
          : "Couldn’t check blocked sellers. Other sellers’ listings are paused."}
      </Text>
      {status === "error" && (
        <Pressable accessibilityRole="button" onPress={retry}>
          <Text style={styles.retry}>Retry blocked sellers</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { padding: 12, gap: 8, backgroundColor: "#f4f4f4", borderRadius: 8 },
  retry: { fontWeight: "700", color: "#0b4ea2" },
});
