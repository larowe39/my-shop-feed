import { StyleSheet, Text } from "react-native";
import { isStagingEnvironment } from "../lib/stagingEnvironment";

export function StagingEnvironmentNotice() {
  if (!isStagingEnvironment()) return null;
  return <Text style={styles.notice}>Staging test build</Text>;
}

const styles = StyleSheet.create({
  notice: {
    alignSelf: "flex-start",
    marginTop: 6,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#fff0d2",
    color: "#633900",
    fontSize: 12,
    fontWeight: "700",
  },
});
