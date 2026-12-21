import { isQuickPhotoGridTouch, nativePhotoGridContact, type PhotoGridContact } from "../lib/photoGridTap";
import type { CollectionTouch } from "../lib/privateCollectionDrop";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import { isPrivateStagingListingPhoto } from "../lib/stagingListingPhotos";
import { missingListingPriceLabel } from "../lib/listingPrice";
import { discoveryPriceLabel } from "../lib/discoveryPricePresentation";
import { TAGGED_PHOTO_COMPOSER } from "../lib/taggedComposerMode";
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { isAppForeground, subscribeAppForeground } from "../hooks/foregroundVisibility";
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { Product } from "../hooks/ProductsContext";
import { ModeratedProductImage } from "./ModeratedProductImage";
import { PhotoRetryNotice } from "./PhotoRetryNotice";

type ProductGridProps = {
  products: Product[];
  // In photo-led views, omitted optional metadata is normal rather than an error.
  photoFirst?: boolean;
  photoWall?: boolean;
  photoCaptionExcerpt?: (product: Product) => string | null;
  onPressProduct: (product: Product) => void;
  // A screen-owned ID stays stable if its grid disappears during a reload.
  focusIdPrefix?: string;
  onOpenFocus?: (activator: unknown, returnId: string) => void;
  canHoldPhoto?: (product: Product) => boolean;
  onHoldPhoto?: (product: Product, touch?: CollectionTouch) => void;
  photoOrganizerActions?: boolean;
  canDoubleTapPhoto?: (product: Product) => boolean;
  onDoubleTapPhoto?: (product: Product) => Promise<boolean>;
  onImpression?: (product: Product) => void;
  // Refreshable screens can keep the same in-memory Set across a grid remount.
  seenImpressionsRef?: React.RefObject<Set<string>>;
  renderItemAction?: (product: Product) => React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  emptyActionNativeID?: string;
  onEmptyAction?: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>;
  emptyCheckLabel?: string;
  emptyCheckRef?: React.Ref<React.ComponentRef<typeof Pressable>>;
  onEmptyCheck?: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>;
};

function safeImageUri(uri?: string | null) {
  const value = (uri ?? "").trim();
  if (!value) return null;
  try {
    return encodeURI(value);
  } catch {
    return value;
  }
}

const VIEWABLE_TILE_RATIO = 0.5;
const VIEWABLE_TILE_MS = 350;

function ProductGridCell({ id, onSeen, children, wall }: { id: string; onSeen?: () => void; children: React.ReactNode; wall?: boolean }) {
  const target = useRef<React.ComponentRef<typeof View>>(null);
  const currentOnSeen = useRef(onSeen);
  useLayoutEffect(() => { currentOnSeen.current = onSeen; }, [onSeen]);
  const tracking = !!onSeen;

  useEffect(() => {
    if (!tracking) return;
    // React Native's nested grid still uses its previous mount-based signal.
    // Web uses actual sheet/viewport intersection and never emits on render.
    if (Platform.OS !== "web") {
      currentOnSeen.current?.();
      return;
    }
    const element = target.current;
    if (typeof IntersectionObserver === "undefined" || !(element instanceof Element)) return;

    let eligible = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen = false;
    const cancelTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const updateTimer = () => {
      if (seen || !eligible || document.visibilityState !== "visible") {
        cancelTimer();
        return;
      }
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (!eligible || document.visibilityState !== "visible") return;
        seen = true;
        observer.disconnect();
        currentOnSeen.current?.();
      }, VIEWABLE_TILE_MS);
    };
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      eligible = !!latest?.isIntersecting && latest.intersectionRatio >= VIEWABLE_TILE_RATIO;
      updateTimer();
    }, { threshold: [0, VIEWABLE_TILE_RATIO] });
    observer.observe(element);
    document.addEventListener("visibilitychange", updateTimer);
    return () => {
      cancelTimer();
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateTimer);
    };
  }, [id, tracking]);

  return <View ref={target} style={wall ? styles.wallCell : styles.card} testID={wall ? "discover-wall-tile" : undefined}>{children}</View>;
}

type PhotoAttempt = { attempt: number; phase: "initial" | "loading" | "failed" | "loaded" };
type PhotoControls = PhotoAttempt & {
  openRef: React.RefObject<React.ComponentRef<typeof Pressable> | null>;
  onError: () => void;
  onLoad: () => void;
};

function GridPhotoAttempt({ enabled, title, children }: {
  enabled: boolean; title: string; children: (state: PhotoControls) => React.ReactNode;
}) {
  const [photo, setPhoto] = useState<PhotoAttempt>({ attempt: 0, phase: "initial" });
  const openRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const attemptRef = useRef(0);
  const pending = useRef(false);
  const transferFrom = useRef<HTMLElement | null>(null);
  const canRetry = photo.attempt < 2;
  const showRetry = enabled && (photo.phase === "loading" || (photo.phase === "failed" && canRetry));
  useLayoutEffect(() => {
    if (showRetry || !transferFrom.current) return;
    const origin = transferFrom.current;
    transferFrom.current = null;
    if (Platform.OS !== "web") return;
    const next: unknown = openRef.current;
    if ((document.activeElement === origin || document.activeElement === document.body) &&
      next instanceof HTMLElement && next.getClientRects().length &&
      !next.closest('[aria-hidden="true"],[inert]')) next.focus({ preventScroll: true });
  }, [showRetry]);

  const settle = (phase: "failed" | "loaded") => {
    if (!enabled || attemptRef.current !== photo.attempt) return;
    pending.current = false;
    setPhoto((current) => current.attempt === photo.attempt && current.phase !== phase ? { ...current, phase } : current);
  };
  const retry = () => {
    if (!enabled || photo.phase !== "failed" || !canRetry || pending.current) return;
    const button: unknown = retryRef.current;
    transferFrom.current = Platform.OS === "web" && button instanceof HTMLElement && button === document.activeElement
      ? button : null;
    pending.current = true;
    const attempt = ++attemptRef.current;
    setPhoto({ attempt, phase: "loading" });
  };
  return (
    <>
      {children({ ...photo, openRef, onError: () => settle("failed"), onLoad: () => settle("loaded") })}
      {enabled && <PhotoRetryNotice retrying={photo.phase === "loading"} />}
      {showRetry && (
        <Pressable ref={retryRef} style={styles.gridPhotoRetry} accessibilityRole="button"
          accessibilityLabel={`Retry photo for ${title}`}
          accessibilityState={{ disabled: photo.phase === "loading", busy: photo.phase === "loading" }}
          aria-busy={photo.phase === "loading"} disabled={Platform.OS !== "web" && photo.phase === "loading"}
          onPress={retry}>
          <Text style={styles.gridPhotoRetryText}>{photo.phase === "loading" ? "Retrying photo…" : "Retry photo"}</Text>
        </Pressable>
      )}
    </>
  );
}

export function ProductGrid({
  products,
  photoFirst: requestedPhotoFirst = false,
  photoWall = false,
  photoCaptionExcerpt,
  onPressProduct,
  focusIdPrefix,
  onOpenFocus,
  canHoldPhoto,
  onHoldPhoto,
  photoOrganizerActions = false,
  canDoubleTapPhoto,
  onDoubleTapPhoto,
  onImpression,
  seenImpressionsRef,
  renderItemAction,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  emptyActionNativeID,
  onEmptyAction,
  emptyCheckLabel,
  emptyCheckRef,
  onEmptyCheck,
}: ProductGridProps) {
  const photoFirst = requestedPhotoFirst || TAGGED_PHOTO_COMPOSER;
  const consumedHold = useRef<string | null>(null);
  const recentTouch = useRef<PhotoGridContact | null>(null);
  const listensForQuickTouch = Platform.OS === "web" && Boolean(onDoubleTapPhoto);
  useEffect(() => {
    if (!listensForQuickTouch) return;
    const begin = (event: TouchEvent) => {
      const node = event.target instanceof Element ? event.target.closest('[role="button"][id]') : null;
      recentTouch.current = node && event.touches.length === 1 ? { controlId: node.id, beganAt: Date.now() } : null;
    };
    const clearTouch = () => { recentTouch.current = null; };
    document.addEventListener("touchstart", begin, true);
    document.addEventListener("touchcancel", clearTouch, true);
    return () => {
      document.removeEventListener("touchstart", begin, true);
      document.removeEventListener("touchcancel", clearTouch, true);
    };
  }, [listensForQuickTouch]);
  const pendingTap = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const receiptTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interactionEpoch = useRef(0);
  const [likeReceipt, setLikeReceipt] = useState<{ id: string; accepted: boolean } | null>(null);
  const currentRows = useRef(products);
  useLayoutEffect(() => { currentRows.current = products; }, [products]);
  const cancelTap = useCallback(() => {
    if (pendingTap.current) clearTimeout(pendingTap.current.timer);
    pendingTap.current = null;
  }, []);
  useEffect(() => {
    if (!onDoubleTapPhoto) return;
    return subscribeAppForeground((active) => {
      if (active) return;
      recentTouch.current = null;
      cancelTap();
    });
  }, [cancelTap, Boolean(onDoubleTapPhoto)]);
  useFocusEffect(useCallback(() => () => {
    interactionEpoch.current += 1;
    recentTouch.current = null;
    cancelTap();
    if (receiptTimer.current) clearTimeout(receiptTimer.current);
    setLikeReceipt(null);
  }, [cancelTap]));
  // Dedupes impressions per mounted grid so scroll/re-render cycles don't spam analytics.
  const localImpressionsRef = useRef<Set<string>>(new Set());
  const impressedIdsRef = seenImpressionsRef ?? localImpressionsRef;
  const gridId = useId();
  const focusRef = useRef(false);
  const [routeFocused, setRouteFocused] = useState(false);
  const [foreground, setForeground] = useState(isAppForeground);

  useFocusEffect(useCallback(() => {
    focusRef.current = true;
    setRouteFocused(true);
    return () => {
      focusRef.current = false;
      setRouteFocused(false);
    };
  }, []));
  const tracksImpressions = !!onImpression;
  useEffect(() => {
    if (tracksImpressions) return subscribeAppForeground(setForeground);
  }, [tracksImpressions]);

  if (!products.length) {
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyDescription}>{emptyDescription}</Text>
        {!!emptyActionLabel && !!onEmptyAction && (
          <Pressable nativeID={emptyActionNativeID} accessibilityRole="button" style={styles.emptyActionButton} onPress={onEmptyAction}>
            <Text style={styles.emptyActionButtonText}>{emptyActionLabel}</Text>
          </Pressable>
        )}
        {emptyCheckLabel && onEmptyCheck && (
          <Pressable ref={emptyCheckRef} accessibilityRole="button" style={styles.emptyCheckButton} onPress={onEmptyCheck}>
            <Text style={styles.emptyCheckText}>{emptyCheckLabel}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <FlatList
      data={products}
      keyExtractor={(item) => item.id}
      key={photoWall ? "wall" : "cards"}
      numColumns={photoWall ? 3 : 2}
      scrollEnabled={false}
      columnWrapperStyle={photoWall ? styles.wallRow : styles.row}
      contentContainerStyle={styles.content}
      renderItem={({ item }) => {
        const imageUri = safeImageUri(item.image_url);
        const priceLabel = photoWall ? null : discoveryPriceLabel(item.price);
        const priceDescription = priceLabel ?? (photoFirst || photoWall ? null : missingListingPriceLabel);
        const brandLabel = item.brand?.trim() || (photoFirst ? null : "PENCHANT");
        const listingControlId = `${focusIdPrefix ?? gridId}-open-${item.id}`;
        const priceId = `${gridId}-price-${item.id}`;
        const excerptId = `${gridId}-story-${item.id}`;
        const excerpt = photoWall ? null : photoCaptionExcerpt?.(item);
        const openLabel = `Open ${item.title}`;
        const descriptions = [excerpt && excerptId, priceDescription && priceId].filter(Boolean).join(" ");
        const describedDetails = Platform.OS === "web" && descriptions ? { "aria-describedby": descriptions } : {};
        const openWithDetails = Platform.OS === "web" ? openLabel : [
          openLabel, excerpt && `Caption: ${excerpt}`, priceLabel ? `price ${priceLabel}` : priceDescription,
        ].filter(Boolean).join(", ");
        const policy = listingMediaPolicy(item.moderation);
        const coveredPhoto = !!imageUri && policy === "covered";
        const retryPublic = !!imageUri && policy === "visible" && !isPrivateStagingListingPhoto(imageUri);
        const buildPhoto = (media: PhotoControls) => imageUri && !(retryPublic && media.phase === "failed") ? (
          <ModeratedProductImage
            key={media.attempt}
            uri={imageUri}
            publicCachePolicy={media.attempt ? "reload" : undefined}
            onError={retryPublic ? media.onError : undefined}
            onLoad={retryPublic ? media.onLoad : undefined}
            style={styles.image}
            moderation={item.moderation}
            productId={item.id}
            sellerId={item.user_id}
          />
        ) : (
          <View style={[styles.image, styles.imagePlaceholder]}>
            {!photoWall && <Text accessibilityLiveRegion="polite" style={styles.imagePlaceholderText}>
              {!imageUri ? "No Image" : media.attempt >= 2 ? "This photo is unavailable." : "Couldn’t load this photo."}
            </Text>}
          </View>
        );

        const handleSeen = onImpression && routeFocused && foreground ? () => {
          if (!focusRef.current || !isAppForeground() || impressedIdsRef.current.has(item.id)) return;
          impressedIdsRef.current.add(item.id);
          onImpression(item);
        } : undefined;

        return (
          <ProductGridCell id={item.id} onSeen={handleSeen} wall={photoWall}>
            <GridPhotoAttempt key={JSON.stringify([item.id, imageUri, policy])} enabled={retryPublic} title={item.title}>
              {(media) => {
                const photo = buildPhoto(media);
                const holdEnabled = Boolean(onHoldPhoto && canHoldPhoto?.(item) &&
                  media.phase !== "failed" && relatedPhotoPreview(item));
                const doubleTapEnabled = Boolean(onDoubleTapPhoto && canDoubleTapPhoto?.(item) &&
                  media.phase !== "failed" && relatedPhotoPreview(item));
                const organizerAction = photoOrganizerActions && holdEnabled;
                const openOrganizerWithoutTouch = () => {
                  if (!organizerAction || !focusRef.current ||
                      !currentRows.current.some((row) => row.id === item.id)) return;
                  consumedHold.current = null;
                  recentTouch.current = null;
                  cancelTap();
                  onHoldPhoto?.(item);
                };
                const onOrganizerKey: NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]> = (event) => {
                  // Pressable forwards a React DOM keyboard event on web only.
                  const key = event.nativeEvent as Partial<Pick<KeyboardEvent,
                    "key" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey" | "repeat">>;
                  if (event.defaultPrevented || key.repeat || key.ctrlKey || key.altKey || key.metaKey ||
                      !((key.shiftKey && key.key === "F10") || key.key === "ContextMenu")) return;
                  event.preventDefault();
                  event.stopPropagation();
                  openOrganizerWithoutTouch();
                };
                const webOrganizerActions = organizerAction && Platform.OS === "web"
                  ? { "aria-keyshortcuts": "Shift+F10", onKeyDown: onOrganizerKey } : {};
                return <>
                  {coveredPhoto && photo}
                  <Pressable
                    ref={media.openRef}
                    accessibilityRole="button"
                    accessibilityLabel={openWithDetails}
                    testID={doubleTapEnabled ? "discover-double-tap-photo" : undefined}
                    {...describedDetails}
                    {...webOrganizerActions}
                    accessibilityActions={organizerAction && Platform.OS !== "web"
                      ? [{ name: "organizePhoto", label: "Organize photo" }] : undefined}
                    onAccessibilityAction={organizerAction && Platform.OS !== "web" ? (event) => {
                      if (event.nativeEvent.actionName === "organizePhoto") openOrganizerWithoutTouch();
                    } : undefined}
                    nativeID={onOpenFocus || onDoubleTapPhoto ? listingControlId : undefined}
                    onPressIn={holdEnabled || doubleTapEnabled ? (event) => {
                      consumedHold.current = null;
                      if (Platform.OS === "web" || !doubleTapEnabled) return;
                      if (pendingTap.current && pendingTap.current.id !== item.id) cancelTap();
                      recentTouch.current = nativePhotoGridContact(listingControlId, event.nativeEvent.touches?.length, Date.now());
                    } : undefined}
                    onTouchCancel={doubleTapEnabled && Platform.OS !== "web" ? () => {
                      recentTouch.current = null;
                      cancelTap();
                    } : undefined}
                    onLongPress={holdEnabled ? (event) => {
                      consumedHold.current = item.id;
                      recentTouch.current = null;
                      cancelTap();
                      const originalType = (event.nativeEvent as { type?: string }).type;
                      const source = Platform.OS === "web" && originalType === "touchstart" && event.nativeEvent.touches?.length === 1
                        ? event.nativeEvent.touches[0] : undefined;
                      onHoldPhoto?.(item, source ? {
                        identifier: source.identifier,
                        x: source.pageX - window.scrollX,
                        y: source.pageY - window.scrollY,
                      } : undefined);
                    } : undefined}
                    accessibilityHint={[
                      doubleTapEnabled && "Double-tap to like this photo.",
                      holdEnabled && (organizerAction && Platform.OS === "web"
                        ? "Touch and hold, or press Shift+F10, to organize this photo."
                        : "Touch and hold to organize this photo."),
                    ].filter(Boolean).join(" ") || undefined}
                    onPress={(event) => {
                      if (holdEnabled && consumedHold.current === item.id) { consumedHold.current = null; return; }
                      const activator = event.target;
                      const open = () => {
                        if (!currentRows.current.some((row) => row.id === item.id)) return;
                        onOpenFocus?.(activator, listingControlId);
                        onPressProduct(item);
                      };
                      const touch = recentTouch.current;
                      recentTouch.current = null;
                      const clicks = (event.nativeEvent as { detail?: number }).detail;
                      const isQuickTouch = doubleTapEnabled && isQuickPhotoGridTouch(touch, listingControlId, Date.now(),
                        Platform.OS === "web" ? clicks : undefined);
                      if (!isQuickTouch) { cancelTap(); open(); return; }
                      if (pendingTap.current?.id === item.id) {
                        cancelTap();
                        const epoch = interactionEpoch.current;
                        void onDoubleTapPhoto?.(item).then((accepted) => {
                          if (interactionEpoch.current !== epoch || !currentRows.current.some((row) => row.id === item.id)) return;
                          if (receiptTimer.current) clearTimeout(receiptTimer.current);
                          setLikeReceipt({ id: item.id, accepted });
                          receiptTimer.current = setTimeout(() => setLikeReceipt(null), 1500);
                        });
                        return;
                      }
                      cancelTap();
                      pendingTap.current = { id: item.id, timer: setTimeout(() => { pendingTap.current = null; if (isAppForeground()) open(); }, 280) };
                    }}
                  >
                    {!coveredPhoto && photo}
                    {likeReceipt?.id === item.id && <View pointerEvents="none" style={styles.photoLikeReceipt}>
                      <Text accessibilityLiveRegion="polite" style={styles.photoLikeText}>
                        {likeReceipt.accepted ? "♥ Liked" : "Like not confirmed"}
                      </Text>
                    </View>}
                    {!photoWall && <View style={styles.meta}>
                      {brandLabel && <Text style={styles.brand} numberOfLines={1}>{brandLabel}</Text>}
                      <Text style={styles.title} numberOfLines={2}>
                        {item.title}
                      </Text>
                      {excerpt && <Text nativeID={excerptId} style={styles.captionExcerpt} numberOfLines={2}>{excerpt}</Text>}
                      {priceDescription && <Text nativeID={priceId} style={[styles.price, !priceLabel && styles.missingPrice]}>
                        {priceDescription}
                      </Text>}
                    </View>}
                  </Pressable>
                </>;
              }}
            </GridPhotoAttempt>
            {renderItemAction?.(item)}
          </ProductGridCell>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  photoLikeReceipt: { position: "absolute", bottom: 5, left: 5, right: 5, borderRadius: 8,
    paddingVertical: 4, backgroundColor: "#152b21", zIndex: 1 },
  photoLikeText: { color: "#fff", textAlign: "center", fontSize: 12, fontWeight: "700" },
  content: { paddingBottom: 24 },
  row: { gap: 12 },
  wallRow: { gap: 0 },
  wallCell: { width: "33.3333%", padding: 1, overflow: "hidden" },
  card: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: 12,
  },
  image: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#f3f3f3",
  },
  imagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  imagePlaceholderText: {
    color: "#777",
    fontSize: 12,
    fontWeight: "600",
  },
  gridPhotoRetry: { minHeight: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 10 },
  gridPhotoRetryText: { color: "#07599b", fontWeight: "700", fontSize: 12 },
  meta: {
    padding: 10,
    gap: 4,
  },
  brand: {
    fontSize: 11,
    fontWeight: "700",
    color: "#888",
    textTransform: "uppercase",
  },
  title: {
    fontSize: 13,
    color: "#111",
    fontWeight: "600",
    minHeight: 32,
  },
  captionExcerpt: { color: "#515151", fontSize: 12, lineHeight: 16, marginTop: 4 },
  price: {
    fontSize: 13,
    color: "#111",
    fontWeight: "800",
  },
  missingPrice: { color: "#555", fontWeight: "500" },
  emptyCard: {
    borderWidth: 1,
    borderColor: "#ececec",
    borderRadius: 14,
    padding: 20,
    backgroundColor: "#fafafa",
    alignItems: "center",
    gap: 8,
  },
  emptyCheckButton: { minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  emptyCheckText: { color: "#07599b", fontWeight: "700", textAlign: "center" },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#111",
  },
  emptyDescription: {
    fontSize: 14,
    color: "#666",
    textAlign: "center",
    lineHeight: 20,
  },
  emptyActionButton: {
    marginTop: 8,
    minHeight: 44,
    minWidth: 44,
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  emptyActionButtonText: {
    textAlign: "center",
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
});
