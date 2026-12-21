import { photoOrganizerAccessibility } from "../lib/photoOrganizerAccessibility";
import type { CollectionTouch } from "../lib/privateCollectionDrop";
import { BOOKMARK_UNCONFIRMED } from "../lib/bookmarkReceipt";
import { feedPhotoAttempt, feedPhotoCachePolicy, feedPhotoScope, type FeedPhotoRetry } from "../lib/feedPhotoRetry";
import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { PHOTO_POST_CAPTION_ENABLED, publicPhotoPostCaption } from "../lib/photoPostCaption";
import { discoveryPriceLabel } from "../lib/discoveryPricePresentation";
import { avatarImageUrl } from "../lib/avatarImageUrl";
import { Ionicons } from "@expo/vector-icons";
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { Product, SellerProfile } from "../hooks/ProductsContext";
import type { FeedPhotoTap } from "../hooks/use-feed-photo-tap";
import { useListingStoreLaunch } from "../hooks/use-listing-store-launch";
import { trackEvent } from "../lib/analytics";
import { resolveStoreLink } from "../lib/storeLink";
import { ModeratedProductImage } from "./ModeratedProductImage";
import { PhotoRetryNotice } from "./PhotoRetryNotice";
import { ReportProductModal } from "./ReportProductModal";

type OptionKeyEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]>>[0];

export type ProductFeedCardProps = {
  product: Product;
  sellerProfile?: SellerProfile;
  viewerId?: string | null;
  isLiked: boolean;
  isSaved: boolean;
  isLikePending: boolean;
  isSavePending: boolean;
  canChangeLike: boolean;
  canChangeSave: boolean;
  canReport: boolean;
  onLikePress: () => Promise<string | null>;
  photoTap?: FeedPhotoTap;
  onLikePhoto?: () => Promise<boolean>;
  onSavePress: () => Promise<string | null>;
  onSellerPress?: () => void;
  detailFocusId?: string;
  onProductPress: (activator: unknown, returnId?: string) => void;
  independentCollection?: boolean;
  onOrganizeSavedPhoto?: (activator: unknown, returnId?: string, touch?: CollectionTouch) => void;
};

export function safeImageUri(uri?: string | null): string | null {
  const u = (uri ?? "").trim();
  if (!u) return null;
  try {
    return encodeURI(u);
  } catch {
    return u;
  }
}

export function ProductFeedCard({
  product,
  sellerProfile,
  viewerId,
  isLiked,
  isSaved,
  isLikePending,
  isSavePending,
  canChangeLike,
  canChangeSave,
  canReport,
  onLikePress,
  photoTap,
  onLikePhoto,
  onSavePress,
  onSellerPress,
  detailFocusId,
  onProductPress,
  independentCollection = false,
  onOrganizeSavedPhoto,
}: ProductFeedCardProps) {
  const [failedPhotoKey, setFailedPhotoKey] = useState<string | null>(null);
  const [photoRetry, setPhotoRetry] = useState<FeedPhotoRetry | null>(null);
  const [retryingPhotoKey, setRetryingPhotoKey] = useState<string | null>(null);
  const [reactionMessage, setReactionMessage] = useState<string | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const optionsId = useId();
  const moreId = detailFocusId && `${detailFocusId}-more`;
  const photoDetailsId = detailFocusId && `${detailFocusId}-photo`;
  const titleDetailsId = detailFocusId && `${detailFocusId}-title`;
  const optionsTrigger = useRef<React.ComponentRef<typeof Pressable>>(null);
  const optionKeyboardProps = Platform.OS === "web" ? {
    onKeyDown: (event: OptionKeyEvent) => {
      const key = "key" in event ? event.key : event.nativeEvent.key;
      if (!showOptions || key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setShowOptions(false);
      optionsTrigger.current?.focus();
    },
  } : {};
  const closeReport = () => {
    setShowReport(false);
    if (Platform.OS === "web") {
      // Wait for the modal's focus handling to finish before restoring focus
      // to the disclosure; the original Report button is no longer mounted.
      requestAnimationFrame(() => optionsTrigger.current?.focus());
    }
  };
  const runReaction = async (handler: () => Promise<string | null>) => {
    setReactionMessage(null);
    const feedback = await handler();
    if (feedback) setReactionMessage(feedback);
  };

  const rawImageUri = safeImageUri(product.image_url);
  const mediaVisibility = listingMediaPolicy(product.moderation);
  const photoScope = feedPhotoScope(product.id, rawImageUri, mediaVisibility);
  const photoAttempt = feedPhotoAttempt(photoScope, photoRetry);
  const imageKey = (attempt: number) => JSON.stringify([photoScope, attempt]);
  const photoKey = imageKey(photoAttempt);
  const activePhotoKey = useRef(photoKey);
  useLayoutEffect(() => {
    activePhotoKey.current = photoKey;
    setPhotoRetry((current) => current && current.scope !== photoScope ? null : current);
  }, [photoKey, photoScope]);
  const imageError = rawImageUri !== null && failedPhotoKey === photoKey;
  const coveredPhoto = rawImageUri !== null && !imageError && mediaVisibility === "covered";
  const heldPhoto = useRef(false);
  const canHoldToOrganize = Boolean(onOrganizeSavedPhoto && !imageError && relatedPhotoPreview(product));
  const photoControlId = photoDetailsId ?? `feed-photo-${product.id}`;
  const canDoubleTap = Boolean(photoTap && onLikePhoto && !imageError && relatedPhotoPreview(product));
  const retryInProgress = mediaVisibility === "visible" && retryingPhotoKey === photoKey && !imageError;
  const finishPhotoRetry = () => setRetryingPhotoKey((current) => current === photoKey ? null : current);
  const retryPhoto = () => {
    const next = photoAttempt + 1;
    // A covered photo still requires disclosure. Don't show a retry spinner
    // for a request that has not started.
    if (mediaVisibility === "visible") setRetryingPhotoKey(imageKey(next));
    setPhotoRetry({ scope: photoScope, attempt: next });
  };
  const photo = rawImageUri && !imageError ? (
    <ModeratedProductImage
      key={photoKey}
      uri={rawImageUri}
      publicCachePolicy={feedPhotoCachePolicy(rawImageUri, mediaVisibility, photoAttempt)}
      style={styles.productImage}
      moderation={product.moderation}
      productId={product.id}
      sellerId={product.user_id}
      onLoad={finishPhotoRetry}
      onError={() => {
        if (activePhotoKey.current !== photoKey) return;
        setFailedPhotoKey(photoKey);
        finishPhotoRetry();
      }}
    />
  ) : (
    <View style={styles.imagePlaceholder}>
      <Ionicons name="image-outline" size={44} color="#b0b0b8" accessible={false} aria-hidden />
      <Text style={styles.imagePlaceholderText}>PENCHANT</Text>
      <Text accessibilityLiveRegion="polite" style={styles.imagePlaceholderSubtext}>
        {imageError ? "Couldn’t load this photo" : "No photo available"}
      </Text>
    </View>
  );
  const creatorDisplayName = sellerProfile?.display_name?.trim();
  const sellerName = creatorDisplayName || (product.user_id ? "Creator" : "Catalog listing");
  const sellerAvatarUri = avatarImageUrl(sellerProfile?.avatar_url);
  const storeLink = resolveStoreLink(product.url);
  const priceLabel = discoveryPriceLabel(product.price);
  // Feed is a public-facing view even for the author. Preview only a story
  // attached to an approved, visible photo, never a pending or covered one.
  const captionPreview = PHOTO_POST_CAPTION_ENABLED
    ? publicPhotoPostCaption(product)?.replace(/\s+/g, " ") : undefined;
  const priceId = useId();
  const titleLabel = `View ${product.title}`;
  const describedPrice = Platform.OS === "web" && priceLabel ? { "aria-describedby": priceId } : {};
  const titleWithPrice = Platform.OS !== "web" && priceLabel ? `${titleLabel}, price ${priceLabel}` : titleLabel;
  const canOpenSeller = Boolean(product.user_id && onSellerPress);
  const pendingSaveLabel = isSavePending ? "Updating Saved" : null;

  const { openStore, storeLaunchFailed } = useListingStoreLaunch(product.id, storeLink, viewerId, () => {
    if (!viewerId) return; // Guests keep the external link, without attribution.
    void trackEvent({
      eventType: "shop_click",
      expectedViewerId: viewerId,
      productId: product.id,
      sellerId: product.user_id ?? null,
      category: product.category ?? null,
      metadata: { source: "feed" },
    });
  });

  const domainLabel = storeLink?.host ?? "";

  const sellerIdentity = (
    <>
      {sellerAvatarUri ? (
        <Image
          source={{ uri: sellerAvatarUri }}
          style={styles.avatarImage}
        />
      ) : (
        <View style={styles.avatarFallback}>
          <Ionicons name="person" size={16} color="#8e8e93" />
        </View>
      )}

      <View style={styles.sellerMeta}>
        <Text style={styles.sellerName} numberOfLines={1}>
          {sellerName}
        </Text>
        {!!product.category && (
          <Text style={styles.sellerSubtitle} numberOfLines={1}>
            {product.category}
          </Text>
        )}
      </View>
    </>
  );

  return (
    <View style={styles.card} testID={`feed-listing-${product.id}`}>
      {/* 1. Seller Header */}
      <View style={styles.header}>
        {canOpenSeller ? (
          <Pressable style={styles.sellerRow} accessibilityRole="button"
            accessibilityLabel={creatorDisplayName ? `View ${creatorDisplayName}'s profile` : "View creator profile"}
            onPress={onSellerPress}>
            {sellerIdentity}
          </Pressable>
        ) : (
          <View style={styles.sellerRow}>{sellerIdentity}</View>
        )}

        <Pressable
          ref={optionsTrigger}
          nativeID={moreId}
          style={styles.moreButton}
          accessibilityRole="button"
          accessibilityLabel={`More options for ${product.title}`}
          accessibilityState={{ expanded: showOptions }}
          aria-expanded={showOptions}
          aria-controls={Platform.OS === "web" && showOptions ? optionsId : undefined}
          {...optionKeyboardProps}
          onPress={() => setShowOptions((expanded) => !expanded)}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color="#52525b" />
        </Pressable>
      </View>

      {showOptions && (
        <View nativeID={optionsId} style={styles.options}>
          <Pressable
            accessibilityRole="button"
            style={styles.option}
            {...optionKeyboardProps}
            onPress={(event) => { setShowOptions(false); onProductPress(event.target, moreId); }}
          >
            <Text style={styles.optionLabel}>View listing details</Text>
          </Pressable>
          {storeLink && (
            <Pressable
              style={styles.sourceOption}
              accessibilityRole="button"
              accessibilityLabel={`Open external product page on ${domainLabel}`}
              {...optionKeyboardProps}
              onPress={openStore}
            >
              <View style={styles.sourceCopy}>
                <Text style={styles.optionLabel}>Where to find it</Text>
                <Text style={styles.sourceDestination} numberOfLines={1}>{domainLabel}</Text>
              </View>
              <Ionicons name="open-outline" size={12} color="#111111" />
            </Pressable>
          )}
          {canReport && (
            <Pressable
              accessibilityRole="button"
              style={styles.option}
              {...optionKeyboardProps}
              onPress={() => { setShowOptions(false); setShowReport(true); }}
            >
              <Text style={styles.optionReport}>Report listing</Text>
            </Pressable>
          )}
        </View>
      )}

      {/* 2. Product Image */}
      <View style={styles.imageContainer}>
        {/* Keep disclosure separate from navigation. The title still opens details. */}
        {coveredPhoto ? photo : (
          <Pressable
            nativeID={canDoubleTap ? photoControlId : photoDetailsId}
            {...(canDoubleTap && Platform.OS === "web" ? { dataSet: { feedPhotoTap: "1" } } : {})}
            testID={canDoubleTap ? "feed-double-tap-photo" : undefined}
            {...photoOrganizerAccessibility(canHoldToOrganize && independentCollection ? (activator) => {
              heldPhoto.current = false;
              photoTap?.clear();
              onOrganizeSavedPhoto?.(activator, photoDetailsId);
            } : undefined)}
            onPressIn={canHoldToOrganize || canDoubleTap ? (event) => {
              heldPhoto.current = false;
              if (canDoubleTap) photoTap?.begin(photoControlId, event);
            } : undefined}
            onLongPress={canHoldToOrganize ? (event) => {
              heldPhoto.current = true;
              photoTap?.clear();
              const originalType = (event.nativeEvent as { type?: string }).type;
              const source = Platform.OS === "web" && originalType === "touchstart" && event.nativeEvent.touches?.length === 1
                ? event.nativeEvent.touches[0] : undefined;
              onOrganizeSavedPhoto?.(event.target, photoDetailsId, source ? {
                identifier: source.identifier,
                x: source.pageX - window.scrollX,
                y: source.pageY - window.scrollY,
              } : undefined);
            } : undefined}
            onPress={(event) => {
              if (canHoldToOrganize && heldPhoto.current) { heldPhoto.current = false; return; }
              const origin = event.target;
              const open = () => onProductPress(origin, photoDetailsId);
              if (canDoubleTap && photoTap && onLikePhoto) {
                photoTap.press(photoControlId, event, open, () => void runReaction(async () =>
                  await onLikePhoto() ? "♥ Liked" : "Like not confirmed"));
              } else {
                photoTap?.clear();
                open();
              }
            }}
            accessibilityHint={[
              canDoubleTap && "Double-tap to like this photo.",
              canHoldToOrganize && (independentCollection ? (Platform.OS === "web"
                ? "Touch and hold, or press Shift+F10, to organize this photo."
                : "Touch and hold to organize this photo.") : "Touch and hold to organize this saved photo."),
            ].filter(Boolean).join(" ") || undefined}
            style={styles.imageDetails}
            accessibilityRole="button"
            accessibilityLabel={`View details for ${product.title}`}
          >
            {photo}
          </Pressable>
        )}
        <PhotoRetryNotice retrying={retryInProgress} />
        {imageError && (
          <Pressable
            accessibilityRole="button"
            style={styles.photoRetry}
            onPress={retryPhoto}
          >
            <Text style={styles.photoRetryText}>Retry image</Text>
          </Pressable>
        )}
      </View>

      {/* 3. Action Row */}
      <View style={styles.actionRow}>
        <View style={styles.leftActions}>
          <Pressable
            style={[styles.actionBtn, (isLikePending || !canChangeLike) && styles.actionDisabled]}
            disabled={isLikePending || !canChangeLike}
            accessibilityRole="button"
            accessibilityLabel={!canChangeLike ? "Like status unavailable" : isLiked ? "Unlike product" : "Like product"}
            accessibilityState={{ disabled: isLikePending || !canChangeLike, selected: canChangeLike ? isLiked : undefined }}
            onPress={() => void runReaction(onLikePress)}
          >
            <Ionicons
              name={isLiked ? "heart" : "heart-outline"}
              size={24}
              color={isLiked ? "#ff2d55" : "#111111"}
            />
          </Pressable>

          <Pressable
            style={[styles.actionBtn, (isSavePending || !canChangeSave) && styles.actionDisabled]}
            disabled={isSavePending || !canChangeSave}
            accessibilityRole="button"
            accessibilityLabel={pendingSaveLabel ?? (!canChangeSave ? "Save status unavailable" : isSaved ? "Remove from saved" : "Save product")}
            accessibilityState={{ disabled: isSavePending || !canChangeSave, busy: isSavePending, selected: !isSavePending && canChangeSave ? isSaved : undefined }}
            aria-busy={isSavePending}
            onPress={() => void runReaction(onSavePress)}
          >
            {pendingSaveLabel ? <ActivityIndicator size="small" color="#555" accessible={false} /> : (
              <Ionicons name={isSaved ? "bookmark" : "bookmark-outline"} size={23} color="#111111" />
            )}
          </Pressable>

        </View>


      </View>

      {pendingSaveLabel && (
        <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.saveStatus}>
          {pendingSaveLabel}…
        </Text>
      )}
      {reactionMessage && (reactionMessage !== BOOKMARK_UNCONFIRMED || !canChangeSave) && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.storeError}>
          {reactionMessage}
        </Text>
      )}
      {/* 4. Product Information */}
      <View style={styles.productInfo}>
        <Pressable
          nativeID={titleDetailsId}
          onPress={(event) => onProductPress(event.target, titleDetailsId)}
          style={styles.detailsPressable}
          accessibilityRole="button"
          accessibilityLabel={titleWithPrice}
          {...describedPrice}
        >
          <View style={styles.titlePriceRow}>
            <Text style={styles.productTitle} numberOfLines={2}>
              {product.title}
            </Text>
            {priceLabel && <Text nativeID={priceId} style={styles.productPrice}>{priceLabel}</Text>}
          </View>

          <View style={styles.metaRow}>
            {!!product.brand && (
              <Text style={styles.brandText}>
                {product.brand.toUpperCase()}
              </Text>
            )}
            {!!product.category && (
              <Text style={styles.categoryBadge}>
                {product.category}
              </Text>
            )}
          </View>
        </Pressable>
        {captionPreview && <Text style={styles.captionPreview} numberOfLines={2}>{captionPreview}</Text>}

      </View>
      {storeLaunchFailed && (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.storeError}>
          Couldn’t open the store link. Try again.
        </Text>
      )}
      {canReport && showReport && (
        <ReportProductModal visible productId={product.id} onClose={closeReport} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f2",
    marginBottom: 8,
    width: "100%",
    maxWidth: 580,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  sellerRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatarImage: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#e8e8ed",
  },
  avatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#f2f2f4",
    alignItems: "center",
    justifyContent: "center",
  },
  sellerMeta: {
    flex: 1,
    justifyContent: "center",
  },
  sellerName: {
    fontSize: 13.5,
    fontWeight: "600",
    color: "#111111",
    letterSpacing: -0.2,
  },
  sellerSubtitle: {
    fontSize: 11.5,
    color: "#8e8e93",
    marginTop: 1,
    textTransform: "capitalize",
  },
  options: { paddingHorizontal: 16, paddingBottom: 10 },
  option: { minHeight: 44, justifyContent: "center" },
  optionLabel: { fontWeight: "700", color: "#18181b" },
  optionReport: { fontWeight: "700", color: "#9d1b2f" },
  moreButton: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 8,
  },
  imageContainer: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#f7f7f8",
    overflow: "hidden",
  },
  imageDetails: { flex: 1 },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imagePlaceholder: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f6f6f8",
    gap: 4,
  },
  imagePlaceholderText: {
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 2,
    color: "#8e8e93",
    marginTop: 6,
  },
  photoRetry: { minHeight: 44, justifyContent: "center", alignItems: "center", backgroundColor: "#f6f6f8", paddingHorizontal: 10 },
  photoRetryText: { color: "#07599b", fontWeight: "700" },
  imagePlaceholderSubtext: {
    fontSize: 12,
    color: "#aeaeb2",
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  leftActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  actionBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
  },
  actionDisabled: {
    opacity: 0.45,
  },
  sourceOption: { minHeight: 44, minWidth: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  sourceCopy: { flexShrink: 1, minWidth: 0 },
  sourceDestination: { color: "#52525b", fontSize: 12 },
  saveStatus: { color: "#52525b", fontSize: 13, marginHorizontal: 14, marginTop: 8 },
  storeError: { color: "#a62222", fontSize: 13, marginHorizontal: 14, marginTop: 8 },
  captionPreview: { fontSize: 14, lineHeight: 20, marginTop: 4, color: "#34343b" },
  productInfo: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
  },
  detailsPressable: {
    gap: 6,
  },
  titlePriceRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "flex-start",
    columnGap: 12,
    rowGap: 4,
  },
  productTitle: {
    flexBasis: 144,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 16,
    fontWeight: "700",
    color: "#18181b",
    lineHeight: 20,
    letterSpacing: -0.2,
  },
  productPrice: {
    // A longer seller-supplied price needs its own line on compact cards.
    // Keeping it bounded preserves the whole title and the full price label.
    maxWidth: "100%",
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "500",
    color: "#52525b",
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  brandText: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: "#71717a",
  },
  categoryBadge: {
    fontSize: 11,
    color: "#a1a1aa",
    textTransform: "capitalize",
  },
});
