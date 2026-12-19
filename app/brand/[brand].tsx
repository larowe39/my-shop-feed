import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRoute, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BrowseCatalogStatus } from "../../components/BrowseCatalogStatus";
import { ListingPriceSort } from "../../components/ListingPriceSort";
import { ProductGrid } from "../../components/ProductGrid";
import { type Product, useProducts } from "../../hooks/ProductsContext";
import { trackEvent } from "../../lib/analytics";
import { hasSortableListingPrices, sortListingsByPrice, type ListingSortOrder } from "../../lib/listingPrice";

export default function BrandProductsScreen() {
  const router = useRouter();
  const route = useRoute();
  const { products, loading, error, refresh } = useProducts();
  const [listingOrder, setListingOrder] = useState<ListingSortOrder>("default");
  // The navigator's route value is already decoded. The search-params hook
  // decodes again, which would turn a literal %20 in a brand name into a space.
  const param = (route.params as { brand?: unknown } | undefined)?.brand;
  const brand = Array.isArray(param) ? param[0] : param;
  const brandName = typeof brand === "string" ? brand.trim() : "";
  const brandProducts = useMemo(() => products.filter((product) => product.brand.trim().toLowerCase() === brandName.toLowerCase()), [products, brandName]);

  const canSort = !loading && !error && hasSortableListingPrices(brandProducts);
  const orderedProducts = useMemo(() => canSort && listingOrder !== "default"
    ? sortListingsByPrice(brandProducts, listingOrder) : brandProducts, [canSort, listingOrder, brandProducts]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Pressable style={styles.back} accessibilityRole="button" accessibilityLabel="Back from brand"
          onPress={() => router.canGoBack() ? router.back() : router.replace("/search")}><Ionicons name="chevron-back" size={21} color="#111" /><Text style={styles.backText}>Back</Text></Pressable>
        <Text style={styles.eyebrow}>BRAND EDIT</Text>
        <Text accessibilityRole="header" style={styles.title}>{brandName || "Brand"}</Text>
        {!loading && !error && <Text style={styles.count}>{brandProducts.length} {brandProducts.length === 1 ? "product" : "products"}</Text>}
        <View style={styles.grid}>
          {canSort && (
            <View style={styles.sortSection}>
              <ListingPriceSort label="Sort brand listings" defaultLabel="Default order" order={listingOrder} onChange={setListingOrder} />
            </View>
          )}
          {loading || error ? <BrowseCatalogStatus loading={loading} onRetry={() => void refresh()} /> : (
            <ProductGrid products={orderedProducts} onPressProduct={(product: Product) => { trackEvent({ eventType: "product_open", productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "brand" } }); router.push(`/${encodeURIComponent(product.id)}`); }} onImpression={(product) => trackEvent({ eventType: "product_impression", productId: product.id, sellerId: product.user_id ?? null, category: product.category, metadata: { source: "brand" } })} emptyTitle="No products from this brand" emptyDescription="Explore another brand or browse the full catalog." />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 22, paddingBottom: 40 },
  back: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 30 },
  backText: { color: "#111", fontSize: 14 },
  eyebrow: { color: "#777", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
  title: { color: "#111", fontSize: 32, fontWeight: "800", marginTop: 8 },
  count: { color: "#777", fontSize: 14, marginTop: 8 },
  grid: { marginTop: 22 },
  sortSection: { marginBottom: 14 },
});