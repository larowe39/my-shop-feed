import { collectionSignInHref } from "../../lib/authReturn";
import { collectionBackPlan } from "../../lib/collectionBack";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BrandFilterChips } from "../../components/BrandFilterChips";
import { CategorySearchBar } from "../../components/CategorySearchBar";
import { BrowseCatalogStatus, BrowsePhotoRefresh } from "../../components/BrowseCatalogStatus";
import { ListingPriceSort } from "../../components/ListingPriceSort";
import { ProductGrid } from "../../components/ProductGrid";
import { FeedSavedPhotoOrganizer } from "../../components/FeedSavedPhotoOrganizer";
import type { CollectionTouch } from "../../lib/privateCollectionDrop";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
import { relatedPhotoPreview } from "../../lib/relatedListings";
import { TAGGED_PHOTO_COMPOSER } from "../../lib/taggedComposerMode";

const CATEGORY_PHOTO_WALL = process.env.EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_WALL === "1";
const CENTERED_CATEGORY_SELECTION = process.env.EXPO_PUBLIC_PENCHANT_CENTERED_CATEGORY_SELECTION === "1";
const CATEGORY_PHOTO_GESTURES = CATEGORY_PHOTO_WALL && TAGGED_PHOTO_COMPOSER &&
  process.env.EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_GESTURES === "1";
const CATEGORY_DOUBLE_TAP_LIKE = CATEGORY_PHOTO_GESTURES && (Platform.OS === "web" ||
  process.env.EXPO_PUBLIC_PENCHANT_NATIVE_GRID_DOUBLE_TAP_LIKE === "1");
const CATEGORY_INDEPENDENT_COLLECTIONS = CATEGORY_PHOTO_GESTURES &&
  process.env.EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS === "1";
const CATEGORY_COLLECTION_HOLD =
  TAGGED_PHOTO_COMPOSER && process.env.EXPO_PUBLIC_PENCHANT_CATEGORY_COLLECTION_HOLD === "1";
import {
  getCategoryInfo,
  categoryDisplaysPost,
} from "../../constants/categories";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useAuth } from "../../hooks/AuthContext";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { trackEvent } from "../../lib/analytics";
import { approvedCollectionCaptionWords, collectionCaptionContainsWords, normalizeSearchQuery, searchPhotoCaptionExcerpt } from "../../lib/searchRanking";
import { PHOTO_POST_CAPTION_ENABLED } from "../../lib/photoPostCaption";
import { sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";
import { canSortDiscoveryPrices } from "../../lib/discoveryPricePresentation";

export default function CategoryProductsScreen() {
  const params = useLocalSearchParams<{ category?: string; brand?: string }>();
  const categoryParam = params.category ?? "all";
  const initialBrand = params.brand ?? "";
  const { user } = useAuth();
  return <CategoryProductsContent key={JSON.stringify([user?.id ?? null, categoryParam, initialBrand])}
    categoryParam={categoryParam} initialBrand={initialBrand} viewerId={user?.id} />;
}

function CategoryProductsContent({ categoryParam, initialBrand, viewerId }: {
  categoryParam: string; initialBrand: string; viewerId?: string;
}) {
  const router = useRouter();
  const navigation = useNavigation();
  const { products, loading, error, catalogErrorCode, refresh, savedIds, savedReadStatus, isSavePending,
    likedIds, likesReadStatus, isLikePending, setProductLiked } = useProducts();
  const { canShowSeller, status: blocksStatus, retry: retrySellerBlocks } = useSellerBlocks();
  const checkingWallVisibility = CATEGORY_PHOTO_WALL && blocksStatus === "loading";
  const wallVisibilityFailed = CATEGORY_PHOTO_WALL && blocksStatus === "error";
  const [organizing, setOrganizing] = useState<{ id: string; touch?: CollectionTouch } | null>(null);
  const stagingSignInRequired = !loading && stagingCatalogRequiresSignIn(viewerId, catalogErrorCode);
  const [selectedBrand, setSelectedBrand] = useState<string>(initialBrand);
  const categorySearch = useRef<React.ComponentRef<typeof TextInput>>(null);
  const checkButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const refreshButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const seenImpressions = useRef(new Set<string>());
  const catalogRetryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const emptyBrowseId = useId();
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [listingOrder, setListingOrder] = useState<ListingSortOrder>("default");
  const catalogRetry = useBrowseCatalogRetry({
    loading, failed: !!error, refresh, primary: categorySearch,
    emptySuccess: checkButton, successAction: refreshButton, failureFallback: catalogRetryButton,
    scope: JSON.stringify([viewerId, categoryParam, selectedBrand, searchQuery, listingOrder]),
  });
  const rememberListingFocus = useListingReturnFocus(JSON.stringify([
    viewerId, categoryParam, selectedBrand, searchQuery, listingOrder,
  ]));

  const categoryInfo = useMemo(
    () => getCategoryInfo(categoryParam),
    [categoryParam]
  );

  // Filter products for this category case-insensitively using keyword & alias mapping
  const categoryProducts = useMemo(() => {
    return products.filter((p) => categoryDisplaysPost(p, categoryParam) &&
      (!CATEGORY_PHOTO_WALL || (!checkingWallVisibility && !wallVisibilityFailed &&
        canShowSeller(p.user_id) && relatedPhotoPreview(p) !== null)));
  }, [products, categoryParam, checkingWallVisibility, wallVisibilityFailed, canShowSeller]);

  // Extract unique brands for this category
  const brands = useMemo(() => {
    const brandNames = new Map<string, string>();
    for (const p of categoryProducts) {
      const b = (p.brand ?? "").trim();
      if (b && !brandNames.has(b.toLowerCase())) brandNames.set(b.toLowerCase(), b);
    }
    return Array.from(brandNames.values()).sort((a, b) => a.localeCompare(b));
  }, [categoryProducts]);

  const categorySearchRows = useMemo(() => categoryProducts.map((product) => ({
    product,
    brandKey: (product.brand ?? "").trim().toLowerCase(),
    titleText: normalizeSearchQuery(product.title ?? ""),
    brandText: normalizeSearchQuery(product.brand ?? ""),
    captionWords: approvedCollectionCaptionWords(product, PHOTO_POST_CAPTION_ENABLED),
  })), [categoryProducts]);

  // Normalize search text, but keep the brand chip's exact identity and the
  // existing order. Explicit price sort (below) still wins over catalog order.
  const query = normalizeSearchQuery(searchQuery);
  const visibleProducts = useMemo(() => {
    const brand = selectedBrand.trim().toLowerCase();
    const queryWords = query.split(" ");
    return categorySearchRows.filter(({ brandKey, titleText, brandText, captionWords }) =>
      (!brand || brandKey === brand) && (!query || titleText.includes(query) || brandText.includes(query) ||
        collectionCaptionContainsWords(captionWords, queryWords))
    ).map(({ product }) => product);
  }, [categorySearchRows, selectedBrand, query]);

  const canSort = !CATEGORY_PHOTO_WALL && !loading && !error && canSortDiscoveryPrices(visibleProducts);
  const orderedProducts = useMemo(() => canSort && listingOrder !== "default"
    ? sortListingsByPrice(visibleProducts, listingOrder) : visibleProducts, [canSort, listingOrder, visibleProducts]);

  const canGesturePhoto = (item: Product) => Boolean(viewerId) &&
    !loading && !error && !catalogRetry.retrying && blocksStatus === "ready" &&
    canShowSeller(item.user_id) && Boolean(relatedPhotoPreview(item));
  const canOrganize = (item: Product) => (CATEGORY_COLLECTION_HOLD || CATEGORY_INDEPENDENT_COLLECTIONS) &&
    canGesturePhoto(item) && (CATEGORY_INDEPENDENT_COLLECTIONS ||
      (savedReadStatus === "ready" && savedIds.includes(item.id) && !isSavePending(item.id)));
  const canDoubleTap = (item: Product) => CATEGORY_DOUBLE_TAP_LIKE && likesReadStatus === "ready" && canGesturePhoto(item);
  const organizingPhoto = organizing
    ? orderedProducts.find((item) => item.id === organizing.id && canOrganize(item))
    : undefined;
  useFocusEffect(useCallback(() => () => setOrganizing(null), []));
  useLayoutEffect(() => {
    if (organizing && !organizingPhoto) setOrganizing(null);
  }, [organizing, organizingPhoto]);

  const hasActiveFilters = Boolean(
    selectedBrand.trim() || searchQuery.trim()
  );

  const leaveCategory = () => {
    const plan = collectionBackPlan(navigation.getState(), router.canGoBack(), "category", categoryParam, initialBrand);
    if (plan.action === "dismiss-to-hub") router.dismissTo("/categories");
    else if (plan.action === "dismiss") router.dismiss(plan.count);
    else if (plan.action === "back") router.back();
    else router.replace("/categories");
  };

  const handleResetFilters = () => {
    if (Platform.OS === "web") categorySearch.current?.focus();
    setSelectedBrand("");
    setSearchQuery("");
  };

  const browseElsewhere = categoryInfo.id !== "all";
  const browseAllFromEmpty: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]> = (event) => {
    rememberListingFocus(event.target, emptyBrowseId);
    router.push({ pathname: "/category/[category]", params: { category: "all" } });
  };

  const emptyTitle = hasActiveFilters
    ? CATEGORY_PHOTO_WALL ? "No photos match these filters" : "No posts match these filters"
    : `No ${categoryInfo.name} ${CATEGORY_PHOTO_WALL ? "photos" : "posts"} yet`;

  const emptyDescription = hasActiveFilters
    ? "Try a different search or clear the brand filter."
    : browseElsewhere
      ? "Browse all photos to discover posts outside this category."
      : "Photos will appear here as people post them.";

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.wrapper} testID="category-photos-screen">
        {/* Top Header */}
        <View style={styles.header}>
          <Pressable
            style={styles.backButton}
            onPress={leaveCategory}
            accessibilityRole="button"
            accessibilityLabel="Back from category"
          >
            <Ionicons name="chevron-back" size={24} color="#111" />
          </Pressable>

          {!CENTERED_CATEGORY_SELECTION && (
            <View style={styles.headerTitles}>
              <Text accessibilityRole="header" aria-level={1} style={styles.headerCategoryName}>
                {categoryInfo.name.toUpperCase()}
              </Text>
              <Text style={styles.headerSubtitle}>{categoryInfo.subtitle}</Text>
            </View>
          )}

          <View style={styles.headerRightPlaceholder} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {CENTERED_CATEGORY_SELECTION && (
            <View testID="centered-category-selection" style={styles.centeredSelection}>
              {!!selectedBrand && <Text style={styles.selectionContext}>{categoryInfo.name}</Text>}
              <Text accessibilityRole="header" aria-level={1} accessibilityLiveRegion="polite" aria-live="polite"
                style={styles.currentSelection}>{selectedBrand || categoryInfo.name}</Text>
              {!selectedBrand && <Text style={styles.headerSubtitle}>{categoryInfo.subtitle}</Text>}
            </View>
          )}
          {/* Search Bar */}
          <View style={styles.searchSection}>
            <CategorySearchBar
              inputRef={categorySearch}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={`Search in ${categoryInfo.name}...`}
            />
          </View>

          {/* Brand Filter Chips (if 2+ brands exist) */}
          {brands.length > 1 && (
            <View style={styles.brandSection}>
              <Text style={styles.sectionLabel}>FILTER BY BRAND</Text>
              <BrandFilterChips
                brands={brands}
                selectedBrand={selectedBrand}
                onSelectBrand={setSelectedBrand}
              />
            </View>
          )}

          {/* Results Summary Meta */}
          <View style={styles.resultsMetaRow}>
            {!loading && !error && !checkingWallVisibility && !wallVisibilityFailed && <Text style={styles.resultsCount}>
              {visibleProducts.length}{" "}
              {CATEGORY_PHOTO_WALL
                ? visibleProducts.length === 1 ? "photo" : "photos"
                : visibleProducts.length === 1 ? "post" : "posts"}
            </Text>}

            {!loading && !error && !catalogRetry.retrying && orderedProducts.length > 0 &&
              <BrowsePhotoRefresh controlRef={refreshButton} onRefresh={catalogRetry.retry} />}

            {hasActiveFilters && (
              <Pressable
                onPress={handleResetFilters}
                style={styles.resetFiltersButton}
                accessibilityRole="button"
                accessibilityLabel="Clear all filters"
              >
                <Text style={styles.resetFiltersText}>Reset filters</Text>
              </Pressable>
            )}
          </View>

          {canSort && (
            <View style={styles.sortSection}>
              <ListingPriceSort label="Sort category listings" defaultLabel="Default order" order={listingOrder} onChange={setListingOrder} />
            </View>
          )}

          {/* Product Grid or Loading */}
          {wallVisibilityFailed && !loading && !error && !catalogRetry.retrying ? (
            <View style={styles.sortSection}>
              <Text accessibilityRole="alert">Couldn’t check which category photos you can view.</Text>
              <BrowsePhotoRefresh controlRef={refreshButton} onRefresh={retrySellerBlocks} label="Retry category photos" />
            </View>
          ) : loading || error || catalogRetry.retrying || checkingWallVisibility ? (
            <BrowseCatalogStatus loading={loading || checkingWallVisibility} retrying={catalogRetry.retrying} retryingText="Checking photos…"
              retryRef={catalogRetryButton} onRetry={catalogRetry.retry}
              onStagingSignIn={stagingSignInRequired ? () => router.push(collectionSignInHref("category", categoryParam)) : undefined} />
          ) : (
            <ProductGrid
              products={orderedProducts}
              seenImpressionsRef={seenImpressions}
              photoFirst={!canSort || listingOrder === "default"}
              photoWall={CATEGORY_PHOTO_WALL}
              onOpenFocus={rememberListingFocus}
              photoOrganizerActions={CATEGORY_PHOTO_GESTURES}
              canHoldPhoto={canOrganize}
              onHoldPhoto={(item, touch) => {
                if (canOrganize(item)) setOrganizing({ id: item.id, touch: CATEGORY_INDEPENDENT_COLLECTIONS ? touch : undefined });
              }}
              canDoubleTapPhoto={canDoubleTap}
              onDoubleTapPhoto={CATEGORY_DOUBLE_TAP_LIKE ? async (item) => {
                if (!canDoubleTap(item) || isLikePending(item.id)) return false;
                if (likedIds.includes(item.id)) return true;
                return await setProductLiked(item.id) === "updated";
              } : undefined}
              photoCaptionExcerpt={PHOTO_POST_CAPTION_ENABLED && query.length >= 3
                ? (item) => searchPhotoCaptionExcerpt(item, query) : undefined}
              onPressProduct={(product: Product) => {
                trackEvent({
                  eventType: "product_open",
                  productId: product.id,
                  sellerId: product.user_id ?? null,
                  category: product.category ?? null,
                  metadata: { source: "category" },
                });
                router.push(`/${encodeURIComponent(String(product.id))}`);
              }}
              onImpression={(product: Product) =>
                trackEvent({
                  eventType: "product_impression",
                  productId: product.id,
                  sellerId: product.user_id ?? null,
                  category: product.category ?? null,
                  metadata: { source: "category" },
                })
              }
              emptyTitle={emptyTitle}
              emptyDescription={emptyDescription}
              emptyActionLabel={hasActiveFilters ? "Clear Filters" : browseElsewhere ? "Browse all photos" : undefined}
              emptyActionNativeID={!hasActiveFilters && browseElsewhere ? emptyBrowseId : undefined}
              emptyCheckLabel="Check for category photos" emptyCheckRef={checkButton} onEmptyCheck={catalogRetry.retry}
              onEmptyAction={hasActiveFilters ? handleResetFilters : browseElsewhere ? browseAllFromEmpty : undefined}
            />
          )}
        </ScrollView>
      </View>
      {viewerId && organizingPhoto && (
        <FeedSavedPhotoOrganizer key={JSON.stringify([viewerId, organizingPhoto.id])}
          accountId={viewerId} product={organizingPhoto} independent={CATEGORY_INDEPENDENT_COLLECTIONS}
          dragStart={organizing?.touch} onClose={() => setOrganizing(null)} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  wrapper: {
    flex: 1,
    width: "100%",
    maxWidth: 960,
    alignSelf: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f5f5f5",
  },
  centeredSelection: { alignItems: "center", width: "100%", marginBottom: 18, gap: 4 },
  currentSelection: { fontSize: 26, fontWeight: "800", textAlign: "center", color: "#111", maxWidth: "100%" },
  selectionContext: { color: "#555", fontSize: 12, textAlign: "center", fontWeight: "600" },
  headerTitles: {
    flex: 1,
    alignItems: "center",
    marginHorizontal: 12,
  },
  headerCategoryName: {
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 1.2,
    textAlign: "center",
    color: "#111",
  },
  headerSubtitle: {
    fontSize: 11,
    textAlign: "center",
    color: "#666",
    fontWeight: "500",
    marginTop: 1,
  },
  headerRightPlaceholder: {
    width: 44,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  searchSection: {
    marginBottom: 12,
  },
  brandSection: {
    marginBottom: 12,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: "#999",
    marginBottom: 4,
  },
  sortSection: { marginBottom: 14 },
  resultsMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  resultsCount: {
    fontSize: 13,
    fontWeight: "700",
    color: "#222",
  },
  resetFiltersButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  resetFiltersText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#666",
    textDecorationLine: "underline",
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 13,
    color: "#888",
    fontWeight: "500",
  },
});
