import { StyleSheet, Text } from "react-native";
import { STAGING_LISTING_PHOTO_ORIGIN } from "../lib/stagingListingPhotos";

export function isStagingEnvironment(endpoint = process.env.EXPO_PUBLIC_SUPABASE_URL) {
  return endpoint === STAGING_LISTING_PHOTO_ORIGIN || endpoint === STAGING_LISTING_PHOTO_ORIGIN + "/";
}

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
