import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import React, { useEffect, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { trackEvent } from "../lib/analytics";
import { isPrivateStagingListingPhoto } from "../lib/stagingListingPhotos";
import { PhotoRetryNotice } from "./PhotoRetryNotice";
import { finishPublicPhotoAttempt, MAX_PUBLIC_PHOTO_RETRIES, retryPublicPhotoAttempt, type PublicPhotoAttempt } from "../lib/publicPhotoAttempt";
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
  allowPublicRetry?: boolean;
  publicCachePolicy?: "reload";
  resizeMode?: "cover" | "contain" | "stretch" | "repeat" | "center";
  onError?: () => void;
  onLoad?: () => void;
  onReportPublicImageProblem?: (trigger: unknown) => void;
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
  allowPublicRetry = false,
  publicCachePolicy,
  resizeMode = "cover",
  onError,
  onLoad,
  onReportPublicImageProblem,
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
  if (allowPublicRetry) return <RetryablePublicListingImage uri={uri} style={style} resizeMode={resizeMode} onLoad={onLoad}
    onReportPublicImageProblem={concealed ? undefined : onReportPublicImageProblem} />;
  return <Image source={{ uri, cache: publicCachePolicy }} style={style} resizeMode={resizeMode} onError={onError} onLoad={onLoad} />;
}

function RetryablePublicListingImage({ uri, style, resizeMode, onLoad, onReportPublicImageProblem }:
  Pick<Props, "style" | "resizeMode" | "onLoad" | "onReportPublicImageProblem"> & { uri: string }) {
  const [{ attempt, phase, afterLoad }, setState] = useState<PublicPhotoAttempt>({ attempt: 0, phase: "loading" });
  const notifiedAttempt = useRef<number | null>(null);
  const reportButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const settle = (result: "loaded" | "failed") =>
    setState((current) => finishPublicPhotoAttempt(current, attempt, result, onLoad));
  useEffect(() => {
    // Report only an accepted load from this mounted image attempt. Use the
    // notification captured with that event, rather than a later viewer's.
    if (phase !== "loaded" || notifiedAttempt.current === attempt) return;
    notifiedAttempt.current = attempt;
    afterLoad?.();
  }, [attempt, phase, afterLoad]);
  const canRetry = attempt < MAX_PUBLIC_PHOTO_RETRIES;
  return (
    <View style={style}>
      {phase === "failed" ? (
        <View style={styles.publicPlaceholder}>
          <Text accessibilityLiveRegion="polite" style={styles.publicNotice}>
            {canRetry ? "Couldn’t load this photo." : "This photo is unavailable."}
          </Text>
          {canRetry && (
            <Pressable accessibilityRole="button" onPress={() => setState(retryPublicPhotoAttempt)} style={styles.publicRetry}>
              <Text style={styles.publicRetryText}>Retry photo</Text>
            </Pressable>
          )}
          {!canRetry && onReportPublicImageProblem && (
            <Pressable ref={reportButton} accessibilityRole="button" style={styles.publicRetry}
              accessibilityHint="Opens a blank private feedback form. No image or link is attached."
              onPress={() => onReportPublicImageProblem(reportButton.current)}>
              <Text style={styles.publicRetryText}>Report photo image problem privately</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <Image key={attempt} source={{ uri, cache: attempt ? "reload" : "default" }}
          style={styles.publicPhoto} resizeMode={resizeMode}
          onLoad={() => settle("loaded")} onError={() => settle("failed")} />
      )}
      <PhotoRetryNotice retrying={attempt > 0 && phase === "loading"} />
    </View>
  );
}

const styles = StyleSheet.create({
  publicPhoto: { width: "100%", height: "100%" },
  publicPlaceholder: { flex: 1, backgroundColor: "#f6f6f5", alignItems: "center", justifyContent: "center", padding: 12 },
  publicNotice: { color: "#404040", fontSize: 14, textAlign: "center" },
  publicRetry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  publicRetryText: { color: "#07599b", fontWeight: "700" },
  cover: { overflow: "hidden", backgroundColor: "#222", alignItems: "center", justifyContent: "center", padding: 12 },
  warning: { color: "#fff", fontWeight: "700", marginBottom: 8, textAlign: "center", flexShrink: 1 },
  revealButton: {
    minWidth: 44, minHeight: 44, maxWidth: "100%", alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.8)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7,
  },
  revealText: { color: "#fff", fontWeight: "600", fontSize: 12, textAlign: "center" },
});