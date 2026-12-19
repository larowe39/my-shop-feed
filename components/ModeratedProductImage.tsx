import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { trackEvent } from "../lib/analytics";
import { isPrivateStagingListingPhoto } from "../lib/stagingListingPhotos";
import { StagingListingPhoto } from "./StagingListingPhoto";
import type { ProductModeration } from "../lib/moderation";

type Props = {
  uri?: string | null;
  style: object;
  moderation?: ProductModeration | null;
  productId?: string;
  sellerId?: string | null;
  allowReveal?: boolean;
  allowPrivateRetry?: boolean;
  resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center";
  onError?: () => void;
};

export function ModeratedProductImage(props: Props) {
  const visibility = listingMediaPolicy(props.moderation);
  const hidden = visibility === "hidden";
  const concealed = visibility === "covered";
  // Disclosure applies to the exact photo and never carries over to a
  // different listing, replacement photo, or moderation state.
  const surfaceKey = JSON.stringify([props.productId, props.uri, hidden, concealed, props.allowReveal ?? true]);
  return <ListingImageSurface key={surfaceKey} hidden={hidden} concealed={concealed} {...props} />;
}

function ListingImageSurface({
  uri,
  style,
  productId,
  sellerId,
  allowReveal = true,
  allowPrivateRetry = false,
  resizeMode = "cover",
  onError,
  hidden,
  concealed,
}: Props & { hidden: boolean; concealed: boolean }) {
  const [revealed, setRevealed] = useState(false);
  if (hidden || (concealed && (!allowReveal || !revealed))) {
    return (
      <View style={[style, styles.cover]}>
        <Text style={styles.warning}>{hidden ? "Image unavailable" : "Sensitive content"}</Text>
        {!hidden && allowReveal && !!uri && (
          <Pressable
            accessibilityRole="button"
            style={styles.revealButton}
            onPress={(event) => {
              event.stopPropagation();
              setRevealed(true);
              void trackEvent({
                eventType: "sensitive_content_reveal",
                productId,
                sellerId,
              });
            }}
          >
            <Text style={styles.revealText}>View anyway</Text>
          </Pressable>
        )}
      </View>
    );
  }
  if (!uri) return null;
  if (isPrivateStagingListingPhoto(uri)) {
    return <StagingListingPhoto uri={uri} sellerId={sellerId} style={style} resizeMode={resizeMode} allowRetry={allowPrivateRetry} />;
  }
  return <Image source={{ uri }} style={style} resizeMode={resizeMode} onError={onError} />;
}

const styles = StyleSheet.create({
  cover: { overflow: "hidden", backgroundColor: "#222", alignItems: "center", justifyContent: "center", padding: 12 },
  warning: { color: "#fff", fontWeight: "700", marginBottom: 8 },
  revealButton: { borderWidth: 1, borderColor: "rgba(255,255,255,0.8)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  revealText: { color: "#fff", fontWeight: "600", fontSize: 12 },
});