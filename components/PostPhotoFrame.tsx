import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { ModeratedProductImage } from "./ModeratedProductImage";

type PhotoProps = React.ComponentProps<typeof ModeratedProductImage>;
type Props = Omit<PhotoProps, "style" | "resizeMode"> & { allowFullFrame: boolean };

/** Key this component to the exact viewer and visible photo before offering framing controls. */
export function PostPhotoFrame({ allowFullFrame, onLoad, ...photo }: Props) {
  const { height } = useWindowDimensions();
  const [loaded, setLoaded] = useState(false);
  const [fullFrame, setFullFrame] = useState(false);
  const canChangeFrame = allowFullFrame && loaded;
  const showFullFrame = canChangeFrame && fullFrame;
  // Leave room for the controls in landscape and cap tall-screen previews.
  const fullHeight = Math.max(180, Math.min(720, Math.round(height * 0.75)));
  return (
    <View>
      {canChangeFrame && (
        <View style={styles.toolbar}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFullFrame }} aria-expanded={showFullFrame}
            onPress={() => setFullFrame((value) => !value)} style={styles.action}>
            <Text style={styles.actionText}>{showFullFrame ? "Use cropped view" : "Show full photo"}</Text>
          </Pressable>
        </View>
      )}
      <View style={[styles.frame, showFullFrame ? { height: fullHeight } : styles.cropped]}>
        <ModeratedProductImage {...photo} style={styles.image} resizeMode={showFullFrame ? "contain" : "cover"}
          onLoad={() => {
            if (allowFullFrame) setLoaded(true);
            onLoad?.();
          }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { alignItems: "flex-start", paddingHorizontal: 8, backgroundColor: "#fff" },
  action: { minWidth: 44, minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  actionText: { fontSize: 14, fontWeight: "700", color: "#245842" },
  frame: { width: "100%", backgroundColor: "#eee" },
  cropped: { aspectRatio: 4 / 3 },
  image: { width: "100%", height: "100%" },
});
