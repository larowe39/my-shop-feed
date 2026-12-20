import { StyleSheet, Text, View } from "react-native";
import { isStagingEnvironment, stagingLaunchLabel } from "../lib/stagingEnvironment";

export function StagingEnvironmentNotice() {
  if (!isStagingEnvironment()) return null;
  const launch = stagingLaunchLabel();
  return (
    <View style={styles.badge}>
      <Text style={styles.notice}>Staging test build</Text>
      {!!launch && <Text selectable style={styles.source}>{launch}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    marginTop: 6,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#fff0d2",
  },
  notice: {
    color: "#633900",
    fontSize: 12,
    fontWeight: "700",
  },
  source: { color: "#633900", fontSize: 11 },
});
