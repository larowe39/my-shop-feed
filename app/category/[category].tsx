import { collectionSignInHref } from "../../lib/authReturn";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import React, { useId, useMemo, useRef, useState } from "react";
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
import {
  getCategoryInfo,
  matchProductCategory,
} from "../../constants/categories";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useAuth } from "../../hooks/AuthContext";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { trackEvent } from "../../lib/analytics";
import { approvedCollectionCaptionText, normalizeSearchQuery, searchPhotoCaptionExcerpt } from "../../lib/searchRanking";
import { PHOTO_POST_CAPTION_ENABLED } from "../../lib/photoPostCaption";
import { hasSortableListingPrices, sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";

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
  const { products, loading, error, catalogErrorCode, refresh } = useProducts();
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
    return products.filter((p) =>
      matchProductCategory(p.category, categoryParam)
    );
  }, [products, categoryParam]);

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
    captionText: approvedCollectionCaptionText(product, PHOTO_POST_CAPTION_ENABLED),
  })), [categoryProducts]);

  // Normalize search text, but keep the brand chip's exact identity and the
  // existing order. Explicit price sort (below) still wins over catalog order.
  const query = normalizeSearchQuery(searchQuery);
  const visibleProducts = useMemo(() => {
    const brand = selectedBrand.trim().toLowerCase();
    return categorySearchRows.filter(({ brandKey, titleText, brandText, captionText }) =>
      (!brand || brandKey === brand) && (!query || titleText.includes(query) || brandText.includes(query) ||
        (query.length >= 3 && captionText.includes(query)))
    ).map(({ product }) => product);
  }, [categorySearchRows, selectedBrand, query]);

  const canSort = !loading && !error && hasSortableListingPrices(visibleProducts);
  const orderedProducts = useMemo(() => canSort && listingOrder !== "default"
    ? sortListingsByPrice(visibleProducts, listingOrder) : visibleProducts, [canSort, listingOrder, visibleProducts]);

  const hasActiveFilters = Boolean(
    selectedBrand.trim() || searchQuery.trim()
  );

  const leaveCategory = () => {
    const stack = navigation.getState();
    const current = stack?.routes[stack.index];
    if (!current || !router.canGoBack()) {
      router.replace("/categories");
      return;
    }
    let prior = stack.index - 1;
    while (prior >= 0) {
      const route = stack.routes[prior];
      const params = route.params as { category?: string; brand?: string } | undefined;
      // The sign-in/setup continuation can leave behind a second copy of the
      // same collection or its form. Neither is a useful Back destination.
      const sameCategory = route.name === current.name && params?.category === categoryParam &&
        (params?.brand ?? "") === initialBrand;
      if (route.name !== "sign-in" && route.name !== "onboarding" && !sameCategory) break;
      prior--;
    }
    if (prior < 0) router.dismissTo("/categories");
    else if (prior === stack.index - 1) router.back();
    else router.dismiss(stack.index - prior);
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
    ? "No posts match these filters"
    : `No ${categoryInfo.name} posts yet`;

  const emptyDescription = hasActiveFilters
    ? "Try a different search or clear the brand filter."
    : browseElsewhere
      ? "Browse all photos to discover posts outside this category."
      : "Photos will appear here as people post them.";

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.wrapper}>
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

          <View style={styles.headerTitles}>
            <Text accessibilityRole="header" aria-level={1} style={styles.headerCategoryName}>
              {categoryInfo.name.toUpperCase()}
            </Text>
            <Text style={styles.headerSubtitle}>
              {categoryInfo.subtitle}
            </Text>
          </View>

          <View style={styles.headerRightPlaceholder} />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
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
            {!loading && !error && <Text style={styles.resultsCount}>
              {visibleProducts.length}{" "}
              {visibleProducts.length === 1 ? "post" : "posts"}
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
          {loading || error || catalogRetry.retrying ? (
            <BrowseCatalogStatus loading={loading} retrying={catalogRetry.retrying} retryingText="Checking photos…"
              retryRef={catalogRetryButton} onRetry={catalogRetry.retry}
              onStagingSignIn={stagingSignInRequired ? () => router.push(collectionSignInHref("category", categoryParam)) : undefined} />
          ) : (
            <ProductGrid
              products={orderedProducts}
              seenImpressionsRef={seenImpressions}
              photoFirst={!canSort || listingOrder === "default"}
              onOpenFocus={rememberListingFocus}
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
