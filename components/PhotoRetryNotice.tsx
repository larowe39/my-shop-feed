import { StyleSheet, Text, View } from "react-native";

export function PhotoRetryNotice({ retrying }: { retrying: boolean }) {
  // Keep the live region mounted so assistive technology can see the change.
  return (
    <View pointerEvents="none" style={styles.overlay}>
      <Text accessibilityLiveRegion="polite" style={retrying ? styles.label : undefined}>
        {retrying ? "Retrying photo…" : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute", top: 0, right: 0, bottom: 0, left: 0,
    justifyContent: "center", alignItems: "center", padding: 12,
  },
  label: { color: "#404040", backgroundColor: "#f7f7f8", padding: 8, textAlign: "center" },
});
