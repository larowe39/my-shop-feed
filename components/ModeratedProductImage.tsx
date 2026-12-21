import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { trackEvent } from "../lib/analytics";
import { isPrivateStagingListingPhoto } from "../lib/stagingListingPhotos";
import { PhotoRetryNotice } from "./PhotoRetryNotice";
import { finishPublicPhotoAttempt, MAX_PUBLIC_PHOTO_RETRIES, PUBLIC_PHOTO_WAIT_MS, retryPublicPhotoAttempt, type PublicPhotoAttempt } from "../lib/publicPhotoAttempt";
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
  publicAccessibilityLabel?: string;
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
  publicAccessibilityLabel,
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
    publicAccessibilityLabel={concealed ? undefined : publicAccessibilityLabel}
    onReportPublicImageProblem={concealed ? undefined : onReportPublicImageProblem} />;
  return <Image source={{ uri, cache: publicCachePolicy }} style={style} resizeMode={resizeMode} onError={onError} onLoad={onLoad} />;
}

function RetryablePublicListingImage({ uri, style, resizeMode, onLoad, onReportPublicImageProblem, publicAccessibilityLabel }:
  Pick<Props, "style" | "resizeMode" | "onLoad" | "onReportPublicImageProblem" | "publicAccessibilityLabel"> & { uri: string }) {
  const [{ attempt, phase, afterLoad }, setState] = useState<PublicPhotoAttempt>({ attempt: 0, phase: "loading" });
  const notifiedAttempt = useRef<number | null>(null);
  const reportButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const resultTarget = useRef<React.ComponentRef<typeof View>>(null);
  const focusOrigin = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !focusOrigin.current) return;
    if (phase === "loading") {
      // Don't take focus back after the viewer continues with another action.
      const cancel = () => { focusOrigin.current = null; };
      document.addEventListener("keydown", cancel, true);
      document.addEventListener("pointerdown", cancel, true);
      return () => {
        document.removeEventListener("keydown", cancel, true);
        document.removeEventListener("pointerdown", cancel, true);
      };
    }
    const origin = focusOrigin.current;
    focusOrigin.current = null;
    if (document.activeElement !== document.body && document.activeElement !== origin) return;
    for (const control of [retryButton.current, reportButton.current, resultTarget.current]) {
      if (control instanceof HTMLElement && control.getClientRects().length &&
          !control.closest('[aria-hidden="true"], [inert]')) {
        control.focus({ preventScroll: true });
        return;
      }
    }
  }, [attempt, phase]);
  useEffect(() => {
    if (phase !== "loading") return;
    // A stalled public image must still reach the existing Retry path.
    // Events from a retired native/browser image cannot settle a new attempt.
    const timer = setTimeout(() => setState((current) =>
      finishPublicPhotoAttempt(current, attempt, "failed")), PUBLIC_PHOTO_WAIT_MS);
    return () => clearTimeout(timer);
  }, [attempt, phase]);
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
        <View ref={resultTarget} {...(Platform.OS === "web" && !canRetry && !onReportPublicImageProblem
          ? { tabIndex: -1 as const } : {})} style={styles.publicPlaceholder}>
          <Text accessibilityLiveRegion="polite" style={styles.publicNotice}>
            {canRetry ? "Couldn’t load this photo." : "This photo is unavailable."}
          </Text>
          {canRetry && (
            <Pressable ref={retryButton} accessibilityRole="button" onPress={() => {
              const control: unknown = retryButton.current;
              if (Platform.OS === "web" && control instanceof HTMLElement &&
                  document.activeElement === control) focusOrigin.current = control;
              setState(retryPublicPhotoAttempt);
            }} style={styles.publicRetry}>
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
        <View ref={resultTarget} style={styles.publicPhoto}
          {...(Platform.OS === "web" && phase === "loaded" ? { tabIndex: -1 as const } : {})}
          accessible={phase === "loaded" && !!publicAccessibilityLabel}
          accessibilityRole={phase === "loaded" && publicAccessibilityLabel ? "image" : undefined}
          accessibilityLabel={phase === "loaded" ? publicAccessibilityLabel : undefined}>
          <Image key={attempt} source={{ uri, cache: attempt ? "reload" : "default" }}
            accessible={false} accessibilityElementsHidden importantForAccessibility="no"
            style={styles.publicPhoto} resizeMode={resizeMode}
            onLoad={() => settle("loaded")} onError={() => settle("failed")} />
        </View>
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