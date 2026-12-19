import { Pressable, StyleSheet, Text, View } from "react-native";
import { useProducts } from "../hooks/ProductsContext";

export function ReactionReadNotice() {
  const { reactionError, likesReadStatus, savedReadStatus, refreshReactions } = useProducts();
  const checking = likesReadStatus === "loading" || savedReadStatus === "loading";
  const likesFailed = likesReadStatus === "error";
  const savedFailed = savedReadStatus === "error";
  const failed = likesFailed || savedFailed;
  const retryFailedReads = () => {
    if (likesFailed && savedFailed) return refreshReactions();
    return refreshReactions(likesFailed ? "like" : "save");
  };
  if (!reactionError && !checking) return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole={failed ? "alert" : undefined} accessibilityLiveRegion="polite" style={styles.message}>
        {failed ? reactionError : "Checking your likes and saves…"}
      </Text>
      {failed && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void retryFailedReads()}>
          <Text style={styles.label}>
            {likesFailed && savedFailed ? "Retry likes and saves" : likesFailed ? "Retry likes" : "Retry saves"}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8,
    backgroundColor: "#f7f7f5", paddingHorizontal: 12, borderRadius: 8,
  },
  message: { color: "#5b4039", fontSize: 13, flex: 1, paddingVertical: 10 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  label: { color: "#07599b", fontSize: 13, fontWeight: "700" },
});
