import { StagingEnvironmentNotice } from "../../components/StagingEnvironmentNotice";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { SafeAreaView } from "react-native-safe-area-context";
import { ReactionReadNotice } from "../../components/ReactionReadNotice";
import { listingSignInHref } from "../../lib/listingSignInReturn";
import { SellerListingStatus } from "../../components/SellerListingStatus";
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
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useFeedRankingClock } from "../../hooks/use-feed-ranking-clock";
import { useAuth } from "../../hooks/AuthContext";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { rankDiscoveryFeed } from "../../lib/discoveryFeed";
import { createImpressionTracker, trackEvent } from "../../lib/analytics";

type FeedMode = "for_you" | "following";
type FeedKeyEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]>>[0];
type VisibleListing = { item: Product; isViewable: boolean };
const IMPRESSION_VIEWABILITY = { minimumViewTime: 350, viewAreaCoveragePercentThreshold: 45 };

export default function FeedScreen() {
  const router = useRouter();
  const { status: blocksStatus } = useSellerBlocks();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const rankingTime = useFeedRankingClock();
  const {
    products,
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
    toggleSave,
    loading,
    error,
    catalogErrorCode,
    likesReadStatus,
    savedReadStatus,
    refresh,
  } = useProducts();

  const { following } = useLocalSearchParams<{ following?: string | string[] }>();
  const [chosenFeedMode, setChosenFeedMode] = useState<FeedMode>("for_you");
  const activeFeedMode = following === "1" ? "following" : chosenFeedMode;
  const selectFeedMode = (mode: FeedMode) => {
    setChosenFeedMode(mode);
    if (mode === "for_you" && following === "1") router.setParams({ following: undefined });
  };
  const feedControlsId = useId();
  const rememberListingFocus = useListingReturnFocus(`${userId ?? "guest"}:${activeFeedMode}`);
  const forYouTab = useRef<React.ComponentRef<typeof Pressable>>(null);
  const followingTab = useRef<React.ComponentRef<typeof Pressable>>(null);
  const followingRetry = useBrowseCatalogRetry({
    loading: followsStatus === "loading",
    failed: followsStatus !== "ready",
    refresh: refreshFollows,
    scope: JSON.stringify([userId, activeFeedMode]),
    primary: followingTab,
  });
  const feedTabId = (mode: FeedMode) => `${feedControlsId}-feed-tab-${mode}`;
  const feedPanelId = `${feedControlsId}-feed-panel`;
  const webFeedTab = (mode: FeedMode) => Platform.OS === "web" ? {
    tabIndex: (activeFeedMode === mode ? 0 : -1) as 0 | -1,
    "aria-selected": activeFeedMode === mode,
    "aria-controls": feedPanelId,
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
    setRefreshing(true);
    try {
      await refresh();
    } finally {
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
      return result === "error" ? "Couldn’t update your save. Try again." : null;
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
          onProductPress={(activator, returnId) => {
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
      accessibilityLabel="Browse all products from Following"
      onPress={(event) => {
        rememberListingFocus(event.target, followingBrowseId);
        router.push("/category/all");
      }}
    >
      <Text style={styles.emptySecondaryText}>Browse all products</Text>
    </Pressable>
  );

  const followingSellersId = `${feedControlsId}-following-find-sellers`;
  const followingCategoriesId = `${feedControlsId}-following-explore-categories`;
  const renderFollowingDiscovery = () => (
    <>
      <Pressable style={styles.emptyActionButton} nativeID={followingSellersId} onPress={(event) => {
        rememberListingFocus(event.target, followingSellersId);
        router.push("/search");
      }} accessibilityRole="button">
        <Text style={styles.emptyActionText}>Find sellers</Text>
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
              Sign in to follow sellers and see their latest listings, or keep browsing without an account.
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
            <Text accessibilityLiveRegion="polite" style={styles.loadingText}>Loading followed sellers…</Text>
          </View>
        );
      }

      if (followsStatus === "error" || followingRetry.retrying) {
        return (
          <View style={styles.emptyContainer}>
            {followingRetry.retrying
              ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.emptyTitle}>Checking followed sellers…</Text>
              : <Text accessibilityRole="alert" style={styles.emptyTitle}>Couldn’t load followed sellers</Text>}
            <Text style={styles.emptyDescription}>Try again to see posts from the sellers you follow.</Text>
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
              Follow creators and curators to build your personalized feed of their latest pieces.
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
          <Text style={styles.emptyTitle}>No posts from followed sellers</Text>
          <Text style={styles.emptyDescription}>
            {"The sellers you follow haven't posted any products yet. Discover more curators or check back soon."}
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
      </View>
    );
  };

  const renderHeader = () => (
    <View style={styles.topHeader}>
      <View style={styles.headerContent}>
        <View style={styles.headerHeading}>
          <Text accessibilityRole="header" style={styles.brandTitle}>PENCHANT</Text>
          <Text style={styles.brandSubtitle}>CURATED FEED</Text>
          <StagingEnvironmentNotice />
        </View>
        <Pressable
          style={styles.headerIconButton}
          onPress={() => router.push("/categories")}
          accessibilityRole="button"
          accessibilityLabel="Explore categories"
        >
          <Ionicons name="grid-outline" size={20} color="#18181b" />
        </Pressable>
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
            {...webFeedTab("for_you")}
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
            {...webFeedTab("following")}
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

  if (loading && !refreshing && products.length === 0) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <StatusBar barStyle="dark-content" />
        {renderHeader()}
        <View nativeID={feedPanelId} {...feedPanel} style={styles.center}>
          <ActivityIndicator size="small" color="#18181b" />
          <Text style={styles.loadingText}>Loading feed…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error && products.length === 0) {
    const stagingSignInRequired = stagingCatalogRequiresSignIn(userId, catalogErrorCode);
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <StatusBar barStyle="dark-content" />
        {renderHeader()}
        <View nativeID={feedPanelId} {...feedPanel} style={styles.center}>
          <Ionicons name="alert-circle-outline" size={44} color="#dc2626" />
          <Text accessibilityRole="alert" style={styles.errorTitle}>
            {stagingSignInRequired ? "Sign in to browse Staging" : "Unable to load feed"}
          </Text>
          <Text style={styles.errorText}>
            {stagingSignInRequired ? "Use a staging test account to continue." : "Try again to reload your feed."}
          </Text>
          <Pressable accessibilityRole="button" style={styles.retryButton}
            onPress={stagingSignInRequired ? () => router.push("/sign-in") : refresh}>
            <Text style={styles.retryButtonText}>{stagingSignInRequired ? "Sign in" : "Try again"}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* App Header with Segmented Control */}
      {renderHeader()}

      <View nativeID={feedPanelId} {...feedPanel} style={styles.panel}>
        <ReactionReadNotice />

        <FlatList
          data={displayedProducts}
          keyExtractor={(item) => String(item.id)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={renderProductItem}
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#ffffff",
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

