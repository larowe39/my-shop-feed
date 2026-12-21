import { FOOD_DRINK_DISCOVERY_PILOT } from "../../lib/discoveryTaxonomy";
import { PAGED_DISCOVERY_WALL } from "../../hooks/usePagedDiscoveryPhoto";
import { SafeAreaView } from "react-native-safe-area-context";
import { FollowStatusNotice } from "../../components/FollowStatusNotice";
import { avatarImageUrl } from "../../lib/avatarImageUrl";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useFeedRankingClock } from "../../hooks/use-feed-ranking-clock";
import { useAuth } from "../../hooks/AuthContext";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter, useScrollToTop } from "expo-router";
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CATEGORIES, publicDiscoveryDisplaysPost } from "../../constants/categories";
import { type Product, type SellerProfile, useProducts } from "../../hooks/ProductsContext";
import { sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";
import { canSortDiscoveryPrices } from "../../lib/discoveryPricePresentation";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { searchSignInHref, sellerSignInHref } from "../../lib/authReturn";
import { trackEvent } from "../../lib/analytics";
import { PHOTO_POST_CAPTION_ENABLED } from "../../lib/photoPostCaption";
import { recentSearchesStore } from "../../lib/recentSearches";
import { normalizeSearchQuery, prepareProductSearchGroups, rankSearchSellers, searchPhotoCaptionExcerpt } from "../../lib/searchRanking";
import { rankDiscoveryFeed } from "../../lib/discoveryFeed";
import { useDiscoveryCatalogPages } from "../../hooks/useDiscoveryCatalogPages";
import { listingMediaPolicy } from "../../lib/listingMediaPolicy";
import type { ProductModeration } from "../../lib/moderation";
import { suggestUnfollowedSellers, visibleBrandNames } from "../../lib/searchSuggestions";
import { sellerSearchRpc } from "../../lib/sellerSearchMode";
import { supabase } from "../../lib/supabase";
import { ListingPriceSort } from "../../components/ListingPriceSort";
import { ProductGrid } from "../../components/ProductGrid";
import type { CollectionTouch } from "../../lib/privateCollectionDrop";
import { INDEPENDENT_PRIVATE_COLLECTIONS } from "../../lib/privateCollectionPilot";
import { relatedPhotoPreview } from "../../lib/relatedListings";
import { FeedSavedPhotoOrganizer } from "../../components/FeedSavedPhotoOrganizer";
import { TAGGED_PHOTO_COMPOSER } from "../../lib/taggedComposerMode";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { takeSearchEntryFocus } from "../../lib/searchEntryFocus";

const DISCOVER_DOUBLE_TAP_LIKE = TAGGED_PHOTO_COMPOSER && (Platform.OS === "web"
  ? process.env.EXPO_PUBLIC_PENCHANT_DISCOVER_WEB_DOUBLE_TAP_LIKE === "1"
  : process.env.EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE === "1");
const DISCOVER_COLLECTION_WEB_DRAG = Platform.OS === "web" &&
  process.env.EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_WEB_DRAG === "1";
const DISCOVER_COLLECTION_HOLD = TAGGED_PHOTO_COMPOSER && process.env.EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_HOLD === "1";

const RESULT_FILTERS = [
  { id: "all", label: "All" },
  { id: "products", label: "Photos" },
  { id: "sellers", label: "Creators" },
  { id: "categories", label: "Categories" },
  { id: "brands", label: "Brands" },
] as const;

// React Native exposes a header; React Native Web also receives the hierarchy.
const searchHeading = (level: 1 | 2) => ({
  accessibilityRole: "header" as const,
  ...(Platform.OS === "web" ? { "aria-level": level } : {}),
});

type ResultFilter = typeof RESULT_FILTERS[number]["id"];
type LaterDiscoveryPhoto = Pick<Product, "id" | "title" | "category" | "brand" | "image_url" | "user_id" | "created_at"> & {
  product_moderation?: ProductModeration | ProductModeration[] | null;
};
function discoveryPageModeration(row: LaterDiscoveryPhoto) {
  return Array.isArray(row.product_moderation) ? row.product_moderation[0] ?? null : row.product_moderation ?? null;
}
type SearchRetryKind = "products" | "sellers";
type SearchPressEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>>[0];

export default function SearchScreen() {
  const { user } = useAuth();
  // A fresh account session must not retain input, filters or recent terms
  // from a different account while the secure store is loading.
  return <SearchContent key={user?.id ?? "guest"} />;
}

function SearchContent() {
  const router = useRouter();
  const { discovery } = useLocalSearchParams<{ discovery?: string }>();
  const prioritizeCreators = discovery === "creators";
  const rankingTime = useFeedRankingClock();
  const viewer = useAuth().user;
  const viewerId = viewer?.id;
  const accentSellerRpc = sellerSearchRpc({
    projectUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    accentEnabled: process.env.EXPO_PUBLIC_ENABLE_ACCENT_SELLER_SEARCH,
    trialEnabled: process.env.EXPO_PUBLIC_ENABLE_STAGING_SELLER_INDEX_TRIAL,
    trialViewerId: process.env.EXPO_PUBLIC_STAGING_SELLER_INDEX_TRIAL_VIEWER_ID,
    viewerEmail: viewer?.email,
    viewerId,
  });
  const { canShowSeller, status: blocksStatus } = useSellerBlocks();
  const {
    products: catalogProducts, sellerProfiles, followingIds, followsStatus, toggleFollow, isFollowPending,
    likedIds, likesReadStatus, isLikePending, setProductLiked, savedIds, savedReadStatus, isSavePending, affinityLookup, loading: productsLoading, error: catalogError, catalogErrorCode, catalogSearchIncomplete, refresh,
  } = useProducts();
  const products = useMemo(() => FOOD_DRINK_DISCOVERY_PILOT
    ? catalogProducts.filter(publicDiscoveryDisplaysPost) : catalogProducts, [catalogProducts]);
  // A catalog failure is not an empty collection or a confirmed miss.
  const catalogUnavailable = !!catalogError;
  const stagingSignInRequired = stagingCatalogRequiresSignIn(viewerId, catalogErrorCode);
  const blockedListingsPending = blocksStatus === "loading" || blocksStatus === "error";
  const catalogPending = catalogUnavailable || productsLoading;
  const [input, setInput] = useState("");
  const inputControl = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [query, setQuery] = useState("");
  const normalizedInput = normalizeSearchQuery(input);
  const inputIsAhead = !!normalizedInput && normalizedInput !== query;
  const sellerQueryLength = Array.from(query).length;
  const canLookUpSellers = sellerQueryLength >= 2;
  const [resultFilter, setResultFilter] = useState<ResultFilter>("all");
  const allResultTypes = useRef<React.ComponentRef<typeof Pressable>>(null);
  const searchScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The bar still scrolls away. Reselecting the active Search tab gets it
  // back without resetting the draft query or the discoveries already read.
  useScrollToTop(searchScroll);
  const [productOrder, setProductOrder] = useState<ListingSortOrder>("default");
  const browseFocusPrefix = useId();
  const searchFieldId = `${browseFocusPrefix}-search-field`;
  const rememberListingFocus = useListingReturnFocus(
    JSON.stringify([viewerId, resultFilter, query, productOrder]), 0, searchFieldId,
  );
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "web") return;
    const source = takeSearchEntryFocus(viewerId);
    if (!source) return;

    // Let the regular listing return restore any surviving result first.
    let frame = 0;
    let attempts = 0;
    const cancel = () => cancelAnimationFrame(frame);
    const restore = () => {
      const active = document.activeElement;
      const hidden = '[aria-hidden="true"], [inert]';
      if (active && active !== document.body && active !== source && active.isConnected &&
          active.getClientRects().length && !active.closest(hidden)) return;
      const target: unknown = inputControl.current;
      if (target instanceof HTMLElement && target.getClientRects().length && !target.closest(hidden)) {
        target.focus({ preventScroll: true });
      } else if (++attempts < 8) {
        frame = requestAnimationFrame(restore);
      }
    };
    frame = requestAnimationFrame(restore);
    document.addEventListener("keydown", cancel, true);
    document.addEventListener("pointerdown", cancel, true);
    return () => {
      cancel();
      document.removeEventListener("keydown", cancel, true);
      document.removeEventListener("pointerdown", cancel, true);
    };
  }, [viewerId]));
  const [sellerRetry, setSellerRetry] = useState(0);
  const [sellerRetryQuery, setSellerRetryQuery] = useState("");
  const [retryingCatalog, setRetryingCatalog] = useState(false);
  const retryCatalogLock = useRef(false);
  const retryCatalogControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryFocus = useRef<{ kind: SearchRetryKind; scope: string; button: HTMLElement } | null>(null);
  const [sellerResults, setSellerResults] = useState<{
    query: string; attempt: number; matches: SellerProfile[]; failed?: boolean;
  }>({ query: "", attempt: 0, matches: [] });
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [recentSearchNotice, setRecentSearchNotice] = useState<string | null>(null);
  const recentAction = useRef(0);
  const [followFeedback, setFollowFeedback] = useState<Record<string, string | undefined>>({});
  const [suggestionConfirmation, setSuggestionConfirmation] = useState<{ name: string; sellerId: string } | null>(null);
  const suggestionFocus = useRef<HTMLElement | null>(null);
  const suggestionConfirmationId = `${browseFocusPrefix}-follow-confirmation`;
  const lastTrackedQuery = useRef("");

  useEffect(() => {
    let live = true;
    const action = recentAction.current;
    void recentSearchesStore.load(viewerId).then((items) => {
      if (live && action === recentAction.current) setRecentSearches(items);
    });
    return () => { live = false; };
  }, [viewerId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!normalizedInput) {
        setQuery("");
        setSellerResults({ query: "", attempt: 0, matches: [] });
        return;
      }
      setQuery(normalizedInput);
    }, 350);
    return () => clearTimeout(timer);
  }, [normalizedInput]);

  const usePagedDiscover = process.env.EXPO_PUBLIC_PENCHANT_PAGED_DISCOVER === "1" && !!viewerId;
  const wallEnabled = usePagedDiscover && PAGED_DISCOVERY_WALL;
  const indexedSearch = useMemo(() => prepareProductSearchGroups(
    wallEnabled ? products.filter((product) => product.moderation?.status !== "pending") : products, {
      includeApprovedCaptions: PHOTO_POST_CAPTION_ENABLED,
    }), [products, wallEnabled]);
  const { matches: productResults, partialMatches } = useMemo(() => indexedSearch(catalogPending ? "" : query),
    [catalogPending, indexedSearch, query]);
  const captionExcerpt = PHOTO_POST_CAPTION_ENABLED
    ? (product: Product) => searchPhotoCaptionExcerpt(product, query) : undefined;
  const productResultCount = productResults.length + partialMatches.length;
  const photoResultWall = wallEnabled && resultFilter === "products";
  const canShowPhotoInWall = useCallback((item: Pick<Product, "image_url" | "moderation" | "user_id">) =>
    Boolean(relatedPhotoPreview(item)) && canShowSeller(item.user_id), [canShowSeller]);
  const visiblePhotoMatches = useMemo(() => {
    if (!photoResultWall || blockedListingsPending) return { rows: [], partial: false };
    const exact = productResults.filter(canShowPhotoInWall);
    return exact.length ? { rows: exact, partial: false } : { rows: partialMatches.filter(canShowPhotoInWall), partial: true };
  }, [photoResultWall, blockedListingsPending, productResults, partialMatches, canShowPhotoInWall]);
  const canSortProducts = resultFilter === "products" && !photoResultWall && canSortDiscoveryPrices(productResults);
  const orderedProducts = useMemo(() => canSortProducts && productOrder !== "default"
    ? sortListingsByPrice(productResults, productOrder) : productResults, [canSortProducts, productOrder, productResults]);
  const catalogBrands = useMemo(() => visibleBrandNames(products), [products]);
  const brandResults = useMemo(() => {
    if (!query || catalogPending) return [];
    return catalogBrands
      .filter((brand) => normalizeSearchQuery(brand).includes(query))
      .sort((a, b) => (normalizeSearchQuery(a).startsWith(query) ? -1 : 1) - (normalizeSearchQuery(b).startsWith(query) ? -1 : 1));
  }, [catalogPending, catalogBrands, query]);
  const categoryResults = useMemo(() => {
    if (!query) return [];
    return CATEGORIES.filter((category) =>
      [category.id, category.name, ...category.keywords].some((value) => normalizeSearchQuery(value).includes(query))
    );
  }, [query]);
  // Search Explore takes the first six cards from the same discovery ranker as Home.
  const laterPhotos = useDiscoveryCatalogPages<LaterDiscoveryPhoto>({
    enabled: usePagedDiscover, ownerId: viewerId, canShow: (photo) => {
      const moderation = discoveryPageModeration(photo);
      if (typeof photo.title !== "string" || typeof photo.category !== "string" ||
          typeof photo.image_url !== "string" || !photo.image_url.trim() ||
          !publicDiscoveryDisplaysPost({ category: photo.category, moderation })) return false;
      return wallEnabled ? canShowPhotoInWall({ ...photo, moderation })
        : listingMediaPolicy(moderation) === "visible" &&
          (!moderation?.status || moderation.status === "approved") && canShowSeller(photo.user_id);
    },
  });
  const discoveryProducts = useMemo(() => {
    const base = rankDiscoveryFeed(products, {
      affinityLookup, likedIds, savedIds, followingIds, currentUserId: viewerId, nowMs: rankingTime,
    });
    if (!usePagedDiscover) return base.slice(0,6);
    const initialPhotos = wallEnabled ? base.filter(canShowPhotoInWall) : base;
    const initial = new Set(initialPhotos.map((photo) => photo.id));
    return [...initialPhotos, ...laterPhotos.rows.filter((photo) => !initial.has(photo.id)).map((photo): Product => ({
      ...photo, price: null, url: null, moderation: discoveryPageModeration(photo),
    }))];
  }, [products, affinityLookup, likedIds, savedIds, followingIds, viewerId, rankingTime, usePagedDiscover, wallEnabled, canShowPhotoInWall, laterPhotos.rows]);
  const [organization, setOrganization] = useState<{ id: string; touch?: CollectionTouch } | null>(null);
  const organizingId = organization?.id;
  const dismissOrganization = useCallback(() => setOrganization(null), []);
  const canUseWallGestures = wallEnabled && !inputIsAhead && (!query || photoResultWall);
  const canOrganizePhoto = (item: Product) => DISCOVER_COLLECTION_HOLD && canUseWallGestures &&
    Boolean(viewerId) && blocksStatus === "ready" && !productsLoading && !catalogError &&
    (INDEPENDENT_PRIVATE_COLLECTIONS ||
      (savedReadStatus === "ready" && savedIds.includes(item.id) && !isSavePending(item.id))) &&
    Boolean(relatedPhotoPreview(item)) && canShowSeller(item.user_id);
  const canLikeByTouch = (item: Product) => DISCOVER_DOUBLE_TAP_LIKE && canUseWallGestures &&
    Boolean(viewerId) && blocksStatus === "ready" && !productsLoading && !catalogError &&
    likesReadStatus === "ready" && Boolean(relatedPhotoPreview(item)) && canShowSeller(item.user_id);
  const gestureRows = query ? visiblePhotoMatches.rows : discoveryProducts;
  const organizingPhoto = organizingId ? gestureRows.find((item) =>
    item.id === organizingId && canOrganizePhoto(item)) : undefined;
  const likeWallPhoto = async (item: Product) => {
    if (!canLikeByTouch(item) || isLikePending(item.id)) return false;
    if (likedIds.includes(item.id)) return true;
    return await setProductLiked(item.id) === "updated";
  };
  const holdWallPhoto = (item: Product, touch?: CollectionTouch) => {
    if (canOrganizePhoto(item)) setOrganization({ id: item.id, touch: DISCOVER_COLLECTION_WEB_DRAG ? touch : undefined });
  };
  useFocusEffect(useCallback(() => dismissOrganization, [dismissOrganization]));
  useLayoutEffect(() => {
    if (organizingId && !organizingPhoto) dismissOrganization();
  }, [organizingId, organizingPhoto, dismissOrganization]);

  // A fully filtered catalog can have many valid cursor pages with no
  // visible photos. Try a bounded amount before asking for more interaction.
  const maxAutomaticPages = 3;
  const autoPageStarts = useRef(0);
  useEffect(() => {
    if (wallEnabled && !query && !inputIsAhead && !catalogPending && !blockedListingsPending && discoveryProducts.length < 12 &&
        laterPhotos.more && !laterPhotos.loading && !laterPhotos.unavailable &&
        autoPageStarts.current < maxAutomaticPages) {
      autoPageStarts.current++;
      void laterPhotos.loadMore();
    }
  }, [wallEnabled,query,inputIsAhead,catalogPending,blockedListingsPending,discoveryProducts.length,laterPhotos.more,laterPhotos.loading,laterPhotos.unavailable,laterPhotos.loadMore]);
  const onExploreScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!usePagedDiscover || query || inputIsAhead || catalogPending || (wallEnabled && blockedListingsPending) || !laterPhotos.more ||
        laterPhotos.loading || laterPhotos.unavailable) return;
    const {contentOffset,contentSize,layoutMeasurement} = event.nativeEvent;
    if (contentSize.height-contentOffset.y-layoutMeasurement.height < 400) void laterPhotos.loadMore();
  };
  const suggestedBrands = catalogBrands.slice(0, 6);
  const sellerSuggestionsPending = Boolean(viewerId && followsStatus !== "ready");
  const suggestedSellers = useMemo(() => sellerSuggestionsPending ? []
    // Keep an optimistic follow in its current slot until the write settles.
    : suggestUnfollowedSellers(products, sellerProfiles, viewerId, followingIds.filter((id) => !isFollowPending(id))),
  [products, sellerProfiles, viewerId, followingIds, isFollowPending, sellerSuggestionsPending]);

  useEffect(() => {
    if (!canLookUpSellers || inputIsAhead) return;
    const abort = new AbortController();
    const fetchSellers = async () => {
      const safeQuery = query.replace(/[%,]/g, " ");
      const literal = supabase
        .from("user_profiles")
        .select("user_id, display_name, avatar_url, bio")
        .or(`display_name.ilike.%${safeQuery}%,bio.ilike.%${safeQuery}%`)
        .limit(20)
        .abortSignal(abort.signal);
      // Keep literal/bio search available, including when the staging RPC
      // hasn't been installed yet. Do not query it for a guest or production.
      const accent = accentSellerRpc && sellerQueryLength <= 80
        ? supabase.rpc(accentSellerRpc, { search_query: query }, { get: true })
            .abortSignal(abort.signal)
        : null;
      const responses = await Promise.allSettled([accent, literal]);
      if (abort.signal.aborted) return;
      const usable = responses.flatMap((response) =>
        response.status === "fulfilled" && response.value && !response.value.error &&
        Array.isArray(response.value.data) ? [response.value.data as SellerProfile[]] : []);
      if (!usable.length) {
        setSellerResults({ query, attempt: sellerRetry, matches: [], failed: true });
        return;
      }
      const merged = new Map<string, SellerProfile>();
      for (const candidate of usable) {
        for (const seller of candidate) {
          if (seller?.user_id && typeof seller.display_name === "string" &&
              !merged.has(seller.user_id)) {
            merged.set(seller.user_id, seller);
          }
        }
      }
      setSellerResults({ query, attempt: sellerRetry, matches: rankSearchSellers([...merged.values()], query) });
    };
    void fetchSellers();
    return () => abort.abort();
  }, [accentSellerRpc, canLookUpSellers, inputIsAhead, query, sellerQueryLength, sellerRetry]);

  const submitSearch = async () => {
    const normalized = normalizeSearchQuery(input);
    if (!normalized) return;
    setQuery(normalized);
    const action = ++recentAction.current;
    setRecentSearchNotice(null);
    if (!viewerId) return;
    try {
      setRecentSearches(await recentSearchesStore.save(viewerId, input));
    } catch {
      // Search itself succeeded. Don't claim the device remembered it.
      if (action === recentAction.current) setRecentSearchNotice("This search couldn’t be added to your recent searches.");
    }
  };

  const recentFocusOrigin = (event: SearchPressEvent) => {
    const target = event.target;
    const button = Platform.OS === "web" && target instanceof HTMLElement
      ? target.closest<HTMLElement>('[role="button"]') : null;
    return button && button === document.activeElement ? button : null;
  };

  const restoreRecentFocus = (origin: HTMLElement | null) => {
    if (!origin || document.activeElement !== origin) return;
    const field: unknown = inputControl.current;
    if (field instanceof HTMLElement && field.getClientRects().length &&
        !field.closest('[aria-hidden="true"], [inert]')) field.focus({ preventScroll: true });
  };

  const selectRecentSearch = (value: string, event: SearchPressEvent) => {
    restoreRecentFocus(recentFocusOrigin(event));
    setInput(value);
    setQuery(normalizeSearchQuery(value));
  };

  const removeRecentSearch = async (event: SearchPressEvent, value?: string) => {
    const origin = recentFocusOrigin(event);
    const action = ++recentAction.current;
    setRecentSearchNotice(null);
    try {
      const next = await (value === undefined
        ? recentSearchesStore.clear(viewerId)
        : recentSearchesStore.remove(viewerId, value));
      // Move focus only on a confirmed write that is still relevant, and
      // only if the viewer hasn't already moved elsewhere.
      if (action === recentAction.current) restoreRecentFocus(origin);
      setRecentSearches(next);
    } catch {
      if (action === recentAction.current) setRecentSearchNotice(
        value === undefined ? "Couldn’t clear recent searches on this device. Try again."
          : "Couldn’t remove that recent search on this device. Try again.",
      );
    }
  };

  const openProduct = (product: Product) => {
    if (viewerId) void trackEvent({ eventType: "search_result_open", expectedViewerId: viewerId,
      productId: product.id, metadata: { source: "search", result_type: "product", target_id: product.id } });
    if (wallEnabled && !query && !products.some((photo) => photo.id === product.id)) {
      router.push({ pathname: "/[id]", params: { id: product.id, fromDiscover: "1" } });
    } else router.push(`/${encodeURIComponent(product.id)}`);
  };

  const trackSearchImpression = (product: Product) => {
    if (viewerId) void trackEvent({ eventType: "product_impression", expectedViewerId: viewerId,
      productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "search" } });
  };

  const openSeller = (seller: SellerProfile) => {
    if (viewerId) void trackEvent({ eventType: "search_result_open", expectedViewerId: viewerId,
      sellerId: seller.user_id, metadata: { source: "search", result_type: "seller", target_id: seller.user_id } });
    router.push(`/seller/${encodeURIComponent(seller.user_id)}`);
  };

  const browseFocusId = (type: "seller" | "brand" | "category", key: string) =>
    `${browseFocusPrefix}-${type}-${encodeURIComponent(key)}`;
  const browseResultPress = (type: "brand" | "category", key: string) => ({
    nativeID: browseFocusId(type, key),
    onPress: (event: Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>>[0]) => {
      rememberListingFocus(event.target, browseFocusId(type, key));
      router.push(`/${type}/${encodeURIComponent(key)}`);
    },
  });
  const renderSeller = (seller: SellerProfile, fromSuggestions = false) => {
    const avatar = avatarImageUrl(seller.avatar_url);
    const sellerId = seller.user_id;
    const name = seller.display_name?.trim() || "Creator";
    const pending = isFollowPending(sellerId);
    const following = followingIds.includes(sellerId) && !(fromSuggestions && pending);
    const canChangeFollow = followsStatus === "ready" || followsStatus === "signed_out";
    const feedback = followFeedback[sellerId];
    return (
      <View key={sellerId}>
        <View style={styles.sellerRow}>
          <Pressable style={styles.sellerIdentity}
            nativeID={browseFocusId("seller", sellerId)}
            onPress={(event) => {
              rememberListingFocus(event.target, browseFocusId("seller", sellerId));
              openSeller(seller);
            }}
            accessibilityRole="button" accessibilityLabel={`Open creator ${name}`}>
            {avatar ? <Image source={{ uri: avatar }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Ionicons name="person" size={16} color="#777" /></View>}
            <View style={styles.sellerCopy}>
              <Text style={styles.sellerName} numberOfLines={1}>{name}</Text>
              {!!seller.bio && <Text style={styles.sellerBio} numberOfLines={1}>{seller.bio}</Text>}
            </View>
          </Pressable>
          {canChangeFollow && <Pressable
            style={[styles.followButton, following && styles.followingButton]}
            accessibilityRole="button"
            accessibilityLabel={`${following ? "Unfollow" : "Follow"} ${name}`}
            accessibilityState={{ disabled: pending }}
            disabled={pending}
            onPress={async (event) => {
              const target = event.target;
              const trigger = fromSuggestions && Platform.OS === "web" && target instanceof HTMLElement
                ? target.closest<HTMLElement>('[role="button"]') : null;
              const ownedFocus = trigger && trigger === document.activeElement ? trigger : null;
              setFollowFeedback((previous) => ({ ...previous, [sellerId]: undefined }));
              if (fromSuggestions) setSuggestionConfirmation(null);
              const result = await toggleFollow(sellerId);
              if (result === "updated" && fromSuggestions && !following) {
                suggestionFocus.current = ownedFocus;
                setSuggestionConfirmation({ name, sellerId });
              }
              if (result === "error") {
                const verb = following ? "unfollow" : "follow";
                setFollowFeedback((previous) => ({ ...previous, [sellerId]: `Couldn’t ${verb} this seller. Try again.` }));
              }
              if (result === "auth_required") router.push(sellerSignInHref(sellerId));
            }}
          >
            <Text style={[styles.followText, following && styles.followingText]}>{following ? "Following" : "Follow"}</Text>
          </Pressable>}
        </View>
        {!!feedback && <Text accessibilityRole="alert" style={styles.followError}>{feedback}</Text>}
      </View>
    );
  };

  useLayoutEffect(() => {
    const trigger = suggestionFocus.current;
    suggestionFocus.current = null;
    if (Platform.OS !== "web" || query || inputIsAhead || !trigger) return;
    const current = document.activeElement;
    // A disappearing suggestion may leave focus on the body. Do not steal it
    // from another control the shopper moved to while the request was pending.
    if (current !== document.body && current !== trigger) return;
    const message = document.getElementById(suggestionConfirmationId);
    if (message?.getClientRects().length && !message.closest('[aria-hidden="true"], [inert]')) {
      message.focus({ preventScroll: true });
    }
  }, [inputIsAhead, query, suggestionConfirmation, suggestionConfirmationId]);

  const sellerLoading = canLookUpSellers && (sellerResults.query !== query || sellerResults.attempt !== sellerRetry);
  const sellerUnavailable = canLookUpSellers && !sellerLoading && sellerResults.failed;
  const visibleSellers = !canLookUpSellers || sellerLoading
    ? [] : sellerResults.matches.filter((seller) => canShowSeller(seller.user_id)).slice(0, 20);
  // Wait for comparable counts without restarting the seller lookup when the
  // local catalog or seller visibility changes. Never record the search text.
  useEffect(() => {
    if (!viewerId || !canLookUpSellers || inputIsAhead || sellerLoading || sellerUnavailable ||
        catalogPending || catalogSearchIncomplete || blockedListingsPending || lastTrackedQuery.current === query) return;
    lastTrackedQuery.current = query;
    void trackEvent({
      eventType: "search_query",
      expectedViewerId: viewerId,
      metadata: {
        source: "search",
        result_count: productResultCount + visibleSellers.length + brandResults.length + categoryResults.length,
        product_result_count: productResultCount,
        seller_result_count: visibleSellers.length,
        brand_result_count: brandResults.length,
        category_result_count: categoryResults.length,
      },
    });
  }, [viewerId, query, canLookUpSellers, inputIsAhead, sellerLoading, sellerUnavailable, catalogPending, catalogSearchIncomplete, blockedListingsPending,
    productResultCount, visibleSellers.length, brandResults.length, categoryResults.length]);
  const counts: Record<ResultFilter, number> = {
    all: productResultCount + visibleSellers.length + brandResults.length + categoryResults.length,
    categories: categoryResults.length,
    brands: brandResults.length,
    sellers: visibleSellers.length,
    products: photoResultWall ? visiblePhotoMatches.rows.length : productResultCount,
  };
  const shows = (type: Exclude<ResultFilter, "all">) => resultFilter === "all" || resultFilter === type;
  const waitingForResults = (shows("sellers") && sellerLoading) ||
    ((shows("products") || shows("brands")) && productsLoading);
  const catalogRelevant = !query || shows("products") || shows("brands");
  const partialProductMatches = !!query && !inputIsAhead && shows("products") && catalogSearchIncomplete;
  const noVisiblePhotos = shows("products") && !catalogPending && !blockedListingsPending && products.length === 0;
  const retryingSellers = !!query && sellerRetryQuery === query && sellerLoading;
  const retryScope = JSON.stringify([input, query, resultFilter]);

  useLayoutEffect(() => {
    const origin = retryFocus.current;
    if (!origin) return;
    if (origin.scope !== retryScope) {
      retryFocus.current = null;
      return;
    }
    const pending = origin.kind === "products" ? retryingCatalog || productsLoading : retryingSellers;
    if (pending) return;
    retryFocus.current = null;
    const failed = origin.kind === "products" ? catalogUnavailable || partialProductMatches : sellerUnavailable;
    if (document.activeElement !== origin.button && document.activeElement !== document.body) return;
    const target: unknown = !failed ? inputControl.current
      : origin.kind === "products" && !origin.button.isConnected ? retryCatalogControl.current : null;
    if (target instanceof HTMLElement && target.getClientRects().length &&
        !target.closest('[aria-hidden="true"], [inert]')) target.focus({ preventScroll: true });
  }, [catalogUnavailable, partialProductMatches, productsLoading, retryingCatalog, retryingSellers, retryScope, sellerUnavailable]);

  const rememberRetryFocus = (kind: SearchRetryKind, event: SearchPressEvent) => {
    const target = event.target;
    const button = Platform.OS === "web" && target instanceof HTMLElement
      ? target.closest<HTMLElement>('[role="button"]') : null;
    retryFocus.current = button && button === document.activeElement
      ? { kind, scope: retryScope, button } : null;
  };

  const retryCatalogSearch = async (event: SearchPressEvent) => {
    if (retryCatalogLock.current || productsLoading) return;
    retryCatalogLock.current = true;
    rememberRetryFocus("products", event);
    setRetryingCatalog(true);
    try {
      await refresh();
    } finally {
      retryCatalogLock.current = false;
      setRetryingCatalog(false);
    }
  };

  const retrySellerSearch = (event: SearchPressEvent) => {
    if (sellerLoading) return;
    rememberRetryFocus("sellers", event);
    setSellerRetryQuery(query);
    setSellerRetry((value) => value + 1);
  };

  const updateInput = (value: string) => {
    const nextQuery = normalizeSearchQuery(value);
    if (nextQuery !== query) setSellerRetryQuery("");
    setInput(value);
    if (!nextQuery) {
      setQuery("");
      setResultFilter("all");
      setProductOrder("default");
    }
  };

  const clearSearch = () => {
    if (Platform.OS === "web") inputControl.current?.focus();
    updateInput("");
  };

  const showAllResults = () => {
    const all = allResultTypes.current;
    if (Platform.OS === "web" && all instanceof HTMLElement) all.focus();
    setResultFilter("all");
  };

  const selectedResultLabel = RESULT_FILTERS.find(({ id }) => id === resultFilter)?.label.toLowerCase();
  const showCreatorShelf = !catalogPending && (
    prioritizeCreators || suggestedSellers.length > 0 || (sellerSuggestionsPending && products.some((product) => product.user_id))
  );
  const creatorSuggestions = showCreatorShelf && (
    <View style={styles.section}>
      <Text {...searchHeading(2)} style={styles.sectionLabel}>CREATORS TO FOLLOW</Text>
      <FollowStatusNotice />
      {suggestedSellers.map((seller) => renderSeller(seller, true))}
      {prioritizeCreators && !blockedListingsPending && !sellerSuggestionsPending && suggestedSellers.length === 0 && (
        <Text style={styles.emptyText}>No suggested creators yet. Try searching for a creator by name or browse posts below.</Text>
      )}
    </View>
  );

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      <ScrollView ref={searchScroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        onScroll={usePagedDiscover ? onExploreScroll : undefined} scrollEventThrottle={32}>
        <Text style={styles.eyebrow}>PENCHANT</Text>
        <Text {...searchHeading(1)} style={styles.title}>SEARCH & DISCOVER</Text>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color="#777" accessible={false} />
          <TextInput
            ref={inputControl} nativeID={searchFieldId}
            accessibilityLabel="Search photos, creators, categories, and brands"
            value={input} onChangeText={updateInput} onSubmitEditing={submitSearch} returnKeyType="search"
            placeholder="Photos, creators, categories, brands" placeholderTextColor="#696969"
            autoCorrect={false} autoCapitalize="none" maxLength={120} style={styles.input}
          />
          {!!input && (
            <Pressable onPress={clearSearch} accessibilityRole="button"
              accessibilityLabel="Clear search" style={styles.clearInput}>
              <Ionicons name="close-circle" size={18} color="#666" accessible={false} />
            </Pressable>
          )}
        </View>

        {(!wallEnabled || !!query) && <SellerListingStatus />}
        {catalogRelevant && stagingSignInRequired && (
          <View style={styles.catalogNotice}>
            <Text accessibilityRole="alert" style={styles.catalogNoticeTitle}>Sign in to search Staging photos</Text>
            <Text style={styles.emptyText}>Use a staging test account to see photos and brands.</Text>
            <Pressable accessibilityRole="button" style={styles.emptyButton} onPress={() => router.push(searchSignInHref)}>
              <Text style={styles.emptyButtonText}>Sign in</Text>
            </Pressable>
          </View>
        )}
        {catalogRelevant && !stagingSignInRequired && (catalogUnavailable || retryingCatalog || (partialProductMatches && !productsLoading)) && (
          <View style={styles.catalogNotice}>
            {retryingCatalog
              ? <Text accessibilityLiveRegion="polite" style={styles.catalogNoticeTitle}>Checking photo results…</Text>
              : <Text accessibilityRole="alert" style={styles.catalogNoticeTitle}>{catalogUnavailable
                ? "Couldn’t load photos and brands right now." : "Some product matches couldn’t be checked."}</Text>}
            <Text style={styles.emptyText}>{catalogUnavailable || !partialProductMatches
              ? "You can still browse categories and search for creators."
              : "You can still find photos by caption or brand. Retry to check product names and models."}</Text>
            <Pressable ref={retryCatalogControl} accessibilityRole="button"
              accessibilityLabel={partialProductMatches && !catalogUnavailable ? "Retry product matches" : "Retry photo search"} accessibilityState={{ busy: retryingCatalog, disabled: retryingCatalog }}
              aria-busy={retryingCatalog} disabled={Platform.OS !== "web" && retryingCatalog}
              onPress={(event) => void retryCatalogSearch(event)} style={styles.emptyButton}>
              <Text style={styles.emptyButtonText}>{retryingCatalog ? "Retrying…"
                : partialProductMatches && !catalogUnavailable ? "Retry product matches" : "Retry photo search"}</Text>
            </Pressable>
          </View>
        )}
        {recentSearchNotice && (
          <Text accessibilityRole="alert" style={styles.emptyText}>{recentSearchNotice}</Text>
        )}
        {catalogRelevant && !query && !inputIsAhead && productsLoading && <ActivityIndicator color="#111" style={styles.loader} />}
        {inputIsAhead ? (
          <View style={styles.searchUpdating} accessibilityLiveRegion="polite">
            <ActivityIndicator color="#111" />
            <Text style={styles.emptyText}>Updating search results…</Text>
          </View>
        ) : wallEnabled && !query ? (
          <>
            {!catalogPending && !blockedListingsPending && discoveryProducts.length > 0 &&
              <View testID="paged-discover-wall" style={{marginTop:10}}>
                <ProductGrid key={viewerId} photoFirst photoWall products={discoveryProducts.filter(canShowPhotoInWall)}
                  onPressProduct={openProduct} onOpenFocus={rememberListingFocus}
                  canDoubleTapPhoto={canLikeByTouch} onDoubleTapPhoto={DISCOVER_DOUBLE_TAP_LIKE ? likeWallPhoto : undefined}
                  canHoldPhoto={canOrganizePhoto} onHoldPhoto={holdWallPhoto} photoOrganizerActions emptyTitle="No photos yet"
                  emptyDescription="Photos will appear when people post them." />
              </View>}
            {!catalogPending && !blockedListingsPending && laterPhotos.more && laterPhotos.unavailable &&
              <Pressable accessibilityRole="button" style={styles.emptySecondaryButton} onPress={() => void laterPhotos.loadMore()}>
                <Text style={styles.emptySecondaryText}>Retry more photos</Text>
              </Pressable>}
            {!catalogPending && !blockedListingsPending && laterPhotos.more && !laterPhotos.loading &&
                !laterPhotos.unavailable && discoveryProducts.length < 12 && autoPageStarts.current >= maxAutomaticPages && (
              <Pressable accessibilityRole="button" style={styles.emptySecondaryButton} onPress={() => void laterPhotos.loadMore()}>
                <Text style={styles.emptySecondaryText}>Load more photos</Text>
              </Pressable>
            )}
          </>
        ) : !query ? (
          <>
            {prioritizeCreators && creatorSuggestions}
            {!!recentSearches.length && (
              <View style={styles.section}>
                <View style={styles.sectionHeader}>
                  <Text {...searchHeading(2)} style={styles.historyLabel}>RECENT SEARCHES</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Clear all recent searches" style={styles.clearAll}
                    onPress={(event) => void removeRecentSearch(event)}>
                    <Text style={styles.clearText}>Clear All</Text>
                  </Pressable>
                </View>
                {recentSearches.map((recent) => (
                  <View style={styles.recentRow} key={recent}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Use recent search: ${recent}`}
                      style={styles.recentValue} onPress={(event) => selectRecentSearch(recent, event)}>
                      <Ionicons name="time-outline" size={16} color="#999" accessible={false} />
                      <Text style={styles.recentText} numberOfLines={2}>{recent}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${recent}`} style={styles.clearInput}
                      onPress={(event) => void removeRecentSearch(event, recent)}>
                      <Ionicons name="close" size={16} color="#666" accessible={false} />
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
            {!catalogPending && (!blockedListingsPending || discoveryProducts.length > 0) && <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>EXPLORE</Text><Text style={styles.sectionTitle}>A considered edit of what is here now.</Text><ProductGrid photoFirst products={discoveryProducts} onPressProduct={openProduct} onOpenFocus={rememberListingFocus} onImpression={(product) => trackEvent({ eventType: "product_impression", productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "search_discover" } })} emptyTitle="Nothing to explore yet" emptyDescription="Photos will appear here as people post them." /></View>}
            {usePagedDiscover && !catalogPending && laterPhotos.more && <Pressable accessibilityRole="button"
              disabled={laterPhotos.loading} style={styles.emptySecondaryButton} onPress={() => void laterPhotos.loadMore()}>
              <Text style={styles.emptySecondaryText}>{laterPhotos.loading ? "Loading more photos…" :
                laterPhotos.unavailable ? "Retry more photos" : "Load more discoveries"}</Text>
            </Pressable>}
            {!catalogPending && !!suggestedBrands.length && <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>BRANDS TO KNOW</Text><View style={styles.chips}>{suggestedBrands.map((brand) => <Pressable style={styles.chip} key={brand} accessibilityRole="button" accessibilityLabel={`Browse brand: ${brand}`} {...browseResultPress("brand", brand)}><Text style={styles.chipText}>{brand}</Text></Pressable>)}</View></View>}
            {suggestionConfirmation && followingIds.includes(suggestionConfirmation.sellerId) &&
              <View nativeID={suggestionConfirmationId} accessibilityLiveRegion="polite"
                role={Platform.OS === "web" ? "status" : undefined} tabIndex={Platform.OS === "web" ? -1 : undefined}>
                <Text style={styles.followConfirmation}>Now following {suggestionConfirmation.name}.</Text>
              </View>}
            {!prioritizeCreators && creatorSuggestions}
            <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>CATEGORIES</Text><View style={styles.chips}>{CATEGORIES.slice(0, 8).map((category) => <Pressable style={styles.categoryChip} key={category.id} accessibilityRole="button" accessibilityLabel={`Browse category: ${category.name}`} {...browseResultPress("category", category.id)}><Text style={styles.chipText}>{category.name}</Text></Pressable>)}</View></View>
          </>
        ) : (
          <>
            <View style={styles.resultFilters}>
              {RESULT_FILTERS.map(({ id, label }) => {
                const checked = resultFilter === id;
                return (
                  <Pressable key={id} ref={id === "all" ? allResultTypes : undefined}
                    accessibilityRole="button" accessibilityLabel={id === "all" ? "All result types" : `Filter results to ${label.toLowerCase()}`}
                    accessibilityState={{ selected: checked }} aria-pressed={checked} onPress={() => setResultFilter(id)}
                    style={[styles.resultFilter, checked && styles.resultFilterActive]}>
                    <Text style={[styles.chipText, checked && styles.resultFilterTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!photoResultWall && shows("products") && productResultCount > 0 && !catalogPending && !retryingCatalog &&
              !blockedListingsPending && !stagingSignInRequired && (
                <Pressable accessibilityRole="button" style={styles.emptySecondaryButton}
                  onPress={(event) => void retryCatalogSearch(event)}>
                  <Text style={styles.emptySecondaryText}>Refresh photo results</Text>
                </Pressable>
              )}
            {waitingForResults && <ActivityIndicator color="#111" style={styles.loader} />}
            {photoResultWall && visiblePhotoMatches.rows.length > 0 && (
              <View testID="search-photo-result-wall" style={styles.section}>
                {visiblePhotoMatches.partial && <Text style={styles.emptyText}>Some parts of your search match these photos.</Text>}
                <ProductGrid photoFirst photoWall products={visiblePhotoMatches.rows} onPressProduct={openProduct}
                  onOpenFocus={rememberListingFocus} onImpression={trackSearchImpression}
                  canDoubleTapPhoto={canLikeByTouch} onDoubleTapPhoto={DISCOVER_DOUBLE_TAP_LIKE ? likeWallPhoto : undefined}
                  canHoldPhoto={canOrganizePhoto} onHoldPhoto={holdWallPhoto} photoOrganizerActions
                  emptyTitle="No photos" emptyDescription="" />
              </View>
            )}
            {!photoResultWall && shows("products") && !!productResults.length && <View style={styles.section}>
              <Text {...searchHeading(2)} style={styles.sectionLabel}>PHOTOS</Text>
              {canSortProducts && (
                <ListingPriceSort label="Sort photo results" defaultLabel="Relevance" order={productOrder} onChange={setProductOrder} />
              )}
              <ProductGrid photoFirst={!canSortProducts || productOrder === "default"} products={orderedProducts} photoCaptionExcerpt={captionExcerpt} onPressProduct={openProduct} onOpenFocus={rememberListingFocus}
                onImpression={trackSearchImpression} emptyTitle="No photos" emptyDescription="" />
            </View>}
            {!photoResultWall && shows("products") && partialMatches.length > 0 && (
              <View style={styles.section}>
                <Text {...searchHeading(2)} style={styles.sectionLabel}>PARTIAL MATCHES</Text>
                <Text style={styles.emptyText}>These match only part of your search and are shown by relevance.</Text>
                <ProductGrid photoFirst products={partialMatches} photoCaptionExcerpt={captionExcerpt} onPressProduct={openProduct} onOpenFocus={rememberListingFocus}
                  onImpression={trackSearchImpression} emptyTitle="No photos" emptyDescription="" />
              </View>
            )}
            {shows("sellers") && !!visibleSellers.length && <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>CREATORS</Text><FollowStatusNotice />{visibleSellers.map((seller) => renderSeller(seller))}</View>}
            {shows("sellers") && (sellerUnavailable || retryingSellers) && (
              <View style={styles.catalogNotice}>
                {retryingSellers
                  ? <Text accessibilityLiveRegion="polite" style={styles.catalogNoticeTitle}>Checking creator results…</Text>
                  : <Text accessibilityRole="alert" style={styles.catalogNoticeTitle}>Couldn’t load creator results right now.</Text>}
                <Pressable accessibilityRole="button"
                  accessibilityLabel="Retry creator search" accessibilityState={{ busy: retryingSellers, disabled: retryingSellers }}
                  aria-busy={retryingSellers} disabled={Platform.OS !== "web" && retryingSellers}
                  onPress={retrySellerSearch} style={styles.emptyButton}>
                  <Text style={styles.emptyButtonText}>{retryingSellers ? "Retrying…" : "Retry creator search"}</Text>
                </Pressable>
              </View>
            )}
            {shows("categories") && !!categoryResults.length && <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>CATEGORIES</Text>{categoryResults.map((category) => <Pressable style={styles.resultRow} key={category.id} accessibilityRole="button" accessibilityLabel={`Browse category: ${category.name}`} {...browseResultPress("category", category.id)}><Ionicons name="grid-outline" size={18} color="#111" /><View><Text style={styles.resultTitle}>{category.name}</Text><Text style={styles.resultSubtitle}>{category.subtitle}</Text></View></Pressable>)}</View>}
            {shows("brands") && !!brandResults.length && <View style={styles.section}><Text {...searchHeading(2)} style={styles.sectionLabel}>BRANDS</Text>{brandResults.map((brand) => <Pressable style={styles.resultRow} key={brand} accessibilityRole="button" accessibilityLabel={`Browse brand: ${brand}`} {...browseResultPress("brand", brand)}><Ionicons name="pricetag-outline" size={18} color="#111" /><Text style={styles.resultTitle}>{brand}</Text></Pressable>)}</View>}
            {resultFilter === "sellers" && !canLookUpSellers && (
              <View style={styles.empty}>
                <Text accessibilityLiveRegion="polite" style={styles.emptyTitle}>Type at least two characters to find creators</Text>
                <Text style={styles.emptyText}>You can still search photos, categories, and brands with a shorter term.</Text>
                <Pressable accessibilityRole="button" style={styles.emptyButton} onPress={showAllResults}>
                  <Text style={styles.emptyButtonText}>Show all results</Text>
                </Pressable>
              </View>
            )}
            {counts[resultFilter] === 0 && !waitingForResults && !blockedListingsPending &&
              !(resultFilter === "sellers" && !canLookUpSellers) &&
              !(catalogRelevant && (catalogUnavailable || retryingCatalog)) && !(shows("sellers") && sellerUnavailable) && (
              <View style={styles.empty}>
                <Ionicons name="search-outline" size={34} color="#999" />
                <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.emptyTitle}>
                  {noVisiblePhotos ? "No photos are available to you right now."
                    : partialProductMatches ? "No matches in the results checked so far."
                      : resultFilter === "all" ? `No results for “${query}”` : `No ${selectedResultLabel} match “${query}”`}
                </Text>
                <Text style={styles.emptyText}>
                  {noVisiblePhotos ? "See what’s in other sections or check back for new posts."
                    : resultFilter === "all"
                      ? "Try a broader term, or explore categories and photos."
                      : "Check other result types or try a broader search."}
                </Text>
                <Pressable accessibilityRole="button" style={styles.emptyButton}
                  onPress={resultFilter === "all" ? clearSearch : showAllResults}>
                  <Text style={styles.emptyButtonText}>{resultFilter === "all" ? "Explore" : "Show all results"}</Text>
                </Pressable>
                {shows("products") && !stagingSignInRequired && (
                  <Pressable accessibilityRole="button" style={styles.emptySecondaryButton}
                    onPress={(event) => void retryCatalogSearch(event)}>
                    <Text style={styles.emptySecondaryText}>Check for new photos</Text>
                  </Pressable>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
      {organizingPhoto && viewerId && (
        <FeedSavedPhotoOrganizer key={JSON.stringify([viewerId, organizingPhoto.id])}
          accountId={viewerId} product={organizingPhoto} independent={INDEPENDENT_PRIVATE_COLLECTIONS}
          dragStart={organization?.touch} onClose={dismissOrganization} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 22, paddingBottom: 42 },
  eyebrow: { color: "#777", fontSize: 12, letterSpacing: 2, fontWeight: "700" },
  title: { color: "#111", fontSize: 26, fontWeight: "800", letterSpacing: 1, marginTop: 6, marginBottom: 22 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "#d8d8d8", borderRadius: 10, paddingLeft: 14, paddingRight: 4, minHeight: 52, backgroundColor: "#fafafa" },
  input: { flex: 1, minWidth: 0, color: "#111", fontSize: 16 },
  clearInput: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  section: { marginTop: 30 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionLabel: { color: "#777", fontSize: 11, fontWeight: "800", letterSpacing: 1.5, marginBottom: 12 },
  sectionTitle: { color: "#111", fontSize: 21, fontWeight: "700", marginBottom: 16 },
  historyLabel: { color: "#777", fontSize: 11, fontWeight: "800", letterSpacing: 1.5, flexShrink: 1 },
  clearAll: { minWidth: 44, minHeight: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  clearText: { color: "#555", fontSize: 12 },
  recentRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: "#eee" },
  recentValue: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 5 },
  recentText: { color: "#222", fontSize: 15, flexShrink: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#ddd", paddingHorizontal: 13, paddingVertical: 10, borderRadius: 20 },
  categoryChip: { minHeight: 44, justifyContent: "center", backgroundColor: "#f1f1ef", paddingHorizontal: 13, paddingVertical: 10, borderRadius: 20 },
  chipText: { color: "#222", fontSize: 13, fontWeight: "600" },
  resultFilters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  resultFilter: { minHeight: 44, paddingHorizontal: 13, justifyContent: "center", borderRadius: 22, borderWidth: 1, borderColor: "#ddd" },
  resultFilterActive: { backgroundColor: "#111", borderColor: "#111" },
  resultFilterTextActive: { color: "#fff" },
  sellerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10 },
  sellerIdentity: { minHeight: 44, flex: 1, flexDirection: "row", alignItems: "center", gap: 11 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#eee" },
  avatarFallback: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#eee", alignItems: "center", justifyContent: "center" },
  sellerCopy: { flex: 1 },
  sellerName: { color: "#111", fontWeight: "700", fontSize: 15 },
  sellerBio: { color: "#777", fontSize: 12, marginTop: 3 },
  followButton: { minHeight: 44, justifyContent: "center", borderWidth: 1, borderColor: "#111", paddingHorizontal: 13, paddingVertical: 7, borderRadius: 7 },
  followConfirmation: { color: "#185438", fontSize: 14, marginVertical: 8 },
  followError: { color: "#a62222", fontSize: 13, marginBottom: 8 },
  followingButton: { backgroundColor: "#111" },
  followText: { color: "#111", fontSize: 12, fontWeight: "700" },
  followingText: { color: "#fff" },
  resultRow: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#eee" },
  resultTitle: { color: "#111", fontWeight: "700", fontSize: 15 },
  resultSubtitle: { color: "#777", fontSize: 12, marginTop: 3 },
  catalogNotice: { alignItems: "center", padding: 16, marginTop: 22, backgroundColor: "#f7f7f5", borderRadius: 12 },
  catalogNoticeTitle: { color: "#111", fontWeight: "700", fontSize: 16, textAlign: "center" },
  loader: { marginTop: 18 },
  searchUpdating: { alignItems: "center", marginTop: 26 },
  empty: { alignItems: "center", paddingVertical: 70, paddingHorizontal: 20 },
  emptyTitle: { color: "#111", fontSize: 19, fontWeight: "700", marginTop: 14, textAlign: "center" },
  emptyText: { color: "#777", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  emptyButton: { minHeight: 44, justifyContent: "center", backgroundColor: "#111", paddingHorizontal: 18, paddingVertical: 11, borderRadius: 7, marginTop: 20 },
  emptyButtonText: { color: "#fff", fontWeight: "700" },
  emptySecondaryButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, marginTop: 6 },
  emptySecondaryText: { color: "#07599b", fontWeight: "700" },
});