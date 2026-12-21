import { PAGED_DISCOVERY_WALL, usePagedDiscoveryPhoto } from "../hooks/usePagedDiscoveryPhoto";
import { BOOKMARK_UNCONFIRMED } from "../lib/bookmarkReceipt";
import { PHOTO_POST_CAPTION_ENABLED, photoPostCaption, publicPhotoPostCaption } from "../lib/photoPostCaption";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReactionReadNotice } from "../components/ReactionReadNotice";
import { discoveryPriceLabel } from "../lib/discoveryPricePresentation";
import { authorPhotoReviewNotice, listingMediaPolicy } from "../lib/listingMediaPolicy";
import { listingSignInHref } from "../lib/listingSignInReturn";
import { stagingCatalogRequiresSignIn } from "../lib/stagingEnvironment";
// app/[id].tsx
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo } from "react";
import {
  ActivityIndicator,
  Platform,
  Share,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
} from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useProducts } from "../hooks/ProductsContext";
import { useOlderPublicPhoto } from "../hooks/useOlderPublicPhoto";
import { trackEvent } from "../lib/analytics";
import { recentlyViewed } from "../lib/recentlyViewed";
import { createForegroundDuration } from "../lib/foregroundDuration";
import { subscribeAppForeground } from "../hooks/foregroundVisibility";
import { publicDiscoveryDisplaysPost, resolveListingDepartment } from "../constants/categories";
import { relatedListings, relatedPhotoPreview, relatedPhotoStory } from "../lib/relatedListings";
import { resolveStoreLink } from "../lib/storeLink";
import { useListingStoreLaunch } from "../hooks/use-listing-store-launch";
import { ownsListing } from "../lib/listingDraft";
import { ModeratedProductImage } from "../components/ModeratedProductImage";
import { PostPhotoFrame } from "../components/PostPhotoFrame";
import { ReportProductModal } from "../components/ReportProductModal";
import { SharePublicPost } from "../components/SharePublicPost";
import { SavedPhotoDetailOrganizer } from "../components/SavedPhotoDetailOrganizer";
import { SellerListingStatus } from "../components/SellerListingStatus";
import { useBrowseCatalogRetry } from "../hooks/use-browse-catalog-retry";
import { useListingReturnFocus } from "../hooks/use-listing-return-focus";
import { useLedgerEntry } from "../hooks/LedgerEntryContext";
import { useSellerBlocks } from "../hooks/SellerBlocksContext";
import { requestSearchEntryFocus } from "../lib/searchEntryFocus";
import { finishPublicPhotoAttempt, type PublicPhotoAttempt } from "../lib/publicPhotoAttempt";
import { usePublicPhotoDeadline } from "../hooks/use-public-photo-deadline";
import { TAGGED_PHOTO_COMPOSER } from "../lib/taggedComposerMode";
import { TaggedProductDetails } from "../components/TaggedProductDetails";
import { validCatalogTagId } from "../lib/taggedProductLabel";
import { exactTaggedPhotos } from "../lib/taggedPhotoCollection";
import { requestGalleryPhotoFocus, takeGalleryPhotoFocus } from "../lib/galleryPhotoFocus";

export default function ProductDetailsScreen() {
  const router = useRouter();
  const storeDestinationId = React.useId();
  const detailFocusPrefix = React.useId();
  const { id, galleryTag, galleryOrigin, fromDiscover } =
    useLocalSearchParams<{ id: string; galleryTag?: string; galleryOrigin?: string; fromDiscover?: string }>();
  const { user } = useAuth();
  const ledger = useLedgerEntry();
  const reportPhotoReadFailure = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const reportSourceFailure = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const { status: blocksStatus, canShowSeller } = useSellerBlocks();
  const {
    products,
    withheldCatalogProductIds,
    sellerProfiles,
    likedIds,
    savedIds,
    isLikePending,
    isSavePending,
    toggleLike,
    toggleSave,
    likesReadStatus,
    savedReadStatus,
    loading: productsLoading,
    error: catalogError,
    catalogErrorCode,
    refresh,
  } = useProducts();
  const catalogProduct = useMemo(() => products.find((photo) => photo.id === String(id)), [products, id]);
  const discoveryDetail = PAGED_DISCOVERY_WALL && fromDiscover === "1";
  const canReadOlder = !catalogProduct && !withheldCatalogProductIds.has(String(id)) &&
    !productsLoading && !catalogError;
  const [pagedRetry, retryPaged] = React.useReducer((count:number) => count + 1, 0);
  const signedInPhoto = usePagedDiscoveryPhoto(id, user?.id,
    discoveryDetail && canReadOlder && blocksStatus === "ready", pagedRetry);
  const publicPhoto = useOlderPublicPhoto(id, !discoveryDetail && canReadOlder &&
    (blocksStatus === "ready" || blocksStatus === "signed_out"), user?.id);
  const directPhoto = discoveryDetail ? signedInPhoto : publicPhoto;
  const foundPhoto = catalogProduct ?? (directPhoto.status === "ready" && canShowSeller(directPhoto.product.user_id)
    ? directPhoto.product : undefined);
  // A direct URL must respect the same approval rule as browsing. The author
  // can still open their own pending photo; its existing media policy applies.
  const product = foundPhoto && ((user && foundPhoto.user_id === user.id) || publicDiscoveryDisplaysPost(foundPhoto))
    ? foundPhoto : undefined;
  const directLoading = directPhoto.status === "loading";
  const directError = directPhoto.status === "error";
  const retryInFlight = React.useRef<symbol | null>(null);
  const [retryingListing, setRetryingListing] = React.useState<{ key: string; token: symbol } | null>(null);
  const recoveryKey = JSON.stringify([user?.id, id]);
  const detailBackButton = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const detailRetryButton = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const detailTitle = React.useRef<React.ComponentRef<typeof Text>>(null);
  const missingPhotoAction = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryFocus = React.useRef<{ scope: string; source: HTMLElement } | null>(null);
  const reviewCheckButton = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const reviewRefresh = useBrowseCatalogRetry({
    loading: productsLoading, failed: Boolean(catalogError), refresh, scope: recoveryKey,
    primary: reviewCheckButton, fallback: detailBackButton, failureFallback: detailRetryButton,
  });
  const manuallyRetrying = retryingListing?.key === recoveryKey;

  React.useLayoutEffect(() => {
    const origin = retryFocus.current;
    if (!origin) return;
    if (origin.scope !== recoveryKey) {
      retryFocus.current = null;
      return;
    }
    if (productsLoading || manuallyRetrying || directLoading) return;
    retryFocus.current = null;
    const active = document.activeElement;
    if (active !== document.body && active !== origin.source) return;
    const target: unknown = catalogError || directError
      ? detailRetryButton.current : missingPhotoAction.current ?? detailTitle.current;
    if (target instanceof HTMLElement && target.getClientRects().length &&
        !target.closest('[aria-hidden="true"], [inert]')) target.focus({ preventScroll: true });
  }, [catalogError, directError, directLoading, manuallyRetrying, productsLoading, recoveryKey]);

  React.useLayoutEffect(() => {
    if (Platform.OS !== "web" || !manuallyRetrying) return;
    const cancel = () => { retryFocus.current = null; };
    document.addEventListener("keydown", cancel, true);
    document.addEventListener("pointerdown", cancel, true);
    return () => {
      document.removeEventListener("keydown", cancel, true);
      document.removeEventListener("pointerdown", cancel, true);
    };
  }, [manuallyRetrying, recoveryKey]);

  const retryListing = async (event: GestureResponderEvent) => {
    if (retryInFlight.current || productsLoading) return;
    const activator = event.target;
    const button = Platform.OS === "web" && activator instanceof HTMLElement
      ? activator.closest<HTMLElement>('[role="button"]') : null;
    retryFocus.current = button && document.activeElement === button
      ? { scope: recoveryKey, source: button } : null;
    const token = Symbol();
    retryInFlight.current = token;
    setRetryingListing({ key: recoveryKey, token });
    try {
      if (discoveryDetail && directError) retryPaged();
      else await refresh();
    } finally {
      if (retryInFlight.current === token) retryInFlight.current = null;
      setRetryingListing((current) => current?.token === token ? null : current);
    }
  };

  const [mutationMessage, setMutationMessage] = React.useState<{
    viewerId: string; listingId: string; message: string; unconfirmedSave?: boolean;
  } | null>(null);
  const sharingRef = React.useRef<{ scope: symbol } | null>(null);
  const [sharingRequest, setSharingRequest] = React.useState<{ scope: symbol } | null>(null);
  const [shareFeedback, setShareFeedback] = React.useState<{
    scope: symbol; listingId: string; href: string; kind: "copied" | "error";
  } | null>(null);

  const storeLink = resolveStoreLink(product?.url);
  const { openStore, storeLaunchFailed } = useListingStoreLaunch(product?.id, storeLink, user?.id, () => {
    if (!product || !user?.id) return; // Track only the viewer who initiated the handoff.
    void trackEvent({
      eventType: "shop_click",
      expectedViewerId: user.id,
      productId: product.id,
      sellerId: product.user_id ?? null,
      category: product.category ?? null,
      metadata: { source: "product_detail" },
    });
  });

  // Reusing the same account ID after signing out is still a new viewing context.
  const sourceScope = useMemo(() => Symbol(recoveryKey), [recoveryKey]);
  const sharingStore = sharingRequest?.scope === sourceScope;
  const sourceRead = React.useRef<{ scope: symbol; token: symbol } | null>(null);
  const sourceCheckControl = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const [checkedSource, setCheckedSource] = React.useState<{
    scope: symbol; previousHref: string | null; token: symbol;
  } | null>(null);
  const sourceCheck = useBrowseCatalogRetry({
    loading: productsLoading, failed: !!catalogError, refresh, scope: recoveryKey,
    primary: sourceCheckControl, successAction: sourceCheckControl,
    fallback: detailBackButton, failureFallback: detailRetryButton,
  });

  const categoryLabel = product?.category?.trim();
  const department = useMemo(() => resolveListingDepartment(categoryLabel), [categoryLabel]);
  const departmentFocusId = `${detailFocusPrefix}-department`;
  const brandFocusId = `${detailFocusPrefix}-brand`;
  const sellerFocusId = `${detailFocusPrefix}-seller`;
  const suggestions = useMemo(() => product && (blocksStatus === "ready" || blocksStatus === "signed_out")
    ? relatedListings(product, products) : [], [product, products, blocksStatus]);
  const browseMoreFocusId = `${detailFocusPrefix}-browse-more`;
  const canBrowseMore = useMemo(() => !!product && suggestions.length === 0 && !productsLoading && !catalogError &&
    (blocksStatus === "ready" || blocksStatus === "signed_out") &&
    products.some((other) => other.id !== product.id && relatedPhotoPreview(other)),
  [product, suggestions.length, productsLoading, catalogError, blocksStatus, products]);

  const viewerId = user?.id;
  const backFocusId = `${detailFocusPrefix}-back`;
  const rememberDetailFocus = useListingReturnFocus(JSON.stringify([viewerId, id]), 0, backFocusId);
  const viewedId = product?.id;
  // Confirm the mounted image's load, not just metadata availability.
  // Loading a title, a covered preview or a failed image is not a photo view.
  const eligibleHistoryPhoto = product ? relatedPhotoPreview(product) : null;
  const tagContext = useMemo(() => {
    if (!TAGGED_PHOTO_COMPOSER || !product || !eligibleHistoryPhoto || productsLoading || catalogError ||
        (blocksStatus !== "ready" && blocksStatus !== "signed_out") || !validCatalogTagId(galleryTag) ||
        product.catalog_product_id !== galleryTag || (galleryOrigin && !validCatalogTagId(galleryOrigin))) return null;
    const photos = exactTaggedPhotos(products, galleryTag, galleryOrigin).filter((candidate) =>
      Boolean(relatedPhotoPreview(candidate)) && canShowSeller(candidate.user_id));
    const index = photos.findIndex((candidate) => candidate.id === product.id);
    return index < 0 || photos.length < 2 ? null : {
      tag: galleryTag, position: index + 1, count: photos.length, previous: photos[index - 1], next: photos[index + 1],
    };
  }, [product, eligibleHistoryPhoto, productsLoading, catalogError, blocksStatus, galleryTag, galleryOrigin, products, canShowSeller]);
  const galleryFocusScope = tagContext ? JSON.stringify([viewerId, id, tagContext.tag, galleryOrigin]) : null;
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "web" || !galleryFocusScope) return;
    const source = takeGalleryPhotoFocus(galleryFocusScope);
    if (!source) return;
    let frame = 0;
    let attempts = 0;
    let canceled = false;
    const cancel = () => { canceled = true; cancelAnimationFrame(frame); };
    const focus = () => {
      if (canceled) return;
      const current = document.activeElement;
      if (current && current !== document.body && current !== source && current.isConnected &&
          current.getClientRects().length && !current.closest('[aria-hidden="true"], [inert]')) return;
      const destination: unknown = detailTitle.current;
      if (destination instanceof HTMLElement && destination.getClientRects().length &&
          !destination.closest('[aria-hidden="true"], [inert]')) {
        destination.focus();
      } else if (++attempts < 20) {
        frame = requestAnimationFrame(focus);
      }
    };
    frame = requestAnimationFrame(focus);
    document.addEventListener("keydown", cancel, true);
    document.addEventListener("pointerdown", cancel, true);
    return () => {
      cancel();
      document.removeEventListener("keydown", cancel, true);
      document.removeEventListener("pointerdown", cancel, true);
    };
  }, [galleryFocusScope]));
  const moveWithinTag = (photoId: string, event: GestureResponderEvent) => {
    if (!tagContext || (tagContext.previous?.id !== photoId && tagContext.next?.id !== photoId)) return;
    if (Platform.OS === "web") {
      const native = event.nativeEvent as unknown as { key?: string; detail?: number };
      const keyboard = native.key === "Enter" || native.key === " " ||
        native.key === "Spacebar" || native.detail === 0;
      const target = event.target;
      const source = keyboard && target instanceof HTMLElement
        ? target.closest<HTMLElement>('[role="button"]') : null;
      requestGalleryPhotoFocus(JSON.stringify([viewerId, photoId, tagContext.tag, galleryOrigin]),
        source === document.activeElement ? source : null);
    }
    // Replace only the current photo. Back still returns to the original gallery.
    router.replace({
      pathname: "/[id]", params: { id: photoId, galleryTag: tagContext.tag, ...(galleryOrigin ? { galleryOrigin } : {}) },
    });
  };
  const historyPhotoKey = viewerId && viewedId && eligibleHistoryPhoto
    ? JSON.stringify([viewerId, viewedId, eligibleHistoryPhoto]) : null;
  const historyPhotoToken = useMemo(() => historyPhotoKey ? Symbol() : null, [historyPhotoKey]);
  const [loadedHistoryPhoto, setLoadedHistoryPhoto] = React.useState<symbol | null>(null);
  useFocusEffect(useCallback(() => {
    if (viewerId && viewedId && historyPhotoToken && loadedHistoryPhoto === historyPhotoToken &&
        blocksStatus === "ready" && !catalogError) {
      void recentlyViewed.record(viewerId, viewedId).catch(() => {});
    }
  }, [viewerId, viewedId, historyPhotoToken, loadedHistoryPhoto, blocksStatus, catalogError]));

  const viewedSellerId = product?.user_id ?? null;
  const viewedCategory = product?.category ?? null;
  // A refresh can replace the product object without starting another view.
  // Guest time and time from a departed account don't belong to the next one.
  useFocusEffect(
    useCallback(() => {
      if (!viewerId || !viewedId) return;
      const duration = createForegroundDuration();
      const unsubscribe = subscribeAppForeground(duration.setActive);
      return () => {
        unsubscribe();
        const durationMs = duration.finish();
        if (durationMs <= 0) return;
        void trackEvent({
          eventType: "product_dwell",
          productId: viewedId,
          sellerId: viewedSellerId,
          category: viewedCategory,
          metadata: { duration_ms: durationMs, source: "product_detail" },
          expectedViewerId: viewerId,
        });
      };
    }, [viewerId, viewedId, viewedSellerId, viewedCategory])
  );

  const leaveListing = () => {
    if (discoveryDetail) {
      // Reuse the wall when it is already on the stack; a detail reached
      // through sign-in/setup still needs a way back to Discover.
      router.dismissTo("/search");
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  };

  if (!product) {
    const stagingSignInRequired = stagingCatalogRequiresSignIn(viewerId, catalogErrorCode);
    return (
      <SafeAreaView style={styles.container}>
        {blocksStatus === "loading" || blocksStatus === "error" ? <SellerListingStatus />
          : productsLoading || manuallyRetrying || directLoading ? (
            <Text accessibilityLiveRegion="polite" style={styles.header}>
              {manuallyRetrying ? "Retrying listing…" : "Loading product…"}
            </Text>
          ) : catalogError || directError ? (
            <View style={styles.catalogNotice}>
              <Text accessibilityRole="alert" style={styles.header}>
                {stagingSignInRequired ? "Sign in to view this Staging listing" : "Couldn’t load this listing right now."}
              </Text>
              {stagingSignInRequired && <Text style={styles.meta}>Use a staging test account to continue.</Text>}
              <Pressable ref={detailRetryButton} accessibilityRole="button" style={styles.retryBtn}
                onPress={stagingSignInRequired ? () => router.navigate(listingSignInHref(id)) : (event) => void retryListing(event)}>
                <Text style={styles.btnText}>{stagingSignInRequired ? "Sign in" : "Retry listing"}</Text>
              </Pressable>
              {!stagingSignInRequired && viewerId && ledger && (
                <Pressable ref={reportPhotoReadFailure} accessibilityRole="button" style={styles.backBtn}
                  accessibilityHint="Opens a blank private feedback form. No photo or creator details are attached."
                  onPress={() => ledger.open(reportPhotoReadFailure.current)}>
                  <Text style={styles.backText}>Report photo page problem privately</Text>
                </Pressable>
              )}
            </View>
          ) : (
            <View style={styles.catalogNotice}>
              <Text accessibilityRole="alert" style={styles.header}>Photo unavailable</Text>
              <Text style={styles.meta}>This photo isn’t available to view. You can still explore other posts.</Text>
              {/* Resume an existing Search; cold listing links still open Search. */}
              <Pressable ref={missingPhotoAction} accessibilityRole="button" style={styles.retryBtn}
                onPress={(event) => {
                  if (Platform.OS === "web") {
                    // Pressable on web receives a keyboard event or a zero-detail
                    // accessibility activation; pointer gestures keep normal focus.
                    const native = event.nativeEvent as unknown as { key?: string; detail?: number };
                    const isKeyboard = native.key === "Enter" || native.key === " " ||
                      native.key === "Spacebar" || native.detail === 0;
                    const target = event.target;
                    const source = isKeyboard && target instanceof HTMLElement
                      ? target.closest<HTMLElement>('[role="button"]') : null;
                    requestSearchEntryFocus(viewerId, source && document.activeElement === source ? source : null);
                  }
                  router.dismissTo("/search");
                }}>
                <Text style={styles.btnText}>Find another photo</Text>
              </Pressable>
              {viewerId && ledger && (
                <Pressable ref={reportPhotoReadFailure} accessibilityRole="button" style={styles.backBtn}
                  accessibilityHint="Opens a blank private feedback form. No photo or creator details are attached."
                  onPress={() => ledger.open(reportPhotoReadFailure.current)}>
                  <Text style={styles.backText}>Report photo problem privately</Text>
                </Pressable>
              )}
            </View>
          )}
        <Pressable ref={detailBackButton} nativeID={backFocusId} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back from listing" onPress={leaveListing}>
          <Text style={styles.backText}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const completedPhotoRefresh = checkedSource?.scope === sourceScope &&
    !sourceCheck.retrying && !productsLoading && !catalogError ? checkedSource : null;
  const sourceNotice = completedPhotoRefresh
    ? !completedPhotoRefresh.previousHref
      ? storeLink ? "An optional source link was added." : "Photo details refreshed."
      : !storeLink ? "This photo no longer has an external link."
        : completedPhotoRefresh.previousHref !== storeLink.href ? "The source link changed. Review it before opening."
          : "Source link refreshed. The external site wasn’t opened."
    : null;
  const checkPhotoDetails = async (event: GestureResponderEvent) => {
    if (sourceCheck.retrying || productsLoading || sourceRead.current?.scope === sourceScope) return;
    const token = Symbol();
    sourceRead.current = { scope: sourceScope, token };
    setCheckedSource(null);
    try {
      await sourceCheck.retry(event);
      if (sourceRead.current?.token === token) {
        setCheckedSource({ scope: sourceScope, previousHref: storeLink?.href ?? null, token });
      }
    } finally {
      if (sourceRead.current?.token === token) sourceRead.current = null;
    }
  };
  const destinationHost = storeLink?.host;
  const storeDescription = Platform.OS === "web" && destinationHost ? { "aria-describedby": storeDestinationId } : {};
  const priceLabel = discoveryPriceLabel(product.price);
  const liked = likedIds.includes(product.id);
  const saved = savedIds.includes(product.id);
  const isOwner = ownsListing(product.user_id, user?.id);
  const reviewNotice = isOwner && (product.image_url || listingMediaPolicy(product.moderation) !== "visible")
    ? authorPhotoReviewNotice(product.moderation) : null;
  const caption = !PHOTO_POST_CAPTION_ENABLED ? null
    : isOwner && listingMediaPolicy(product.moderation) === "visible" ? photoPostCaption(product.caption)
    : publicPhotoPostCaption(product);
  const likePending = isLikePending(product.id);
  const savePending = isSavePending(product.id);
  const pendingSaveLabel = savePending ? "Updating Saved" : null;
  const canChangeLike = likesReadStatus === "ready" || likesReadStatus === "signed_out";
  const canChangeSave = savedReadStatus === "ready" || savedReadStatus === "signed_out";

  const shareStore = async () => {
    if (!storeLink || sharingRef.current?.scope === sourceScope) return;
    const request = { scope: sourceScope };
    sharingRef.current = request;
    setSharingRequest(request);
    setShareFeedback(null);
    const href = storeLink.href;
    try {
      if (Platform.OS === "web") {
        if (navigator.share) await navigator.share({ title: product.title, url: href });
        else {
          if (!navigator.clipboard?.writeText) throw new Error("Sharing unsupported");
          await navigator.clipboard.writeText(href);
          if (sharingRef.current === request) setShareFeedback({ scope: sourceScope, listingId: product.id, href, kind: "copied" });
        }
      } else {
        // Android shares the message field. Users choose how to send it in the
        // system sheet; dismissal is not a delivery confirmation.
        await Share.share({ title: product.title, message: href });
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (sharingRef.current === request) setShareFeedback({ scope: sourceScope, listingId: product.id, href, kind: "error" });
    } finally {
      if (sharingRef.current === request) {
        sharingRef.current = null;
        setSharingRequest(null);
      }
    }
  };

  const brandName = product.brand?.trim();
  const creatorCredit = product.user_id ? sellerProfiles[product.user_id]?.display_name?.trim() : null;
  const creditId = `${detailFocusPrefix}-creator-credit`;

  const brandNavigation = (
    !!brandName && (
      <Pressable nativeID={brandFocusId} accessibilityRole="button" accessibilityLabel={`Browse brand: ${brandName}`}
        style={styles.brandLink} onPress={(event) => {
          rememberDetailFocus(event.target, brandFocusId);
          router.push(`/brand/${encodeURIComponent(brandName)}`);
        }}>
        <Text style={styles.brand}>{brandName}</Text>
        <Text accessible={false} style={styles.brandChevron}>›</Text>
      </Pressable>
    )
  );
  const categoryNavigation = (
    !!categoryLabel && (department ? (
      <Pressable nativeID={departmentFocusId} accessibilityRole="button"
        accessibilityLabel={`Browse category: ${department.name}`}
        style={styles.departmentLink}
        onPress={(event) => {
          rememberDetailFocus(event.target, departmentFocusId);
          router.push({ pathname: "/category/[category]", params: { category: department.id } });
        }}>
        <Text style={styles.departmentLabel}>Category: {categoryLabel?.toLowerCase() === department.id ? department.name : categoryLabel}</Text>
        <Text accessible={false} style={styles.brandChevron}>›</Text>
      </Pressable>
    ) : <Text style={styles.meta}>Category: {categoryLabel}</Text>)
  );
  const heading = (<>
    <Text ref={detailTitle} accessibilityRole="header"
      {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})} style={styles.title}>{product.title}</Text>
    {caption && <Text style={styles.postCaption}>{caption}</Text>}
  </>);

  const requireAuth = () => {
    if (user) return true;
    router.navigate(listingSignInHref(product.id, tagContext
      ? { tag: tagContext.tag, origin: galleryOrigin } : undefined));
    return false;
  };

  return (
    <SafeAreaView style={styles.container}>
      <Pressable ref={detailBackButton} nativeID={backFocusId} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back from listing" onPress={leaveListing}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {product.image_url ? (
          <PostPhotoFrame
            key={JSON.stringify([viewerId, product.id, product.image_url, eligibleHistoryPhoto])}
            uri={product.image_url}
            moderation={product.moderation}
            productId={product.id}
            sellerId={product.user_id}
            allowPrivateRetry={isOwner && Boolean(catalogProduct)}
            allowPublicRetry
            allowFullFrame={TAGGED_PHOTO_COMPOSER && !!eligibleHistoryPhoto}
            publicAccessibilityLabel={eligibleHistoryPhoto
              ? `Post photo: ${Array.from(product.title.trim().replace(/\s+/g, " ")).slice(0, 100).join("")}`
              : undefined}
            onReportPublicImageProblem={viewerId && ledger ? ledger.open : undefined}
            onLoad={historyPhotoToken ? () => setLoadedHistoryPhoto(historyPhotoToken) : undefined}
          />
        ) : (
          <View style={styles.imageWrap}>
            <View style={styles.imagePlaceholder}>
              <Text style={styles.imagePlaceholderText}>No Image</Text>
            </View>
          </View>
        )}

        <View style={styles.content}>
          {TAGGED_PHOTO_COMPOSER && heading}
          {!!product.user_id && (
            <Pressable nativeID={sellerFocusId} style={styles.backBtn} accessibilityRole="button"
              accessibilityLabel="View creator profile"
              accessibilityHint={Platform.OS !== "web" && creatorCredit ? `Posted by ${creatorCredit}` : undefined}
              aria-describedby={Platform.OS === "web" && creatorCredit ? creditId : undefined}
              onPress={(event) => {
                rememberDetailFocus(event.target, sellerFocusId);
                router.push(`/seller/${encodeURIComponent(String(product.user_id))}`);
              }}>
              <Text nativeID={creatorCredit ? creditId : undefined} style={styles.backText}>
                {creatorCredit ? `Posted by ${creatorCredit}` : "View creator profile"}
              </Text>
            </Pressable>
          )}
          {!TAGGED_PHOTO_COMPOSER && <>
            {brandNavigation}
            {heading}
            {categoryNavigation}
          </>}

          {!TAGGED_PHOTO_COMPOSER && !!product.catalog_product_id && (
            <View style={styles.catalogBadge}>
              <Text style={styles.catalogBadgeText}>✓ Verified product</Text>
            </View>
          )}

          {priceLabel && <Text testID="listing-main-price" style={styles.price}>{priceLabel}</Text>}

          <ReactionReadNotice />

          {reviewNotice ? (
            <View>
              <Text accessibilityLiveRegion="polite" style={styles.moderationNotice}>
                {reviewRefresh.retrying ? "Checking photo review…" : reviewNotice}
              </Text>
              <Pressable ref={reviewCheckButton} accessibilityRole="button" accessibilityLabel="Check photo review"
                accessibilityState={{ busy: reviewRefresh.retrying, disabled: reviewRefresh.retrying || productsLoading }}
                aria-busy={reviewRefresh.retrying}
                disabled={Platform.OS !== "web" && (reviewRefresh.retrying || productsLoading)}
                onPress={(event) => void reviewRefresh.retry(event)} style={styles.retryBtn}>
                <Text style={styles.btnText}>{reviewRefresh.retrying ? "Checking…" : "Check photo review"}</Text>
              </Pressable>
            </View>
          ) : null}

          {isOwner ? (
            <Pressable
              style={styles.editBtn}
              accessibilityRole="button"
              onPress={() => router.push(`/edit/${encodeURIComponent(String(product.id))}`)}
            >
              <Text style={styles.editBtnText}>Edit Post</Text>
            </Pressable>
          ) : null}

          {!isOwner && viewerId && (
            <ListingReportAction key={`${viewerId}:${product.id}`} productId={product.id} />
          )}

          <View style={styles.row}>
            <Pressable
              style={[styles.reactionBtn, (likePending || !canChangeLike) && styles.btnDisabled]}
              disabled={likePending || !canChangeLike}
              accessibilityRole="button"
              accessibilityLabel={!canChangeLike ? "Like status unavailable" : liked ? "Unlike product" : "Like product"}
              accessibilityState={{ disabled: likePending || !canChangeLike, selected: canChangeLike ? liked : undefined }}
              onPress={async () => {
                if (!requireAuth()) return;
                setMutationMessage(null);
                const result = await toggleLike(product.id);
                if (result === "error" && viewerId) {
                  setMutationMessage({ viewerId, listingId: product.id, message: "Couldn’t update your like. Try again." });
                }
              }}
            >
              <Text style={[styles.reactionText, liked && styles.likeTextLiked]}>
                {liked ? "♥ Liked" : "♡ Like"}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.reactionBtn, (savePending || !canChangeSave) && styles.btnDisabled]}
              disabled={savePending || !canChangeSave}
              accessibilityRole="button"
              accessibilityLabel={pendingSaveLabel ?? (!canChangeSave ? "Save status unavailable" : saved ? "Remove saved product" : "Save product")}
              accessibilityState={{ disabled: savePending || !canChangeSave, busy: savePending, selected: !savePending && canChangeSave ? saved : undefined }}
              aria-busy={savePending}
              onPress={async () => {
                if (!requireAuth()) return;
                setMutationMessage(null);
                const result = await toggleSave(product.id);
                if (viewerId && (result === "error" || result === "unconfirmed")) {
                  setMutationMessage({ viewerId, listingId: product.id,
                    message: result === "unconfirmed" ? BOOKMARK_UNCONFIRMED : "Couldn’t update your save. Try again.",
                    unconfirmedSave: result === "unconfirmed" });
                }
              }}
            >
              {pendingSaveLabel ? <ActivityIndicator size="small" color="#555" accessible={false} /> : (
                <Text style={[styles.reactionText, saved && styles.saveTextActive]}>
                  {saved ? "★ Saved" : "☆ Save"}
                </Text>
              )}
            </Pressable>
          </View>
          {pendingSaveLabel && (
            <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.saveStatus}>
              {pendingSaveLabel}…
            </Text>
          )}
          {TAGGED_PHOTO_COMPOSER && viewerId && eligibleHistoryPhoto && saved && !savePending && savedReadStatus === "ready" && (
            <SavedPhotoDetailOrganizer key={JSON.stringify([viewerId, product.id])} accountId={viewerId} product={product} />
          )}
          <SharePublicPost key={JSON.stringify([viewerId, product.id, product.image_url, product.moderation?.status,
            product.moderation?.is_hidden, product.moderation?.is_blurred])} post={product} />
          {mutationMessage && mutationMessage.viewerId === viewerId && mutationMessage.listingId === product.id &&
            (!mutationMessage.unconfirmedSave || savedReadStatus !== "ready") && (
            <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.reactionError}>
              {mutationMessage.message}
            </Text>
          )}
          {TAGGED_PHOTO_COMPOSER && (!!brandName || !!categoryLabel) && (
            <View style={styles.photoTagNavigation}>
              {brandNavigation}
              {categoryNavigation}
            </View>
          )}
          {TAGGED_PHOTO_COMPOSER && validCatalogTagId(product.catalog_product_id) && eligibleHistoryPhoto &&
            !productsLoading && !catalogError && (blocksStatus === "ready" || blocksStatus === "signed_out") && (
              <TaggedProductDetails key={JSON.stringify([viewerId, product.id, product.catalog_product_id])}
                tagId={product.catalog_product_id} focusId={`${detailFocusPrefix}-tag-details`}
                onBrowse={(event) => {
                  const tagId = product.catalog_product_id;
                  if (!validCatalogTagId(tagId)) return;
                  rememberDetailFocus(event.target, `${detailFocusPrefix}-tag-details`);
                  router.push({ pathname: "/tagged/[tagId]", params: { tagId, from: product.id } });
                }} />
            )}
          {tagContext && (
            <View style={styles.tagPager}>
              <Text style={styles.meta}>Photo {tagContext.position} of {tagContext.count} with this tag</Text>
              <View style={styles.tagPagerActions}>
                {tagContext.previous && (
                  <Pressable style={styles.tagPagerButton} accessibilityRole="button"
                    onPress={(event) => moveWithinTag(tagContext.previous.id, event)}>
                    <Text style={styles.tagPagerText}>Previous photo with this tag</Text>
                  </Pressable>
                )}
                {tagContext.next && (
                  <Pressable style={styles.tagPagerButton} accessibilityRole="button"
                    onPress={(event) => moveWithinTag(tagContext.next.id, event)}>
                    <Text style={styles.tagPagerText}>Next photo with this tag</Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
          {suggestions.length > 0 && (
            <View style={styles.related}>
              <Text accessibilityRole="header" style={styles.relatedHeading}>Related posts</Text>
              {suggestions.map((item) => {
                const targetId = `${detailFocusPrefix}-related-${item.id}`;
                return <RelatedListingLink key={JSON.stringify([viewerId, id, item.id])} item={item} targetId={targetId}
                  completedRefresh={completedPhotoRefresh?.token ?? null}
                  onOpen={(event) => {
                    rememberDetailFocus(event.target, targetId);
                    router.push(`/${encodeURIComponent(item.id)}`);
                  }} />;
              })}
            </View>
          )}
          {canBrowseMore && (
            <Pressable nativeID={browseMoreFocusId} accessibilityRole="button" style={styles.browseMore}
              onPress={(event) => {
                rememberDetailFocus(event.target, browseMoreFocusId);
                router.push({ pathname: "/category/[category]", params: { category: "all" } });
              }}>
              <Text style={styles.browseMoreText}>Browse more photos</Text>
            </Pressable>
          )}
          {storeLink && destinationHost && (
            <View style={styles.storeActions}>
              <Text accessibilityRole="header" style={styles.storeHeading}>Optional product source</Text>
              <Text nativeID={storeDestinationId} style={styles.storeDestination}>External site: {destinationHost}</Text>
              <Pressable style={styles.storeShare} accessibilityRole="button" {...storeDescription}
                accessibilityHint={Platform.OS !== "web" ? `Opens ${destinationHost} outside PENCHANT` : undefined}
                accessibilityState={{ disabled: sourceCheck.retrying }}
                disabled={sourceCheck.retrying} onPress={() => {
                  if (sourceRead.current?.scope !== sourceScope) void openStore();
                }}>
                <Text style={styles.storeShareText}>Open Link</Text>
              </Pressable>
              <Pressable style={styles.storeShare} accessibilityRole="button" {...storeDescription}
                accessibilityLabel="Share store link"
                accessibilityHint={Platform.OS !== "web" ? `Shares the link to ${destinationHost}` : undefined}
                accessibilityState={{ disabled: sharingStore || sourceCheck.retrying, busy: sharingStore }} aria-busy={sharingStore}
                disabled={sharingStore || sourceCheck.retrying} onPress={() => {
                  if (sourceRead.current?.scope !== sourceScope) void shareStore();
                }}>
                <Text style={styles.storeShareText}>{sharingStore ? "Sharing…" : "Share store link"}</Text>
              </Pressable>
            </View>
          )}
          {storeLink && !sourceCheck.retrying && storeLaunchFailed && (
            <>
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.reactionError}>
                Couldn’t open the store link. Try again.
              </Text>
              {viewerId && ledger && (
                <Pressable ref={reportSourceFailure} style={styles.sourceCheck} accessibilityRole="button"
                  accessibilityLabel="Report source link problem privately"
                  accessibilityHint="Opens a blank private feedback form. No link or photo details are attached."
                  onPress={() => ledger.open(reportSourceFailure.current)}>
                  <Text style={styles.sourceCheckText}>Report link problem privately</Text>
                </Pressable>
              )}
            </>
          )}
          {!sourceCheck.retrying && shareFeedback?.scope === sourceScope && shareFeedback.listingId === product.id && shareFeedback.href === storeLink?.href && (
            <>
              <Text accessibilityLiveRegion="polite" accessibilityRole={shareFeedback.kind === "error" ? "alert" : undefined}
                style={shareFeedback.kind === "error" ? styles.reactionError : styles.storeDestination}>
                {shareFeedback.kind === "copied" ? "Store link copied."
                  : Platform.OS === "web" ? "Couldn’t share automatically. You can copy the link below."
                    : "Couldn’t share the store link. Try again."}
              </Text>
              {Platform.OS === "web" && shareFeedback.kind === "error" && (
                <TextInput accessibilityLabel="Store link to copy" style={styles.manualStoreLink}
                  value={shareFeedback.href} readOnly selectTextOnFocus autoCorrect={false} autoCapitalize="none" />
              )}
            </>
          )}
          {(storeLink || eligibleHistoryPhoto) && (
            <Pressable ref={sourceCheckControl} style={styles.sourceCheck} accessibilityRole="button"
              accessibilityLabel={storeLink ? "Check optional source link" : "Refresh photo details"}
              accessibilityState={{ busy: sourceCheck.retrying, disabled: productsLoading && !sourceCheck.retrying }}
              aria-busy={sourceCheck.retrying}
              accessibilityHint="Refreshes the photo details without opening an external site"
              disabled={productsLoading && !sourceCheck.retrying} onPress={checkPhotoDetails}>
              <Text style={styles.sourceCheckText}>{sourceCheck.retrying
                ? storeLink ? "Checking link…" : "Refreshing photo…"
                : storeLink ? "Check link" : "Refresh photo"}</Text>
            </Pressable>
          )}
          {sourceNotice && (
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.storeDestination}>
              {sourceNotice}
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function RelatedListingLink({ item, targetId, onOpen, completedRefresh }: {
  item: ReturnType<typeof relatedListings>[number];
  targetId: string;
  completedRefresh: symbol | null;
  onOpen: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>;
}) {
  const priceId = React.useId();
  const storyId = React.useId();
  const price = discoveryPriceLabel(item.price);
  const thumbnail = relatedPhotoPreview(item);
  const story = relatedPhotoStory(item, PHOTO_POST_CAPTION_ENABLED);
  const label = `Open related listing: ${item.title}`;
  const descriptionIds = [story && storyId, price && priceId].filter(Boolean).join(" ");
  const describedInfo = Platform.OS === "web" && descriptionIds ? { "aria-describedby": descriptionIds } : {};
  const nativeLabel = [label, story && `Caption: ${story}`, price && `price ${price}`].filter(Boolean).join(", ");
  return (
    <Pressable nativeID={targetId} accessibilityRole="button"
      accessibilityLabel={Platform.OS === "web" ? label : nativeLabel}
      {...describedInfo} style={styles.relatedRow} onPress={onOpen}>
      {thumbnail && <RelatedPhotoPreview key={thumbnail} uri={thumbnail} completedRefresh={completedRefresh} />}
      <View style={styles.relatedCopy}>
        <Text style={styles.relatedTitle}>{item.title}</Text>
        {!!item.brand && <Text style={styles.relatedBrand}>{item.brand}</Text>}
        {story && <Text nativeID={storyId} style={styles.relatedStory} numberOfLines={2}>{story}</Text>}
        {price && <Text nativeID={priceId} style={styles.relatedPrice}>{price}</Text>}
      </View>
      <Text accessible={false} style={styles.relatedArrow}>›</Text>
    </Pressable>
  );
}

function RelatedPhotoPreview({ uri, completedRefresh }: { uri: string; completedRefresh: symbol | null }) {
  const lastRefresh = React.useRef(completedRefresh);
  const [state, setState] = React.useState<PublicPhotoAttempt>({ attempt: 0, phase: "loading" });
  usePublicPhotoDeadline(state, setState);
  React.useEffect(() => {
    if (!completedRefresh || lastRefresh.current === completedRefresh) return;
    lastRefresh.current = completedRefresh;
    // Only a deliberate, successful details refresh restarts a failed
    // public thumbnail. Healthy and still-loading previews stay mounted.
    setState((current) => current.phase === "failed" ? { attempt: current.attempt + 1, phase: "loading" } : current);
  }, [completedRefresh]);
  if (state.phase === "failed") return null;
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <ModeratedProductImage key={state.attempt} uri={uri} style={styles.relatedThumb} allowReveal={false}
        publicCachePolicy={state.attempt ? "reload" : undefined}
        onError={() => setState((current) => finishPublicPhotoAttempt(current, state.attempt, "failed"))}
        onLoad={() => setState((current) => finishPublicPhotoAttempt(current, state.attempt, "loaded"))} />
    </View>
  );
}

// The keyed parent remounts this action when the viewer or listing changes.
// Signing out removes it entirely, so signing back in never restores a draft.
function ListingReportAction({ productId }: { productId: string }) {
  const [visible, setVisible] = React.useState(false);
  const reportTrigger = React.useRef<React.ComponentRef<typeof Pressable>>(null);
  const close = () => {
    setVisible(false);
    if (Platform.OS === "web") requestAnimationFrame(() => reportTrigger.current?.focus());
  };
  return (
    <>
      <Pressable ref={reportTrigger} accessibilityRole="button" style={styles.reportBtn} onPress={() => setVisible(true)}>
        <Text style={styles.reportBtnText}>Report</Text>
      </Pressable>
      {visible && <ReportProductModal visible productId={productId} onClose={close} />}
    </>
  );
}

const styles = StyleSheet.create({
  postCaption: { marginTop: 8, color: "#34343b", fontSize: 15, lineHeight: 22 },
  container: { flex: 1, backgroundColor: "#fff" },
  header: { fontSize: 18, fontWeight: "700", marginTop: 16, textAlign: "center" },

  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 24 },

  catalogNotice: { alignItems: "center", gap: 12, paddingHorizontal: 16 },
  retryBtn: {
    minHeight: 44, alignItems: "center", justifyContent: "center",
    borderRadius: 999, backgroundColor: "#111", paddingHorizontal: 18,
  },

  backBtn: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
  backText: { fontSize: 16, color: "#111", fontWeight: "600" },

  imageWrap: {
    width: "100%",
    aspectRatio: 4 / 3,
    backgroundColor: "#eee",
  },
  imagePlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  imagePlaceholderText: { color: "#777", fontWeight: "600" },

  content: { paddingHorizontal: 16, paddingTop: 14 },
  tagPager: { marginTop: 12, gap: 4 },
  tagPagerActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tagPagerButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  tagPagerText: { color: "#245842", fontWeight: "700" },
  photoTagNavigation: { marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#dce2dc", paddingTop: 6 },
  brandLink: {
    minWidth: 44, minHeight: 44, alignSelf: "flex-start", maxWidth: "100%",
    flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6,
  },
  brand: { flexShrink: 1, fontSize: 13, textTransform: "uppercase", color: "#333", fontWeight: "700" },
  brandChevron: { fontSize: 19, color: "#555" },
  title: { fontSize: 26, fontWeight: "800", marginTop: 6, color: "#111" },
  departmentLink: {
    alignSelf: "flex-start", maxWidth: "100%", minHeight: 44,
    flexDirection: "row", alignItems: "center", gap: 8,
  },
  departmentLabel: { flexShrink: 1, fontSize: 14, color: "#444", textDecorationLine: "underline" },
  meta: { marginTop: 10, color: "#444", fontSize: 16 },
  catalogBadge: {
    alignSelf: "flex-start",
    marginTop: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  catalogBadgeText: { color: "#166534", fontSize: 12, fontWeight: "700" },
  price: { marginTop: 10, fontSize: 14, fontWeight: "500", color: "#525252" },
  sourceCheck: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 4 },
  sourceCheckText: { fontSize: 13, color: "#0b4ea2", fontWeight: "600" },
  storeActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  storeDestination: { color: "#525252", fontSize: 13, marginTop: 7, lineHeight: 19, maxWidth: "100%" },
  storeShare: { minHeight: 44, justifyContent: "center", paddingHorizontal: 7 },
  storeShareText: { color: "#07599b", fontWeight: "700", fontSize: 13 },
  manualStoreLink: {
    minHeight: 44, width: "100%", marginTop: 6, borderWidth: 1, borderColor: "#888",
    borderRadius: 8, paddingHorizontal: 11, color: "#18181b", backgroundColor: "#fafafa",
  },
  saveStatus: { marginTop: 8, color: "#52525b", fontSize: 13 },
  reactionError: { marginTop: 10, color: "#b00020", fontSize: 13 },
  editBtn: {
    marginTop: 14,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: "center",
  },
  editBtnText: { color: "#111", fontWeight: "700" },

  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", marginTop: 16, gap: 12 },

  btnDisabled: { opacity: 0.4 },
  btnText: { color: "#fff", fontWeight: "700", textAlign: "center" },

  reactionBtn: {
    minWidth: 92,
    minHeight: 44,
    maxWidth: "100%",
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#ddd",
    paddingHorizontal: 14,
  },
  reactionText: { fontSize: 16, color: "#656565", fontWeight: "700", textAlign: "center" },
  likeTextLiked: { color: "#e0245e" },
  saveTextActive: { color: "#111" },
  reportBtn: { marginTop: 12, minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingVertical: 6 },
  reportBtnText: { color: "#b00020", fontWeight: "700" },
  storeHeading: { color: "#454545", fontSize: 14, fontWeight: "700", marginBottom: 2 },
  browseMore: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", marginTop: 16 },
  browseMoreText: { color: "#07599b", fontSize: 14, fontWeight: "700" },
  related: { marginTop: 26 },
  relatedHeading: { fontSize: 18, fontWeight: "800", color: "#111", marginBottom: 8 },
  relatedRow: {
    flexDirection: "row", alignItems: "center", minHeight: 52, gap: 10,
    paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#ddd",
  },
  relatedThumb: { width: 56, height: 68, borderRadius: 8, backgroundColor: "#f3f3f3" },
  relatedCopy: { flex: 1 },
  relatedTitle: { color: "#111", fontWeight: "700", fontSize: 15 },
  relatedBrand: { color: "#555", marginTop: 2, fontSize: 13 },
  relatedStory: { color: "#454545", fontSize: 13, marginTop: 3 },
  relatedPrice: { color: "#111", marginTop: 4, fontSize: 14, fontWeight: "600" },
  relatedArrow: { color: "#555", fontSize: 24 },
  moderationNotice: { marginTop: 12, color: "#7a3d00", fontSize: 13 },
});
