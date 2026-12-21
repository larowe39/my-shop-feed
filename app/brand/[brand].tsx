import { collectionSignInHref } from "../../lib/authReturn";
import { collectionBackPlan } from "../../lib/collectionBack";
import { stagingCatalogRequiresSignIn } from "../../lib/stagingEnvironment";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, useRouter } from "expo-router";
import React, { useId, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { BrowseCatalogStatus, BrowsePhotoRefresh } from "../../components/BrowseCatalogStatus";
import { CategorySearchBar } from "../../components/CategorySearchBar";
import { ListingPriceSort } from "../../components/ListingPriceSort";
import { ProductGrid } from "../../components/ProductGrid";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useAuth } from "../../hooks/AuthContext";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { trackEvent } from "../../lib/analytics";
import { sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";
import { canSortDiscoveryPrices } from "../../lib/discoveryPricePresentation";
import { approvedCollectionCaptionWords, collectionCaptionContainsWords, normalizeSearchQuery, searchPhotoCaptionExcerpt } from "../../lib/searchRanking";
import { PHOTO_POST_CAPTION_ENABLED } from "../../lib/photoPostCaption";

export default function BrandProductsScreen() {
  const route = useRoute();
  // The navigator's route value is already decoded. The search-params hook
  // decodes again, which would turn a literal %20 in a brand name into a space.
  const param = (route.params as { brand?: unknown } | undefined)?.brand;
  const brand = Array.isArray(param) ? param[0] : param;
  const brandName = typeof brand === "string" ? brand.trim() : "";
  const { user } = useAuth();
  return <BrandProductsContent key={JSON.stringify([user?.id ?? null, brandName.toLowerCase()])} brandName={brandName} />;
}

function BrandProductsContent({ brandName }: { brandName: string }) {
  const router = useRouter();
  const navigation = useNavigation();
  const leaveBrand = () => {
    const plan = collectionBackPlan(navigation.getState(), router.canGoBack(), "brand", brandName);
    if (plan.action === "dismiss-to-hub") router.dismissTo("/search");
    else if (plan.action === "dismiss") router.dismiss(plan.count);
    else if (plan.action === "back") router.back();
    else router.replace("/search");
  };
  const { user } = useAuth();
  const { products, loading, error, catalogErrorCode, refresh } = useProducts();
  const stagingSignInRequired = !loading && stagingCatalogRequiresSignIn(user?.id, catalogErrorCode);
  const [listingOrder, setListingOrder] = useState<ListingSortOrder>("default");
  const [search, setSearch] = useState("");
  const query = normalizeSearchQuery(search);
  const brandSearch = useRef<React.ComponentRef<typeof TextInput>>(null);
  const backButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const checkButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const refreshButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const seenImpressions = useRef(new Set<string>());
  const catalogRetryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const catalogRetry = useBrowseCatalogRetry({
    loading, failed: !!error, refresh, primary: brandSearch, fallback: backButton,
    emptySuccess: checkButton, successAction: refreshButton, failureFallback: catalogRetryButton,
    scope: JSON.stringify([user?.id, brandName, search, listingOrder]),
  });
  const clearBrandSearch = () => {
    if (Platform.OS === "web") brandSearch.current?.focus();
    setSearch("");
  };
  const emptyBrowseId = useId();
  const rememberListingFocus = useListingReturnFocus(JSON.stringify([user?.id, brandName, query, listingOrder]));
  const browseAllFromEmpty: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]> = (event) => {
    rememberListingFocus(event.target, emptyBrowseId);
    router.push({ pathname: "/category/[category]", params: { category: "all" } });
  };
  const brandProducts = useMemo(() =>
    products.filter((product) => product.brand?.trim().toLowerCase() === brandName.toLowerCase()),
  [products, brandName]);
  const indexedPosts = useMemo(() => brandProducts.map((product) => ({
    product, title: normalizeSearchQuery(product.title),
    caption: approvedCollectionCaptionWords(product, PHOTO_POST_CAPTION_ENABLED),
  })), [brandProducts]);
  const matches = useMemo(() => {
    if (!query) return brandProducts;
    const words = query.split(" ");
    return indexedPosts.filter(({ title, caption }) => words.every((word) => title.includes(word)) ||
      collectionCaptionContainsWords(caption, words))
      .map(({ product }) => product);
  }, [brandProducts, indexedPosts, query]);

  const catalogReady = !loading && !error;
  const canBrowseElsewhere = products.length > 0 && brandProducts.length === 0;
  const showSearch = catalogReady && (brandProducts.length > 1 || (brandProducts.length > 0 && !!search));
  const canSort = catalogReady && canSortDiscoveryPrices(brandProducts);
  const orderedProducts = useMemo(() => canSort && listingOrder !== "default"
    ? sortListingsByPrice(matches, listingOrder) : matches, [canSort, listingOrder, matches]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Pressable ref={backButton} style={styles.back} accessibilityRole="button" accessibilityLabel="Back from brand"
          onPress={leaveBrand}><Ionicons name="chevron-back" size={21} color="#111" /><Text style={styles.backText}>Back</Text></Pressable>
        <Text style={styles.eyebrow}>BRAND EDIT</Text>
        <Text accessibilityRole="header" style={styles.title}>{brandName || "Brand"}</Text>
        {catalogReady && (
          <Text accessibilityLiveRegion="polite" style={styles.count}>
            {query ? `${matches.length} of ${brandProducts.length} posts` :
              `${brandProducts.length} ${brandProducts.length === 1 ? "post" : "posts"}`}
          </Text>
        )}
        <View style={styles.grid}>
          {showSearch && (
            <View style={styles.sortSection}>
              <CategorySearchBar inputRef={brandSearch} value={search} onChangeText={setSearch} placeholder="Search this brand’s posts" />
            </View>
          )}
          {canSort && (
            <View style={styles.sortSection}>
              <ListingPriceSort label="Sort brand listings" defaultLabel="Default order" order={listingOrder} onChange={setListingOrder} />
            </View>
          )}
          {catalogReady && !catalogRetry.retrying && orderedProducts.length > 0 &&
            <BrowsePhotoRefresh controlRef={refreshButton} onRefresh={catalogRetry.retry} />}
          {loading || error || catalogRetry.retrying ? <BrowseCatalogStatus loading={loading} retrying={catalogRetry.retrying}
            retryingText="Checking photos…" retryRef={catalogRetryButton} onRetry={catalogRetry.retry}
            onStagingSignIn={stagingSignInRequired ? () => router.push(collectionSignInHref("brand", brandName)) : undefined} /> : (
            <ProductGrid products={orderedProducts} seenImpressionsRef={seenImpressions} photoCaptionExcerpt={PHOTO_POST_CAPTION_ENABLED && query.length >= 3
              ? (item) => searchPhotoCaptionExcerpt(item, query) : undefined} photoFirst={!canSort || listingOrder === "default"} onOpenFocus={rememberListingFocus} onPressProduct={(product: Product) => { trackEvent({ eventType: "product_open", productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "brand" } }); router.push(`/${encodeURIComponent(product.id)}`); }} onImpression={(product) => trackEvent({ eventType: "product_impression", productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "brand" } })} emptyTitle={query && brandProducts.length ? "No matches in this brand" : "No posts from this brand"}
              emptyDescription={brandProducts.length > 0 ? (PHOTO_POST_CAPTION_ENABLED ? "Try a different name or caption word." : "Try a different post title.") :
                canBrowseElsewhere ? "Browse photos from other collections." : "Photos will appear here when someone shares a post."}
              emptyActionLabel={brandProducts.length > 0 ? "Clear brand search" : canBrowseElsewhere ? "Browse all photos" : undefined}
              emptyActionNativeID={canBrowseElsewhere ? emptyBrowseId : undefined}
              emptyCheckLabel="Check for brand photos" emptyCheckRef={checkButton} onEmptyCheck={catalogRetry.retry}
              onEmptyAction={brandProducts.length > 0 ? clearBrandSearch : canBrowseElsewhere ? browseAllFromEmpty : undefined} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 22, paddingBottom: 40 },
  back: { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 30 },
  backText: { color: "#111", fontSize: 14 },
  eyebrow: { color: "#777", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: "#111", fontSize: 32, fontWeight: "800", marginTop: 8 },
  count: { color: "#777", fontSize: 14, marginTop: 8 },
  grid: { marginTop: 22 },
  sortSection: { marginBottom: 14 },
});