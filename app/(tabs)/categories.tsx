// app/(tabs)/categories.tsx
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { CategoryCard } from "../../components/CategoryCard";
import { CategorySearchBar } from "../../components/CategorySearchBar";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import {
  CATEGORIES,
  type CategoryItem,
  getCategoryProductCount,
} from "../../constants/categories";
import { useAuth } from "../../hooks/AuthContext";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { useProducts } from "../../hooks/ProductsContext";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
import { isDiscoveryCategoryVisible } from "../../lib/discoveryTaxonomy";
import { normalizeSearchQuery } from "../../lib/searchRanking";

export default function CategoriesScreen() {
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const columns = width < 350 || fontScale >= 1.3 ? 1 : 2;
  const { user } = useAuth();
  const { products, refresh, loading, error } = useProducts();
  const { status: blocksStatus } = useSellerBlocks();
  const countsAvailable = !loading && !error && (blocksStatus === "ready" || blocksStatus === "signed_out");
  const [filterQuery, setFilterQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [retryingCounts, setRetryingCounts] = useState(false);
  const categorySearch = useRef<React.ComponentRef<typeof TextInput>>(null);
  const retryFocus = useRef<{ button: HTMLElement; viewer?: string } | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || retryingCounts || refreshing || loading) return;
    const origin = retryFocus.current;
    retryFocus.current = null;
    if (!origin || origin.viewer !== user?.id || error) return;
    const field: unknown = categorySearch.current;
    if (field instanceof HTMLElement && field.getClientRects().length &&
        !field.closest('[aria-hidden="true"], [inert]') &&
        (document.activeElement === document.body || document.activeElement === origin.button)) {
      field.focus({ preventScroll: true });
    }
  }, [error, loading, refreshing, retryingCounts, user?.id]);
  const categoryFocusPrefix = useId();
  const rememberCategoryFocus = useListingReturnFocus(JSON.stringify([user?.id, filterQuery]));
  const categoryFocusId = (id: string) => `${categoryFocusPrefix}-category-${id}`;
  type CategoryEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>>[0];

  const onRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  };

  const retryCategoryCounts = async (event: CategoryEvent) => {
    if (refreshing || retryingCounts) return;
    const target = event.target;
    const button = Platform.OS === "web" && target instanceof HTMLElement
      ? target.closest<HTMLElement>('[role="button"]') : null;
    retryFocus.current = button && button === document.activeElement ? { button, viewer: user?.id } : null;
    setRetryingCounts(true);
    try {
      await onRefresh();
    } finally {
      setRetryingCounts(false);
    }
  };

  // Discovery is intentionally curated. Internal canonical classifications and
  // seller-provided labels must not become navigation tiles automatically.
  const allCategories = useMemo(() => {
    return CATEGORIES.filter((category) => isDiscoveryCategoryVisible(category.id));
  }, []);

  // Recategorize only when the visible catalog changes, not on each keystroke.
  const counts = useMemo(() => countsAvailable
    ? new Map(allCategories.map((category) => [category.id, getCategoryProductCount(products, category.id)]))
    : new Map<string, number>(), [allCategories, countsAvailable, products]);

  const categoryDirectory = useMemo(() => allCategories.map((category) => ({
    category,
    searchFields: [category.name, category.subtitle, ...category.keywords].map(normalizeSearchQuery),
  })), [allCategories]);
  const filteredCategories = useMemo(() => {
    const query = normalizeSearchQuery(filterQuery);
    return query
      ? categoryDirectory.filter(({ searchFields }) => searchFields.some((field) => field.includes(query)))
        .map(({ category }) => category)
      : allCategories;
  }, [allCategories, categoryDirectory, filterQuery]);

  const handleSelectCategory = (category: CategoryItem, event: CategoryEvent) => {
    rememberCategoryFocus(event.target, categoryFocusId(category.id));
    router.push({
      pathname: "/category/[category]",
      params: { category: category.id },
    });
  };

  const clearCategoryFilter = () => {
    if (Platform.OS === "web") categorySearch.current?.focus();
    setFilterQuery("");
  };

  const handleSearchAll = (event: CategoryEvent) => {
    rememberCategoryFocus(event.target, categoryFocusId("all"));
    router.push({
      pathname: "/category/[category]",
      params: { category: "all" },
    });
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.container}>
        {/* Header Section */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.eyebrow}>PENCHANT</Text>
              <Text accessibilityRole="header" aria-level={1} style={styles.title}>CATEGORIES</Text>
            </View>
            <Pressable
              style={styles.allButton}
              nativeID={categoryFocusId("all")}
              onPress={handleSearchAll}
              accessibilityRole="button"
              accessibilityLabel="View all products"
            >
              <Text style={styles.allButtonText}>VIEW ALL</Text>
              <Ionicons name="arrow-forward" size={12} color="#111" />
            </Pressable>
          </View>
          <Text style={styles.subtitle}>
            Explore curated departments and premium goods
          </Text>

          {/* Quick Filter Bar */}
          <View style={styles.searchWrap}>
            <CategorySearchBar
              inputRef={categorySearch}
              value={filterQuery}
              onChangeText={setFilterQuery}
              placeholder="Search categories & departments..."
            />
          </View>
        </View>

        {(error || retryingCounts || blocksStatus === "loading" || blocksStatus === "error") && (
          <View style={styles.catalogNotice}>
            <SellerListingStatus />
            {(error || retryingCounts) && (
              <View style={styles.catalogError}>
                {retryingCounts
                  ? <Text accessibilityLiveRegion="polite" style={styles.catalogErrorText}>Checking category counts…</Text>
                  : <Text accessibilityRole="alert" style={styles.catalogErrorText}>Couldn’t load category counts.</Text>}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ busy: retryingCounts, disabled: retryingCounts }}
                  aria-disabled={retryingCounts}
                  disabled={Platform.OS !== "web" && retryingCounts}
                  style={styles.catalogRetryTarget}
                  onPress={(event) => void retryCategoryCounts(event)}
                >
                  <Text style={styles.catalogRetry}>{retryingCounts ? "Retrying…" : "Retry category counts"}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}

        {/* Categories Grid */}
        <FlatList
          data={filteredCategories}
          keyExtractor={(item) => item.id}
          key={columns}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? styles.row : undefined}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing || loading}
              onRefresh={onRefresh}
              tintColor="#111"
            />
          }
          renderItem={({ item }) => {
            const count = counts.get(item.id);
            return (
              <View style={[styles.gridCol, columns === 1 && styles.singleCol]}>
                <CategoryCard
                  category={item}
                  productCount={count}
                  nativeID={categoryFocusId(item.id)}
                  onPress={(event) => handleSelectCategory(item, event)}
                />
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="search-outline" size={36} color="#999" />
              <Text style={styles.emptyTitle}>
                No categories match &ldquo;{filterQuery}&rdquo;
              </Text>
              <Text style={styles.emptySubtitle}>
                Try searching for a different department or view all products.
              </Text>
              <Pressable
                style={styles.emptyButton}
                accessibilityRole="button"
                onPress={clearCategoryFilter}
              >
                <Text style={styles.emptyButtonText}>Clear Filter</Text>
              </Pressable>
            </View>
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 960,
    alignSelf: "center",
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  headerTop: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
    rowGap: 4,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
    color: "#888",
    marginBottom: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: "900",
    letterSpacing: 0.5,
    color: "#111",
  },
  subtitle: {
    fontSize: 13,
    color: "#666",
    marginTop: 4,
    fontWeight: "400",
  },
  allButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#f4f4f4",
    borderWidth: 1,
    borderColor: "#e8e8e8",
  },
  allButtonText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: "#111",
  },
  searchWrap: {
    marginTop: 12,
  },
  catalogNotice: { paddingHorizontal: 16, paddingTop: 12, gap: 8 },
  catalogError: { padding: 12, gap: 6, backgroundColor: "#f7f7f7", borderRadius: 8 },
  catalogErrorText: { color: "#802323" },
  catalogRetryTarget: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  catalogRetry: { color: "#0b4ea2", fontWeight: "700" },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  row: {
    gap: 12,
    marginBottom: 12,
  },
  gridCol: {
    flex: 1,
  },
  singleCol: { marginBottom: 12 },
  emptyState: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111",
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#666",
    textAlign: "center",
    lineHeight: 18,
  },
  emptyButton: {
    marginTop: 10,
    backgroundColor: "#111",
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: "center",
    borderRadius: 8,
  },
  emptyButtonText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
});
