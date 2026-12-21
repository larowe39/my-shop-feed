import { SafeAreaView } from "react-native-safe-area-context";
import { FollowStatusNotice } from "../../components/FollowStatusNotice";
import { listingMediaPolicy } from "../../lib/listingMediaPolicy";
import { avatarImageUrl } from "../../lib/avatarImageUrl";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { ListingPriceSort } from "../../components/ListingPriceSort";
import { ProductGrid } from "../../components/ProductGrid";
import { CategorySearchBar } from "../../components/CategorySearchBar";
import { BrowsePhotoRefresh } from "../../components/BrowseCatalogStatus";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useAuth } from "../../hooks/AuthContext";
import { useLedgerEntry } from "../../hooks/LedgerEntryContext";
import { sellerSignInHref } from "../../lib/authReturn";
import { collectionBackPlan } from "../../lib/collectionBack";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { createImpressionTracker, trackEvent } from "../../lib/analytics";
import { approvedCollectionCaptionWords, collectionCaptionContainsWords, normalizeSearchQuery, searchPhotoCaptionExcerpt } from "../../lib/searchRanking";
import { PHOTO_POST_CAPTION_ENABLED } from "../../lib/photoPostCaption";
import { sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";
import { canSortDiscoveryPrices } from "../../lib/discoveryPricePresentation";
import { supabase } from "../../lib/supabase";
import { optionalCreatorCount } from "../../lib/optionalCreatorCount";
import { catalogReadWithDeadline } from "../../lib/catalogReadDeadline";


const CREATOR_PROFILE_DEADLINE_MS = 7500;

type SellerProfile = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
};

export default function SellerProfileScreen() {
  const { user } = useAuth();
  const { userId } = useLocalSearchParams<{ userId?: string | string[] }>();
  const sellerId = useMemo(() => {
    const raw = Array.isArray(userId) ? userId[0] : userId;
    return String(raw ?? "").trim();
  }, [userId]);

  return <SellerProfileContent key={`${sellerId}:${user?.id ?? "guest"}`} sellerId={sellerId} />;
}

function readSellerCount(sellerId: string, kind: "followers" | "following", signal: AbortSignal) {
  const [selected, filtered] = kind === "followers"
    ? ["follower_id", "following_id"]
    : ["following_id", "follower_id"];
  return supabase.from("user_follows").select(selected, { count: "exact", head: true })
    .eq(filtered, sellerId).abortSignal(signal);
}

function SellerProfileContent({ sellerId }: { sellerId: string }) {
  const router = useRouter();
  const navigation = useNavigation();
  const { width, fontScale } = useWindowDimensions();
  const stackStats = width < 350 || fontScale >= 1.3;
  const { user } = useAuth();
  const { followingIds, followsStatus, toggleFollow, isFollowPending } = useProducts();
  const { status, blockedSellerIds, pendingSellerId, unconfirmedBlockIds, canShowSeller, setSellerBlocked } = useSellerBlocks();
  const loadController = useRef<AbortController | null>(null);
  const countsController = useRef<AbortController | null>(null);
  const followTap = useRef(false);
  const listingSearch = useRef<React.ComponentRef<typeof TextInput>>(null);
  const listingHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const listingScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const refreshButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const reportCreatorFailure = useRef<React.ComponentRef<typeof Pressable>>(null);
  const ledger = useLedgerEntry();
  const scrollY = useRef(0);
  const restoreListingScroll = useRef(false);
  const pendingListingScroll = useRef<{ id: string; y: number } | null>(null);
  const listingImpressions = useRef(createImpressionTracker());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"unavailable" | "missing" | "sign-in" | null>(null);
  const [followError, setFollowError] = useState<string | null>(null);
  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [followerCount, setFollowerCount] = useState<number | null>(null);
  const [followingCount, setFollowingCount] = useState<number | null>(null);
  const [countsRetrying, setCountsRetrying] = useState(false);
  const [countsRecovered, setCountsRecovered] = useState(false);
  const [blockError, setBlockError] = useState<{ actor: string; seller: string; kind: "error" | "unconfirmed"; text: string } | null>(null);
  const [listingFilter, setListingFilter] = useState("");
  const [listingOrder, setListingOrder] = useState<ListingSortOrder>("default");

  const isFollowing = useMemo(() => {
    return Boolean(sellerId && followingIds.includes(sellerId));
  }, [followingIds, sellerId]);

  const followPending = isFollowPending(sellerId);

  const viewerId = user?.id;
  const countedSellerVisit = useRef(false);
  const isOwnProfile = Boolean(viewerId && sellerId && viewerId === sellerId);
  const isBlocked = blockedSellerIds.has(sellerId);
  const showListings = canShowSeller(sellerId);
  const visibleProducts = useMemo(() => showListings
    ? products.filter((product) => product.user_id === sellerId && canShowSeller(product.user_id))
    : [], [products, sellerId, canShowSeller, showListings]);
  const searchablePosts = useMemo(() => visibleProducts.map((product) => ({
    product,
    titleBrandCategory: normalizeSearchQuery([product.title, product.brand, product.category].filter(Boolean).join(" ")),
    caption: approvedCollectionCaptionWords(product, PHOTO_POST_CAPTION_ENABLED),
  })), [visibleProducts]);
  const listingQuery = normalizeSearchQuery(listingFilter);
  const listingFocusPrefix = useId();
  const listingHeadingId = `${listingFocusPrefix}-posts-heading`;
  const followersFocusId = `${listingFocusPrefix}-followers`;
  const followingFocusId = `${listingFocusPrefix}-following`;
  // The seller screen reloads on return. Only restore focus to a listing that
  // actually renders again after the visibility checks and catalog load.
  const rememberListingFocus = useListingReturnFocus(
    JSON.stringify([sellerId, user?.id, listingQuery, listingOrder]),
    2500, listingHeadingId,
  );
  const matchedProducts = useMemo(() => {
    if (!listingQuery) return visibleProducts;
    const words = listingQuery.split(" ");
    return searchablePosts.filter(({ titleBrandCategory, caption }) =>
      words.every((word) => titleBrandCategory.includes(word)) ||
      collectionCaptionContainsWords(caption, words))
      .map(({ product }) => product);
  }, [listingQuery, searchablePosts, visibleProducts]);
  const canSortCreatorPostsByPrice = canSortDiscoveryPrices(visibleProducts);
  const filteredProducts = !canSortCreatorPostsByPrice || listingOrder === "default"
    ? matchedProducts : sortListingsByPrice(matchedProducts, listingOrder);

  const toggleBlock = async () => {
    setBlockError(null);
    const result = await setSellerBlocked(sellerId, !isBlocked);
    if (user?.id && sellerId && (result === "error" || result === "unconfirmed")) {
      setBlockError({ actor: user.id, seller: sellerId, kind: result, text: result === "unconfirmed"
        ? "Couldn’t confirm this change. Retry the block check before trying again."
        : isBlocked ? "Couldn’t unblock this creator. Try again." : "Couldn’t block this creator. Try again." });
    }
  };

  const loadCounts = useCallback(async (
    currentFollowers: number | null,
    currentFollowing: number | null,
    manualRetry: boolean,
  ) => {
    if (countsController.current) return;
    const attempt = new AbortController();
    countsController.current = attempt;
    setCountsRetrying(true);
    const followWriteWasInProgress = followTap.current;
    const read = (kind: "followers" | "following", previous: number | null) =>
      previous === null
        ? optionalCreatorCount((signal) => readSellerCount(sellerId, kind, signal), attempt.signal)
        : Promise.resolve(previous);
    try {
      const isCurrent = () => !attempt.signal.aborted && countsController.current === attempt;
      const [followers, following] = await Promise.all([
        read("followers", currentFollowers).then((count) => {
          // A refresh may start while a prior follow write is settling.
          if (isCurrent() && !followTap.current && !followWriteWasInProgress) setFollowerCount(count);
          return count;
        }),
        read("following", currentFollowing).then((count) => {
          if (isCurrent()) setFollowingCount(count);
          return count;
        }),
      ]);
      if (isCurrent() && manualRetry && !followTap.current && !followWriteWasInProgress &&
        followers !== null && following !== null) {
        if (Platform.OS === "web" && document.activeElement?.id === `${listingFocusPrefix}-retry-counts`) {
          document.getElementById(currentFollowers === null ? followersFocusId : followingFocusId)?.focus({ preventScroll: true });
        }
        setCountsRecovered(true);
      }
    } finally {
      if (countsController.current === attempt) {
        countsController.current = null;
        setCountsRetrying(false);
      }
    }
  }, [sellerId, listingFocusPrefix, followersFocusId, followingFocusId]);

  const loadSeller = useCallback(
    async (isPullToRefresh = false) => {
      if (!sellerId) {
        setError("missing");
        setLoading(false);
        return;
      }

      countsController.current?.abort();
      countsController.current = null;
      setCountsRetrying(false);
      setCountsRecovered(false);
      loadController.current?.abort();
      const attempt = new AbortController();
      loadController.current = attempt;
      if (!isPullToRefresh) {
        restoreListingScroll.current = pendingListingScroll.current !== null;
        setLoading(true);
      }
      setError(null);

      try {
        const [
          { data: profileData, error: profileError },
          { data: productData, error: productsError },
        ] = await catalogReadWithDeadline((signal) => Promise.all([
          supabase
            .from("user_profiles")
            .select("user_id, display_name, avatar_url, bio")
            .eq("user_id", sellerId)
            .abortSignal(signal)
            .maybeSingle(),
          supabase
            .from("products")
            .select("*, product_moderation(product_id, status, is_blurred, is_hidden)")
            .eq("user_id", sellerId)
            .order("created_at", { ascending: false })
            .abortSignal(signal),
        ]), CREATOR_PROFILE_DEADLINE_MS, attempt.signal);

        if (attempt.signal.aborted) return;
        if (stagingCatalogRequiresSignIn(viewerId, productsError?.code)) {
          setError("sign-in");
          return;
        }
        if (profileError?.code === "22P02") {
          setError("missing");
          return;
        }
        if (profileError || productsError) throw new Error("Seller data not available");

        const typedProducts = ((productData as (Product & { product_moderation?: Product["moderation"] | Product["moderation"][] | null })[] | null) ?? [])
          .map(({ product_moderation, ...product }) => ({
            ...product,
            moderation: Array.isArray(product_moderation) ? product_moderation[0] ?? null : product_moderation ?? null,
          }))
          .filter((product) => isOwnProfile || listingMediaPolicy(product.moderation) !== "hidden");
        if (!profileData && typedProducts.length === 0) {
          setError("missing");
          return;
        }
        setProfile(
          profileData
            ? (profileData as SellerProfile)
            : {
                user_id: sellerId,
                display_name: null,
                avatar_url: null,
                bio: null,
              }
        );
        setProducts(typedProducts);
        // The verified profile and posts render without waiting for optional counts.
        setFollowerCount(null);
        setFollowingCount(null);
        void loadCounts(null, null, false);

      } catch {
        if (!attempt.signal.aborted) setError("unavailable");
      } finally {
        if (!attempt.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [sellerId, isOwnProfile, viewerId, loadCounts]
  );

  useFocusEffect(
    useCallback(() => {
      void loadSeller();
      return () => {
        loadController.current?.abort();
        countsController.current?.abort();
        countsController.current = null;
      };
    }, [loadSeller])
  );

  useEffect(() => {
    // A mounted seller visit can reload its data on Back or refresh.
    // Count only its first verified, visible view for the initiating account.
    if (countedSellerVisit.current || !viewerId || !profile || loading || error || isOwnProfile || !showListings) return;
    countedSellerVisit.current = true;
    void trackEvent({
      eventType: "seller_open", sellerId, expectedViewerId: viewerId,
      metadata: { source: "seller_profile" },
    });
  }, [error, isOwnProfile, loading, profile, sellerId, showListings, viewerId]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadSeller(true);
  }, [loadSeller]);

  const creatorRetry = useBrowseCatalogRetry({
    loading: loading || refreshing,
    failed: !!error,
    refresh: loadSeller,
    scope: JSON.stringify([sellerId, viewerId]),
    primary: listingSearch,
    fallback: listingHeading,
    failureFallback: retryButton,
    successAction: refreshButton,
  });

  const retryCounts = async () => {
    if (countsController.current || refreshing || followTap.current || followPending) return;
    await loadCounts(followerCount, followingCount, true);
  };

  const onToggleFollow = async () => {
    if (!user) {
      router.push(sellerSignInHref(sellerId));
      return;
    }
    if (!sellerId || user.id === sellerId || followsStatus !== "ready" || followPending || followTap.current || countsController.current || refreshing) return;

    followTap.current = true;
    setFollowError(null);
    const delta = isFollowing ? -1 : 1;
    const updateCount = (change: number) => {
      setFollowerCount((prev) => prev === null ? null : Math.max(0, prev + change));
    };
    updateCount(delta);

    try {
      const result = await toggleFollow(sellerId);
      if (result !== "updated") {
        updateCount(-delta);
        if (result === "error") setFollowError("Couldn’t update this follow. Try again.");
      }
    } finally {
      followTap.current = false;
    }
  };

  const clearListingFilter = () => {
    if (Platform.OS === "web") {
      if (listingSearch.current) listingSearch.current.focus();
      else {
        const heading: unknown = listingHeading.current;
        if (heading instanceof HTMLElement) heading.focus();
      }
    }
    setListingFilter("");
  };

  const avatarUri = avatarImageUrl(profile?.avatar_url);
  const creatorName = profile?.display_name?.trim() || "Creator";
  const leaveSeller = () => {
    const plan = collectionBackPlan(navigation.getState(), router.canGoBack(), "userId", sellerId);
    if (plan.action === "dismiss-to-hub") router.dismissTo("/search");
    else if (plan.action === "dismiss") router.dismiss(plan.count);
    else if (plan.action === "back") router.back();
    else router.replace("/search");
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Top App Bar */}
      <View style={styles.navBar}>
        <Pressable style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Back from creator" onPress={leaveSeller}>
          <Ionicons name="chevron-back" size={22} color="#111" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.navTitle} numberOfLines={1}>
          {loading || error ? "Creator Profile" : creatorName}
        </Text>
        <View style={{ width: 60 }} />
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#111" />
          <Text accessibilityLiveRegion="polite" style={styles.muted}>Loading creator profile…</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={styles.errorTitle}>
            {error === "sign-in" ? "Sign in to see this creator’s photos"
              : error === "missing" ? "Creator not found" : "Couldn’t load this creator"}
          </Text>
          <Text style={styles.errorText}>
            {error === "sign-in" ? "You’ll return here after signing in."
              : error === "missing" ? "This profile is unavailable. You can search for another creator."
                : "Try again to reload the creator’s profile and posts."}
          </Text>
          {error === "sign-in" ? (
            <Pressable style={styles.backBtn} accessibilityRole="button" onPress={() => router.push(sellerSignInHref(sellerId))}>
              <Text style={styles.backText}>Sign in</Text>
            </Pressable>
          ) : error === "unavailable" ? (
            <Pressable ref={retryButton} style={styles.backBtn} accessibilityRole="button" onPress={creatorRetry.retry}>
              <Text style={styles.backText}>Retry creator</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.backBtn} accessibilityRole="button" onPress={() => router.dismissTo("/search")}>
              <Text style={styles.backText}>Go to Search</Text>
            </Pressable>
          )}
          {error === "unavailable" && viewerId && ledger && (
            <Pressable ref={reportCreatorFailure} style={styles.backBtn} accessibilityRole="button"
              accessibilityHint="Opens a blank private feedback form. No creator or photo details are attached."
              onPress={() => ledger.open(reportCreatorFailure.current)}>
              <Text style={styles.backText}>Report creator page problem privately</Text>
            </Pressable>
          )}
        </View>
      ) : <ScrollView
        ref={listingScroll}
        scrollEventThrottle={16}
        onScroll={(event) => { scrollY.current = event.nativeEvent.contentOffset.y; }}
        onContentSizeChange={() => {
          const saved = pendingListingScroll.current;
          if (!saved || !listingScroll.current || !restoreListingScroll.current) return;
          restoreListingScroll.current = false;
          pendingListingScroll.current = null;
          if (!filteredProducts.some((product) => product.id === saved.id)) return;
          listingScroll.current.scrollTo({ y: saved.y, animated: false });
        }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {/* Profile Header */}
        <View style={styles.header}>
          <View style={styles.avatarWrapper}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarPlaceholderText}>
                  {creatorName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.profileDetails}>
            <Text accessibilityRole="header" style={styles.name}>{creatorName}</Text>
            {!!profile?.bio && <Text style={styles.bio}>{profile.bio}</Text>}
          </View>
        </View>

        <View style={[styles.statsCard, stackStats && styles.statsCardStacked]}>
          <View style={[styles.statItem, stackStats && styles.statItemStacked]}>
            <Text style={styles.statNumber}>{visibleProducts.length}</Text>
            <Text style={styles.statLabel}>Posts</Text>
          </View>

          <View style={[styles.statDivider, stackStats && styles.statDividerStacked]} />

          <Pressable
            style={({ pressed }) => [
              styles.statItem,
              stackStats && styles.statItemStacked,
              styles.statItemPressable,
              pressed && styles.statItemPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={followerCount === null ? "View followers" : `View ${followerCount} ${followerCount === 1 ? "follower" : "followers"}`}
            nativeID={followersFocusId}
            onPress={(event) => {
              rememberListingFocus(event.target, followersFocusId);
              router.push({
                pathname: "/seller-follows",
                params: { userId: sellerId, type: "followers" },
              });
            }}
          >
            <Text style={styles.statNumber}>{followerCount ?? "–"}</Text>
            <Text style={styles.statLabel}>Followers</Text>
          </Pressable>

          <View style={[styles.statDivider, stackStats && styles.statDividerStacked]} />

          <Pressable
            style={({ pressed }) => [
              styles.statItem,
              stackStats && styles.statItemStacked,
              styles.statItemPressable,
              pressed && styles.statItemPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel={followingCount === null ? "View following" : `View ${followingCount} following`}
            nativeID={followingFocusId}
            onPress={(event) => {
              rememberListingFocus(event.target, followingFocusId);
              router.push({
                pathname: "/seller-follows",
                params: { userId: sellerId, type: "following" },
              });
            }}
          >
            <Text style={styles.statNumber}>{followingCount ?? "–"}</Text>
            <Text style={styles.statLabel}>Following</Text>
          </Pressable>
        </View>

        {/* Action Button: Follow/Following or Edit Profile */}
        {isOwnProfile ? (
          <Pressable
            style={styles.editProfileButton}
            onPress={() => router.push("/edit-profile")}
          >
            <Ionicons name="pencil-outline" size={16} color="#111" />
            <Text style={styles.editProfileButtonText}>Edit Profile</Text>
          </Pressable>
        ) : showListings && (followsStatus === "loading" || followsStatus === "error") ? (
          <FollowStatusNotice />
        ) : showListings ? (
          <Pressable
            style={[
              styles.followButton,
              isFollowing && styles.followingButton,
              (followPending || countsRetrying || refreshing) && styles.buttonDisabled,
            ]}
            disabled={followPending || countsRetrying || refreshing}
            accessibilityRole="button"
            accessibilityLabel={isFollowing ? "Unfollow creator" : "Follow creator"}
            accessibilityState={{ disabled: followPending || countsRetrying || refreshing, busy: followPending }}
            onPress={onToggleFollow}
          >
            {followPending ? (
              <ActivityIndicator
                size="small"
                color={isFollowing ? "#111" : "#fff"}
              />
            ) : (
              <>
                {isFollowing && (
                  <Ionicons
                    name="checkmark-outline"
                    size={16}
                    color="#111"
                    style={{ marginRight: 4 }}
                  />
                )}
                <Text
                  style={[
                    styles.followButtonText,
                    isFollowing && styles.followingButtonText,
                  ]}
                >
                  {isFollowing ? "Following" : "Follow"}
                </Text>
              </>
            )}
          </Pressable>
        ) : null}

        {followError && <Text accessibilityRole="alert" style={styles.errorText}>{followError}</Text>}
        {(followerCount === null || followingCount === null || countsRecovered) && (
          <View style={styles.countNotice}>
            <Text accessibilityLiveRegion="polite" style={styles.muted}>
              {countsRetrying ? "Checking follower and following counts…" : countsRecovered
                ? "Follower and following counts updated." : "Some follower counts are unavailable."}
            </Text>
            {!countsRecovered && <Pressable
              nativeID={`${listingFocusPrefix}-retry-counts`}
              accessibilityRole="button"
              accessibilityState={{ busy: countsRetrying, disabled: countsRetrying || refreshing || followPending }}
              onPress={() => void retryCounts()}
              style={styles.countRetry}
            >
              <Text style={styles.backText}>Retry counts</Text>
            </Pressable>}
          </View>
        )}
        <SellerListingStatus />
        {!!user && !isOwnProfile && !!sellerId && status === "ready" && (
          <View style={styles.blockActions}>
            {isBlocked && <Text accessibilityLiveRegion="polite">Creator blocked. Their posts are hidden for you.</Text>}
            {!isBlocked && unconfirmedBlockIds.has(sellerId) && (
              <Text accessibilityLiveRegion="polite">This creator’s posts are hidden here until the block is confirmed. You can try blocking again.</Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: pendingSellerId != null, busy: pendingSellerId === sellerId }}
              disabled={pendingSellerId != null}
              style={[styles.editProfileButton, pendingSellerId != null && styles.buttonDisabled]}
              onPress={toggleBlock}
            >
              <Text style={styles.editProfileButtonText}>{isBlocked ? "Unblock creator" : "Block creator"}</Text>
            </Pressable>
          </View>
        )}
        {blockError && blockError.actor === user?.id && blockError.seller === sellerId &&
          (blockError.kind === "error" ? status === "ready" : status === "error") && (
            <Text accessibilityRole="alert" style={styles.errorText}>{blockError.text}</Text>
          )}

        {/* Products Section Header */}
        {showListings && <>
        <View style={styles.productsHeader}>
          <Text ref={listingHeading} nativeID={listingHeadingId} {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
            accessibilityRole="header" style={styles.productsTitle}>{isOwnProfile ? "Your posts" : "Posts"}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.productsCount}>
            {listingQuery ? `${filteredProducts.length} of ${visibleProducts.length}` : visibleProducts.length}
          </Text>
        </View>

        {visibleProducts.length > 0 && (
          <CategorySearchBar
            inputRef={listingSearch}
            value={listingFilter}
            onChangeText={setListingFilter}
            placeholder="Search this creator’s posts"
          />
        )}

        {canSortCreatorPostsByPrice && (
          <ListingPriceSort label="Sort creator posts" defaultLabel="Newest first"
            order={listingOrder} onChange={setListingOrder} />
        )}

        <BrowsePhotoRefresh controlRef={refreshButton} onRefresh={creatorRetry.retry} label="Refresh creator posts" />

        {/* 2-Column Product Grid */}
        <ProductGrid
          products={filteredProducts}
          photoCaptionExcerpt={PHOTO_POST_CAPTION_ENABLED && listingQuery.length >= 3
            ? (item) => searchPhotoCaptionExcerpt(item, listingQuery) : undefined}
          focusIdPrefix={listingFocusPrefix}
          onOpenFocus={rememberListingFocus}
          onPressProduct={(product) => {
            const scrollNode: unknown = Platform.OS === "web" ? listingScroll.current?.getScrollableNode() : null;
            const y = Platform.OS === "web" && scrollNode instanceof HTMLElement ? scrollNode.scrollTop : scrollY.current;
            pendingListingScroll.current = { id: product.id, y: Math.max(0, y) };
            trackEvent({
              eventType: "product_open",
              productId: product.id,
              sellerId: product.user_id ?? sellerId,
              category: product.category ?? null,
              metadata: { source: "seller_profile" },
            });
            router.push(`/${encodeURIComponent(String(product.id))}`);
          }}
          onImpression={user ? (product) => {
            listingImpressions.current(product.id, () => {
              void trackEvent({
                eventType: "product_impression",
                productId: product.id,
                sellerId: product.user_id ?? sellerId,
                category: product.category ?? null,
                metadata: { source: "seller_profile" },
                expectedViewerId: user.id,
              });
            });
          } : undefined}
          emptyTitle={listingQuery ? "No posts match" : "No posts yet"}
          emptyDescription={listingQuery ? (PHOTO_POST_CAPTION_ENABLED
            ? "Try a different title, brand, category, or caption word." : "Try a different title, brand, or category.")
            : isOwnProfile ? "Your published posts will appear here." : "This creator hasn’t shared any posts yet."}
          emptyActionLabel={listingQuery ? "Clear post filter" : undefined}
          onEmptyAction={listingQuery ? clearListingFilter : undefined}
        />
        </>}
      </ScrollView>}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  blockActions: { gap: 8 },
  countNotice: { gap: 4 },
  countRetry: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 8 },
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 16,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    backgroundColor: "#fff",
  },
  muted: {
    color: "#666",
    fontSize: 14,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#b00020",
  },
  errorText: {
    color: "#b00020",
    textAlign: "center",
    fontSize: 14,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minWidth: 60,
    minHeight: 44,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111",
  },
  navTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111",
    maxWidth: 180,
    textAlign: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
  },
  avatarWrapper: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderColor: "#e5e5e5",
    overflow: "hidden",
    backgroundColor: "#f5f5f5",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 42,
    backgroundColor: "#f0f0f0",
  },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ececec",
  },
  avatarPlaceholderText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#777",
  },
  profileDetails: {
    flex: 1,
    gap: 6,
  },
  name: {
    fontSize: 22,
    fontWeight: "800",
    color: "#111",
    letterSpacing: -0.3,
  },
  bio: {
    color: "#555",
    fontSize: 14,
    lineHeight: 20,
  },
  statsCard: {
    flexDirection: "row",
    backgroundColor: "#fafafa",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ececec",
    paddingVertical: 14,
    paddingHorizontal: 6,
    alignItems: "center",
  },
  statsCardStacked: {
    flexDirection: "column",
    alignItems: "stretch",
    paddingVertical: 4,
  },
  statItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 44,
    paddingVertical: 4,
  },
  statItemStacked: {
    flex: 0,
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 10,
  },
  statItemPressable: {
    borderRadius: 8,
  },
  statItemPressed: {
    opacity: 0.6,
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: "#e5e5e5",
  },
  statDividerStacked: {
    width: "100%",
    height: 1,
  },
  statNumber: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: "800",
    color: "#111",
  },
  statLabel: {
    flexShrink: 1,
    fontSize: 12,
    color: "#666",
    fontWeight: "600",
  },
  followButton: {
    flexDirection: "row",
    borderRadius: 12,
    backgroundColor: "#111",
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  followingButton: {
    backgroundColor: "#f3f3f3",
    borderWidth: 1,
    borderColor: "#ddd",
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  followButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
  },
  followingButtonText: {
    color: "#111",
  },
  editProfileButton: {
    flexDirection: "row",
    borderRadius: 12,
    backgroundColor: "#fafafa",
    borderWidth: 1,
    borderColor: "#ddd",
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  editProfileButtonText: {
    color: "#111",
    fontWeight: "700",
    fontSize: 15,
  },
  productsHeader: {
    marginTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  productsTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
  },
  productsCount: {
    minWidth: 28,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    color: "#333",
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
});
