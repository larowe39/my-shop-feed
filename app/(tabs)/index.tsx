import type { CollectionTouch } from "../../lib/privateCollectionDrop";
import { relatedPhotoPreview } from "../../lib/relatedListings";
import { FOOD_DRINK_DISCOVERY_PILOT } from "../../lib/discoveryTaxonomy";
import { TAGGED_PHOTO_COMPOSER } from "../../lib/taggedComposerMode";
import { publicDiscoveryDisplaysPost } from "../../constants/categories";
import { BOOKMARK_UNCONFIRMED } from "../../lib/bookmarkReceipt";
import { StagingEnvironmentNotice } from "../../components/StagingEnvironmentNotice";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReactionReadNotice } from "../../components/ReactionReadNotice";
import { listingSignInHref } from "../../lib/listingSignInReturn";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useLedgerEntry } from "../../hooks/LedgerEntryContext";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
// app/(tabs)/index.tsx
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { followingSignInHref } from "../../lib/authReturn";
import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ProductFeedCard } from "../../components/ProductFeedCard";
import { FeedSavedPhotoOrganizer } from "../../components/FeedSavedPhotoOrganizer";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useFeedRankingClock } from "../../hooks/use-feed-ranking-clock";
import { useFeedPhotoTap } from "../../hooks/use-feed-photo-tap";
import { useAuth } from "../../hooks/AuthContext";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { rankDiscoveryFeed } from "../../lib/discoveryFeed";
import { createImpressionTracker, trackEvent } from "../../lib/analytics";

type FeedMode = "for_you" | "following";
type FeedKeyEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]>>[0];
type VisibleListing = { item: Product; isViewable: boolean };
const FEED_COLLECTION_HOLD = TAGGED_PHOTO_COMPOSER && process.env.EXPO_PUBLIC_PENCHANT_FEED_COLLECTION_HOLD === "1";
const FEED_DOUBLE_TAP_LIKE = TAGGED_PHOTO_COMPOSER && process.env.EXPO_PUBLIC_PENCHANT_FEED_DOUBLE_TAP_LIKE === "1";
const FEED_INDEPENDENT_COLLECTIONS = FEED_COLLECTION_HOLD &&
  process.env.EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS === "1";
const FEED_COLLECTION_WEB_DRAG = FEED_INDEPENDENT_COLLECTIONS &&
  process.env.EXPO_PUBLIC_PENCHANT_FEED_COLLECTION_WEB_DRAG === "1";
const FEED_WORDMARK_ONLY = process.env.EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY === "1";
const IMPRESSION_VIEWABILITY = { minimumViewTime: 350, viewAreaCoveragePercentThreshold: 45 };

export default function FeedScreen() {
  const router = useRouter();
  const { status: blocksStatus, canShowSeller } = useSellerBlocks();
  const { user } = useAuth();
  const ledger = useLedgerEntry();
  const reportFeedFailure = useRef<React.ComponentRef<typeof Pressable>>(null);
  const userId = user?.id ?? null;
  const rankingTime = useFeedRankingClock();
  const {
    products: catalogProducts,
    sellerProfiles,
    likedIds,
    savedIds,
    followingIds,
    followsStatus,
    refreshFollows,
    affinityLookup,
    isLikePending,
    isSavePending,
    toggleLike,
    setProductLiked,
    toggleSave,
    loading,
    error,
    catalogErrorCode,
    likesReadStatus,
    savedReadStatus,
    refresh,
  } = useProducts();
  const products = useMemo(() => FOOD_DRINK_DISCOVERY_PILOT
    ? catalogProducts.filter(publicDiscoveryDisplaysPost) : catalogProducts, [catalogProducts]);

  const { following } = useLocalSearchParams<{ following?: string | string[] }>();
  const [chosenFeedMode, setChosenFeedMode] = useState<FeedMode>("for_you");
  const activeFeedMode = following === "1" ? "following" : chosenFeedMode;
  const selectFeedMode = (mode: FeedMode) => {
    setChosenFeedMode(mode);
    if (mode === "for_you" && following === "1") router.setParams({ following: undefined });
  };
  const feedControlsId = useId();
  const rememberListingFocus = useListingReturnFocus(`${userId ?? "guest"}:${activeFeedMode}`);
  const feedPhotoTap = useFeedPhotoTap(JSON.stringify([userId, activeFeedMode, blocksStatus, likesReadStatus]), FEED_DOUBLE_TAP_LIKE);
  const feedList = useRef<FlatList<Product>>(null);
  const forYouTab = useRef<React.ComponentRef<typeof Pressable>>(null);
  const followingTab = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryCatalogButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const feedCatalogRetry = useBrowseCatalogRetry({
    loading, failed: Boolean(error), refresh,
    scope: JSON.stringify([userId, activeFeedMode]),
    primary: activeFeedMode === "following" ? followingTab : forYouTab,
    failureFallback: retryCatalogButton,
  });
  const followingRetry = useBrowseCatalogRetry({
    loading: followsStatus === "loading",
    failed: followsStatus !== "ready",
    refresh: refreshFollows,
    scope: JSON.stringify([userId, activeFeedMode]),
    primary: followingTab,
  });
  const feedTabId = (mode: FeedMode) => `${feedControlsId}-feed-tab-${mode}`;
  const feedPanelId = `${feedControlsId}-feed-panel`;
  const webFeedTab = (mode: FeedMode, hasPanel: boolean) => Platform.OS === "web" ? {
    tabIndex: (activeFeedMode === mode ? 0 : -1) as 0 | -1,
    "aria-selected": activeFeedMode === mode,
    ...(hasPanel ? { "aria-controls": feedPanelId } : {}),
    onKeyDown: (event: FeedKeyEvent) => {
      const key = "key" in event ? event.key : event.nativeEvent.key;
      let target: FeedMode;
      if (key === "Home") target = "for_you";
      else if (key === "End") target = "following";
      else if (key === "ArrowLeft" || key === "ArrowRight") {
        target = mode === "for_you" ? "following" : "for_you";
      } else return;
      event.preventDefault();
      selectFeedMode(target);
      (target === "for_you" ? forYouTab : followingTab).current?.focus();
    },
  } : {};
  const feedPanel = Platform.OS === "web" ? {
    role: "tabpanel" as const,
    "aria-labelledby": feedTabId(activeFeedMode),
  } : {};
  const [refreshing, setRefreshing] = useState(false);
  const refreshInFlight = useRef(false);
  const impressionTrackerRef = useRef(createImpressionTracker());
  const feedFocused = useRef(false);
  useFocusEffect(useCallback(() => {
    feedFocused.current = true;
    return () => { feedFocused.current = false; };
  }, []));
  const impressionScopeRef = useRef<{ viewer: string; mode: FeedMode; ids: Set<string> } | null>(null);
  const [onVisibleListings] = useState(() => ({ viewableItems }: { viewableItems: VisibleListing[] }) => {
    const scope = impressionScopeRef.current;
    if (!scope || !feedFocused.current || AppState.currentState === "inactive" ||
      AppState.currentState === "background") return;
    for (const { item, isViewable } of viewableItems) {
      if (!isViewable || !scope.ids.has(item.id)) continue;
      impressionTrackerRef.current(`${scope.viewer}:${scope.mode}:${item.id}`, () => {
        void trackEvent({
          eventType: "product_impression",
          productId: item.id,
          sellerId: item.user_id ?? null,
          category: item.category ?? null,
          metadata: { source: scope.mode },
          expectedViewerId: scope.viewer,
        });
      });
    }
  });

  const onRefresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      refreshInFlight.current = false;
      setRefreshing(false);
    }
  }, [refresh]);

  const requireAuth = useCallback((productId: string) => {
    if (user) return true;
    router.navigate(listingSignInHref(productId));
    return false;
  }, [router, user]);

  const handleLike = useCallback(
    async (productId: string) => {
      if (!requireAuth(productId)) return null;
      const result = await toggleLike(productId);
      return result === "error" ? "Couldn’t update your like. Try again." : null;
    },
    [requireAuth, toggleLike]
  );

  const handleSave = useCallback(
    async (productId: string) => {
      if (!requireAuth(productId)) return null;
      const result = await toggleSave(productId);
      return result === "unconfirmed" ? BOOKMARK_UNCONFIRMED
        : result === "error" ? "Couldn’t update your save. Try again." : null;
    },
    [requireAuth, toggleSave]
  );

  // Shared with Search Explore, including the same viewer's own-listing penalty.
  const forYouProducts = useMemo(() => rankDiscoveryFeed(products, {
    affinityLookup, likedIds, savedIds, followingIds, currentUserId: userId, nowMs: rankingTime,
  }), [products, affinityLookup, likedIds, savedIds, followingIds, userId, rankingTime]);

  // Chronological newest-first feed of followed sellers for "FOLLOWING" feed
  const followingProducts = useMemo(() => {
    if (!user || followsStatus !== "ready" || followingIds.length === 0) return [];
    const followingSet = new Set(followingIds);
    return products.filter((p) => p.user_id && followingSet.has(p.user_id));
  }, [products, followingIds, followsStatus, user]);

  const displayedProducts =
    activeFeedMode === "for_you" ? forYouProducts : followingProducts;
  const canOrganizeFeedPhoto = useCallback((item: Product) =>
    FEED_COLLECTION_HOLD && Boolean(userId) && blocksStatus === "ready" && !loading && !error &&
    canShowSeller(item.user_id) && Boolean(relatedPhotoPreview(item)) &&
    (FEED_INDEPENDENT_COLLECTIONS ||
      (savedReadStatus === "ready" && savedIds.includes(item.id) && !isSavePending(item.id))),
  [blocksStatus, canShowSeller, error, isSavePending, loading, savedIds, savedReadStatus, userId]);
  const [organizer, setOrganizer] = useState<{
    accountId: string; photoId: string; returnId?: string; source?: HTMLElement; touch?: CollectionTouch;
  } | null>(null);
  const organizerPhoto = organizer && organizer.accountId === userId
    ? displayedProducts.find((photo) => photo.id === organizer.photoId && canOrganizeFeedPhoto(photo)) : undefined;
  const organizerFocus = useRef(false);
  useFocusEffect(useCallback(() => {
    organizerFocus.current = true;
    return () => { organizerFocus.current = false; setOrganizer(null); };
  }, []));
  useLayoutEffect(() => {
    if (organizer && !organizerPhoto) setOrganizer(null);
  }, [organizer, organizerPhoto]);
  const closeOrganizer = () => {
    const origin = organizer;
    setOrganizer(null);
    if (Platform.OS !== "web" || !origin?.returnId || !origin.source) return;
    requestAnimationFrame(() => {
      const target = document.getElementById(origin.returnId!);
      if (organizerFocus.current && target === origin.source && target?.getClientRects().length &&
          !target.closest('[aria-hidden="true"], [inert]') &&
          (document.activeElement === document.body || !document.activeElement?.isConnected)) {
        target.focus({ preventScroll: true });
      }
    });
  };

  useLayoutEffect(() => {
    impressionScopeRef.current = userId ? {
      viewer: userId, mode: activeFeedMode, ids: new Set(displayedProducts.map((product) => product.id)),
    } : null;
    return () => { impressionScopeRef.current = null; };
  }, [activeFeedMode, displayedProducts, userId]);

  const renderProductItem = useCallback(
    ({ item }: { item: Product }) => {
      const sellerProfile = item.user_id ? sellerProfiles[item.user_id] : undefined;
      const isLiked = likedIds.includes(item.id);
      const isSaved = savedIds.includes(item.id);
      const likePending = isLikePending(item.id);
      const savePending = isSavePending(item.id);

      return (
        <ProductFeedCard
          key={`${userId ?? "guest"}:${item.id}`}
          product={item}
          sellerProfile={sellerProfile}
          viewerId={userId}
          isLiked={isLiked}
          isSaved={isSaved}
          isLikePending={likePending}
          isSavePending={savePending}
          canChangeLike={likesReadStatus === "ready" || likesReadStatus === "signed_out"}
          canChangeSave={savedReadStatus === "ready" || savedReadStatus === "signed_out"}
          canReport={Boolean(userId && item.user_id !== userId)}
          onLikePress={() => handleLike(item.id)}
          photoTap={FEED_DOUBLE_TAP_LIKE ? feedPhotoTap : undefined}
          onLikePhoto={FEED_DOUBLE_TAP_LIKE && userId && likesReadStatus === "ready" && blocksStatus === "ready"
            ? async () => {
              const scope = impressionScopeRef.current;
              if (scope?.viewer !== userId || scope.mode !== activeFeedMode || !scope.ids.has(item.id) ||
                  isLikePending(item.id)) return false;
              if (isLiked) return true;
              return await setProductLiked(item.id) === "updated";
            } : undefined}
          onSavePress={() => handleSave(item.id)}
          onSellerPress={
            item.user_id
              ? () => {
                  trackEvent({
                    eventType: "seller_open",
                    sellerId: item.user_id,
                    metadata: { source: activeFeedMode },
                  });
                  router.push(`/seller/${encodeURIComponent(item.user_id!)}`);
                }
              : undefined
          }
          detailFocusId={`${feedControlsId}-details-${item.id}`}
          independentCollection={FEED_INDEPENDENT_COLLECTIONS}
          onOrganizeSavedPhoto={userId && canOrganizeFeedPhoto(item)
            ? (activator, returnId, touch) => {
              const source = Platform.OS === "web" && activator instanceof HTMLElement
                ? activator.closest<HTMLElement>('[role="button"]') ?? undefined : undefined;
              if (organizerFocus.current) setOrganizer({
                accountId: userId, photoId: item.id, returnId, source, touch: FEED_COLLECTION_WEB_DRAG ? touch : undefined,
              });
            } : undefined}
          onProductPress={(activator, returnId) => {
            feedPhotoTap.clear();
            rememberListingFocus(activator, returnId);
            trackEvent({
              eventType: "product_open",
              productId: item.id,
              sellerId: item.user_id ?? null,
              category: item.category ?? null,
              metadata: { source: activeFeedMode },
            });
            router.push(`/${encodeURIComponent(String(item.id))}`);
          }}
        />
      );
    },
    [
      activeFeedMode,
      feedControlsId,
      rememberListingFocus,
      userId,
      sellerProfiles,
      likedIds,
      savedIds,
      isLikePending,
      isSavePending,
      likesReadStatus,
      savedReadStatus,
      blocksStatus,
      feedPhotoTap,
      setProductLiked,
      canOrganizeFeedPhoto,
      handleLike,
      handleSave,
      router,
    ]
  );

  const renderFollowingFallback = () => (
    <Pressable style={styles.emptySecondaryAction} accessibilityRole="button" onPress={() => {
      selectFeedMode("for_you");
      if (Platform.OS === "web") forYouTab.current?.focus();
    }}>
      <Text style={styles.emptySecondaryText}>Browse For You</Text>
    </Pressable>
  );

  const followingBrowseId = `${feedControlsId}-following-browse-catalog`;
  const renderFollowingGuestBrowse = () => (
    <Pressable
      nativeID={followingBrowseId}
      style={styles.emptySecondaryAction}
      accessibilityRole="button"
      accessibilityLabel="Browse all posts from Following"
      onPress={(event) => {
        rememberListingFocus(event.target, followingBrowseId);
        router.push("/category/all");
      }}
    >
      <Text style={styles.emptySecondaryText}>Browse all posts</Text>
    </Pressable>
  );

  const followingSellersId = `${feedControlsId}-following-find-sellers`;
  const followingCategoriesId = `${feedControlsId}-following-explore-categories`;
  const renderFollowingDiscovery = () => (
    <>
      <Pressable style={styles.emptyActionButton} nativeID={followingSellersId} onPress={(event) => {
        rememberListingFocus(event.target, followingSellersId);
        router.push({ pathname: "/search", params: { discovery: "creators" } });
      }} accessibilityRole="button">
        <Text style={styles.emptyActionText}>Find creators</Text>
      </Pressable>
      <Pressable style={styles.emptySecondaryAction} nativeID={followingCategoriesId} onPress={(event) => {
        rememberListingFocus(event.target, followingCategoriesId);
        router.push("/categories");
      }} accessibilityRole="button" accessibilityLabel="Explore categories from Following">
        <Text style={styles.emptySecondaryText}>Explore Categories</Text>
      </Pressable>
      {renderFollowingFallback()}
    </>
  );

  const renderEmptyState = () => {
    if (activeFeedMode === "following") {
      if (!user) {
        return (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconContainer}>
              <Ionicons name="person-add-outline" size={34} color="#71717a" />
            </View>
            <Text accessibilityRole="header" style={styles.emptyTitle}>Sign in to see Following</Text>
            <Text style={styles.emptyDescription}>
              Sign in to follow creators and see their latest posts, or keep browsing without an account.
            </Text>
            <Pressable
              style={styles.emptyActionButton}
              onPress={() => router.push(followingSignInHref)}
              accessibilityRole="button"
              accessibilityLabel="Sign in to PENCHANT"
            >
              <Text style={styles.emptyActionText}>Sign in</Text>
            </Pressable>
            {renderFollowingGuestBrowse()}
            {renderFollowingFallback()}
          </View>
        );
      }

      if (followsStatus === "loading" && !followingRetry.retrying) {
        return (
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="small" color="#18181b" />
            <Text accessibilityLiveRegion="polite" style={styles.loadingText}>Loading Following…</Text>
          </View>
        );
      }

      if (followsStatus === "error" || followingRetry.retrying) {
        return (
          <View style={styles.emptyContainer}>
            {followingRetry.retrying
              ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.emptyTitle}>Checking Following…</Text>
              : <Text accessibilityRole="alert" style={styles.emptyTitle}>Couldn’t load Following</Text>}
            <Text style={styles.emptyDescription}>Try again to see posts from the creators you follow.</Text>
            <Pressable
              style={styles.emptyActionButton}
              accessibilityRole="button"
              accessibilityLabel="Retry Following"
              accessibilityState={{ busy: followingRetry.retrying, disabled: followingRetry.retrying }}
              aria-busy={followingRetry.retrying}
              disabled={Platform.OS !== "web" && followingRetry.retrying}
              onPress={(event) => void followingRetry.retry(event)}
            >
              <Text style={styles.emptyActionText}>{followingRetry.retrying ? "Retrying…" : "Retry Following"}</Text>
            </Pressable>
            {renderFollowingFallback()}
          </View>
        );
      }

      if (followingIds.length === 0) {
        return (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconContainer}>
              <Ionicons name="people-outline" size={34} color="#71717a" />
            </View>
            <Text style={styles.emptyTitle}>{"You're not following anyone yet"}</Text>
            <Text style={styles.emptyDescription}>
              Follow creators to see new photos of the things they share.
            </Text>
            {renderFollowingDiscovery()}
          </View>
        );
      }

      return (
        <View style={styles.emptyContainer}>
          <View style={styles.emptyIconContainer}>
            <Ionicons name="sparkles-outline" size={34} color="#71717a" />
          </View>
          <Text style={styles.emptyTitle}>No posts from the creators you follow</Text>
          <Text style={styles.emptyDescription}>
            Discover more creators or check back soon for new photos.
          </Text>
          {renderFollowingDiscovery()}
        </View>
      );
    }

    // For You empty state
    return (
      <View style={styles.emptyContainer}>
        <View style={styles.emptyIconContainer}>
          <Ionicons name="image-outline" size={36} color="#71717a" />
        </View>
        <Text accessibilityRole="header" style={styles.emptyTitle}>No posts yet</Text>
        <Text style={styles.emptyDescription}>
          Show the community something you own. A photo and a few details are enough.
        </Text>
        <Pressable
          style={styles.emptyActionButton}
          onPress={() => router.push("/upload")}
          accessibilityRole="button"
          accessibilityLabel="Post a photo"
        >
          <Text style={styles.emptyActionText}>Post a photo</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.emptySecondaryAction}
          onPress={(event) => void feedCatalogRetry.retry(event)}>
          <Text style={styles.emptySecondaryText}>Check for new photos</Text>
        </Pressable>
      </View>
    );
  };

  const renderPinnedWordmark = (canReturnToTop = false) => (
    <View testID="feed-pinned-wordmark" style={styles.pinnedWordmark}>
      <View style={styles.headerContent}>
        <Text accessibilityRole="header" style={styles.brandTitle}>PENCHANT</Text>
      </View>
      {canReturnToTop && (
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Back to top of Feed"
          onPress={() => {
            const list = feedList.current;
            if (!list) return;
            list.scrollToOffset({offset: 0, animated: false});
            if (Platform.OS === "web") requestAnimationFrame(() => {
              if (feedList.current !== list) return;
              const tab: unknown = (activeFeedMode === "following" ? followingTab : forYouTab).current;
              if (tab instanceof HTMLElement && tab.isConnected) tab.focus({preventScroll:true});
            });
          }} />
      )}
    </View>
  );

  const renderHeader = (compact = false, hasPanel = !compact) => (
    <View style={styles.topHeader}>
      <View style={styles.headerContent}>
        <View style={styles.headerHeading}>
          {!compact && <Text accessibilityRole="header" style={styles.brandTitle}>PENCHANT</Text>}
          <Text style={styles.brandSubtitle}>CURATED FEED</Text>
          <StagingEnvironmentNotice />
        </View>
        <View style={styles.headerActions}>
          {userId && activeFeedMode === "following" && (
            <Pressable
              style={styles.headerIconButton}
              accessibilityRole="button"
              accessibilityLabel="Refresh Following posts"
              accessibilityState={{ busy: refreshing, disabled: refreshing }}
              aria-busy={refreshing}
              disabled={Platform.OS !== "web" && refreshing}
              onPress={() => void onRefresh()}
            >
              {refreshing ? <ActivityIndicator size="small" color="#18181b" />
                : <Ionicons name="refresh-outline" size={20} color="#18181b" />}
            </Pressable>
          )}
          <Pressable
            style={styles.headerIconButton}
            onPress={() => router.push("/categories")}
            accessibilityRole="button"
            accessibilityLabel="Explore categories"
          >
            <Ionicons name="grid-outline" size={20} color="#18181b" />
          </Pressable>
        </View>
      </View>

      {/* Segmented Feed Mode Control */}
      <View style={styles.segmentedControlContainer}>
        <View style={styles.segmentedControl} accessibilityRole="tablist" accessibilityLabel="Feed views">
          <Pressable
            style={[
              styles.segmentButton,
              activeFeedMode === "for_you" && styles.segmentButtonActive,
            ]}
            ref={forYouTab}
            nativeID={feedTabId("for_you")}
            {...webFeedTab("for_you", hasPanel)}
            onPress={() => selectFeedMode("for_you")}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeFeedMode === "for_you" }}
            accessibilityLabel="For You feed"
          >
            <Text
              style={[
                styles.segmentText,
                activeFeedMode === "for_you" && styles.segmentTextActive,
              ]}
            >
              FOR YOU
            </Text>
          </Pressable>

          <Pressable
            style={[
              styles.segmentButton,
              activeFeedMode === "following" && styles.segmentButtonActive,
            ]}
            ref={followingTab}
            nativeID={feedTabId("following")}
            {...webFeedTab("following", hasPanel)}
            onPress={() => selectFeedMode("following")}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeFeedMode === "following" }}
            accessibilityLabel="Following feed"
          >
            <Text
              style={[
                styles.segmentText,
                activeFeedMode === "following" && styles.segmentTextActive,
              ]}
            >
              FOLLOWING
            </Text>
          </Pressable>
        </View>
      </View>
      <SellerListingStatus />
    </View>
  );

  if (loading && products.length === 0 && !feedCatalogRetry.retrying) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <StatusBar barStyle="dark-content" />
        {FEED_WORDMARK_ONLY && renderPinnedWordmark()}
        {renderHeader(FEED_WORDMARK_ONLY, true)}
        <View nativeID={feedPanelId} {...feedPanel} style={styles.center}>
          <ActivityIndicator size="small" color="#18181b" />
          <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.loadingText}>Loading feed…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if ((error || feedCatalogRetry.retrying) && products.length === 0) {
    const checking = feedCatalogRetry.retrying;
    const stagingSignInRequired = !checking && stagingCatalogRequiresSignIn(userId, catalogErrorCode);
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <StatusBar barStyle="dark-content" />
        {FEED_WORDMARK_ONLY && renderPinnedWordmark()}
        {renderHeader(FEED_WORDMARK_ONLY, true)}
        <View nativeID={feedPanelId} {...feedPanel} style={styles.center}>
          <Ionicons name="alert-circle-outline" size={44} color="#dc2626" />
          {checking
            ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.errorTitle}>Checking feed…</Text>
            : <Text accessibilityRole="alert" style={styles.errorTitle}>
                {stagingSignInRequired ? "Sign in to browse Staging" : "Unable to load feed"}
              </Text>}
          <Text style={styles.errorText}>
            {stagingSignInRequired ? "Use a staging test account to continue." : "Try again to reload your feed."}
          </Text>
          <Pressable ref={retryCatalogButton} accessibilityRole="button" style={styles.retryButton}
            accessibilityState={{ busy: checking, disabled: checking }} aria-busy={checking}
            disabled={checking && Platform.OS !== "web"}
            onPress={(event) => {
              if (stagingSignInRequired) router.push(activeFeedMode === "following" ? followingSignInHref : "/sign-in");
              else void feedCatalogRetry.retry(event);
            }}>
            <Text style={styles.retryButtonText}>{checking ? "Retrying…" : stagingSignInRequired ? "Sign in" : "Try again"}</Text>
          </Pressable>
          {userId && ledger && !checking && (
            <Pressable ref={reportFeedFailure} accessibilityRole="button" style={styles.emptySecondaryAction}
              accessibilityHint="Opens a blank private feedback form. No feed details are attached."
              onPress={() => ledger.open(reportFeedFailure.current)}>
              <Text style={styles.emptySecondaryText}>Report feed problem privately</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {FEED_WORDMARK_ONLY ? renderPinnedWordmark(true) : renderHeader()}

      <View nativeID={feedPanelId} {...(!FEED_WORDMARK_ONLY ? feedPanel : {})} style={styles.panel}>
        {!FEED_WORDMARK_ONLY && <ReactionReadNotice />}

        <FlatList
          ref={feedList}
          data={displayedProducts}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={renderProductItem}
          ListHeaderComponent={FEED_WORDMARK_ONLY ? (
            <View testID="scrollable-feed-header">
              {renderHeader(true)}
              <ReactionReadNotice />
            </View>
          ) : undefined}
          onViewableItemsChanged={onVisibleListings}
          viewabilityConfig={IMPRESSION_VIEWABILITY}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#18181b"
              colors={["#18181b"]}
            />
          }
          ListEmptyComponent={blocksStatus === "loading" || blocksStatus === "error" ? undefined : renderEmptyState()}
        />
      </View>
      {organizerPhoto && organizer && userId && (
        <FeedSavedPhotoOrganizer key={JSON.stringify([userId, organizerPhoto.id])}
          accountId={userId} product={organizerPhoto} onClose={closeOrganizer}
          independent={FEED_INDEPENDENT_COLLECTIONS} dragStart={organizer.touch} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  pinnedWordmark: {
    backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: "#f0f0f2",
    minHeight: 44, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 16,
  },
  topHeader: {
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f2",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    maxWidth: 580,
    width: "100%",
    alignSelf: "center",
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 4,
    color: "#09090b",
  },
  brandSubtitle: {
    fontSize: 9.5,
    fontWeight: "600",
    letterSpacing: 1.5,
    color: "#71717a",
    marginTop: 1,
  },
  headerHeading: { flexShrink: 1, minWidth: 0 },
  headerActions: { flexDirection: "row", flexShrink: 0, alignItems: "center", gap: 4 },
  panel: { flex: 1 },
  headerIconButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    padding: 6,
    borderRadius: 8,
  },
  segmentedControlContainer: {
    maxWidth: 580,
    width: "100%",
    alignSelf: "center",
    marginTop: 10,
  },
  segmentedControl: {
    flexDirection: "row",
    backgroundColor: "#f4f4f5",
    borderRadius: 999,
    padding: 3,
  },
  segmentButton: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 7,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentButtonActive: {
    backgroundColor: "#ffffff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentText: {
    fontSize: 11.5,
    fontWeight: "600",
    letterSpacing: 1.2,
    color: "#71717a",
  },
  segmentTextActive: {
    color: "#09090b",
    fontWeight: "800",
  },
  listContent: {
    paddingBottom: 32,
    backgroundColor: "#ffffff",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 24,
  },
  loadingText: {
    color: "#71717a",
    fontSize: 13,
    fontWeight: "500",
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#18181b",
    marginTop: 4,
  },
  errorText: {
    color: "#71717a",
    fontSize: 13.5,
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 320,
  },
  retryButton: {
    marginTop: 8,
    minHeight: 44,
    minWidth: 44,
    justifyContent: "center",
    backgroundColor: "#18181b",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryButtonText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 13,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 80,
    paddingHorizontal: 32,
    maxWidth: 400,
    alignSelf: "center",
    gap: 10,
  },
  emptyIconContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#f4f4f5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#18181b",
  },
  emptyDescription: {
    fontSize: 13.5,
    color: "#71717a",
    textAlign: "center",
    lineHeight: 20,
  },
  emptyActionButton: {
    marginTop: 12,
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: "#18181b",
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 999,
  },
  emptySecondaryAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14 },
  emptySecondaryText: { color: "#07599b", fontSize: 13, fontWeight: "600" },
  emptyActionText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "600",
  },
});

