import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Product, SavedReadStatus } from "../hooks/ProductsContext";
import type { SellerBlockStatus } from "../lib/sellerListingVisibility";
import { normalizeSearchQuery } from "../lib/searchRanking";
import { ALL_SAVED_CATEGORIES, filterSavedCollection, savedCollectionCategories, sortSavedMatches, type SavedSort } from "../lib/savedCollection";
import { ProductGrid } from "./ProductGrid";

type Props = {
  products: Product[];
  loading: boolean;
  listingStatus: SellerBlockStatus;
  catalogError?: string | null;
  onRetry: () => void;
  onBrowseFeed: () => void;
  savedReadStatus: SavedReadStatus;
  onOpen: (product: Product) => void;
  onImpression: (product: Product) => void;
  onSetSaved: (productId: string, saved: boolean) => Promise<boolean>;
};

const savedSortOptions: { id: SavedSort; label: string }[] = [
  { id: "recent", label: "Default order" },
  { id: "price_low", label: "Price: low to high" },
  { id: "price_high", label: "Price: high to low" },
];

export function SavedCollection({
  products, loading, listingStatus, catalogError, savedReadStatus, onRetry, onBrowseFeed, onOpen, onImpression, onSetSaved,
}: Props) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SavedSort>("recent");
  const [notice, setNotice] = useState<{ message: string; undoId?: string; error?: boolean }>();
  const [busy, setBusy] = useState(false);
  const undoId = notice?.undoId;
  const mutation = useRef(false);
  const setItemSaved = async (id: string, saved: boolean) => {
    if (mutation.current) return;
    mutation.current = true;
    setBusy(true);
    try {
      const ok = await onSetSaved(id, saved);
      if (!ok) throw new Error("Save change not confirmed");
      setNotice(saved ? { message: "Added back to Saved." } :
        { message: "Removed from Saved.", undoId: id });
    } catch {
      setNotice(saved ? { message: "Couldn’t undo the removal. Try again.", undoId: id, error: true } :
        { message: "Couldn’t remove that item from Saved. Try again.", error: true });
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const [selectedCategory, setSelectedCategory] = useState(ALL_SAVED_CATEGORIES);
  const categories = useMemo(() => savedCollectionCategories(products), [products]);
  const category = categories.some((item) => item.id === selectedCategory)
    ? selectedCategory : ALL_SAVED_CATEGORIES;
  const matches = useMemo(() => sortSavedMatches(filterSavedCollection(products, query, category), sort),
    [products, query, category, sort]);
  const savedUnavailable = savedReadStatus === "error";
  const waiting = loading || listingStatus === "loading" || (!catalogError && savedReadStatus === "loading");
  const showControls = !waiting && !catalogError && !savedUnavailable && listingStatus === "ready" && products.length > 0;
  const hasFilters = showControls && (!!normalizeSearchQuery(query) || category !== ALL_SAVED_CATEGORIES);
  const clearFilters = () => {
    setQuery("");
    setSelectedCategory(ALL_SAVED_CATEGORIES);
  };

  return (
    <View style={styles.collection}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Saved</Text>
        {!waiting && !catalogError && !savedUnavailable && listingStatus === "ready" && (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityLabel={hasFilters ? `${matches.length} of ${products.length} saved products` : `${products.length} saved products`}
            style={styles.count}
          >
            {hasFilters ? `${matches.length} of ${products.length}` : products.length}
          </Text>
        )}
      </View>
      {showControls && (
        <>
          <View style={styles.inputRow}>
            <Ionicons name="search-outline" size={17} color="#555" accessible={false} />
            <TextInput
              accessibilityLabel="Search saved products"
              placeholder="Search Saved"
              placeholderTextColor="#696969"
              autoCorrect={false}
              returnKeyType="search"
              value={query}
              onChangeText={setQuery}
              maxLength={120}
              style={styles.input}
            />
            {!!query && (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear saved search"
                hitSlop={8} onPress={() => setQuery("")} style={styles.clearIcon}>
                <Ionicons name="close-circle" size={17} color="#555" />
              </Pressable>
            )}
          </View>
          {products.length > 1 && (
            <View style={styles.sortRow} accessibilityLabel="Saved listing order">
              {savedSortOptions.map(({ id, label }) => (
                <Pressable key={id} accessibilityRole="button"
                  accessibilityLabel={`Sort Saved: ${label}`}
                  accessibilityState={{ selected: id === sort }}
                  style={[styles.chip, id === sort && styles.activeChip]}
                  onPress={() => setSort(id)}>
                  <Text style={[styles.chipText, id === sort && styles.activeChipText]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {categories.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
              {[{ id: ALL_SAVED_CATEGORIES, name: "All saved" }, ...categories].map((item) => {
                const selected = item.id === category;
                return (
                  <Pressable key={item.id} accessibilityRole="button"
                    accessibilityLabel={item.id === ALL_SAVED_CATEGORIES ? item.name : `Saved category: ${item.name}`}
                    accessibilityState={{ selected }}
                    onPress={() => setSelectedCategory(item.id)}
                    style={[styles.chip, selected && styles.activeChip]}>
                    <Text style={[styles.chipText, selected && styles.activeChipText]}>{item.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </>
      )}
      {!!notice && !catalogError && !savedUnavailable && !waiting && (
        <View style={styles.notice}>
          <Text accessibilityRole={notice.error ? "alert" : undefined} accessibilityLiveRegion="polite"
            style={notice.error ? styles.error : styles.muted}>{notice.message}</Text>
          {!!undoId && (
            <Pressable accessibilityRole="button" disabled={busy}
              style={styles.noticeAction} onPress={() => void setItemSaved(undoId, true)}>
              <Text style={styles.clearText}>Undo</Text>
            </Pressable>
          )}
        </View>
      )}
      {waiting ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color="#111" />
          <Text style={styles.muted}>Loading saved products…</Text>
        </View>
      ) : catalogError || savedUnavailable ? (
        <View style={styles.notice}>
          <Text accessibilityRole="alert" style={styles.error}>Couldn’t load Saved right now.</Text>
          <Pressable accessibilityRole="button" style={styles.noticeAction} onPress={onRetry}>
            <Text style={styles.clearText}>Retry Saved</Text>
          </Pressable>
        </View>
      ) : listingStatus === "error" && products.length === 0 ? null : (
        <ProductGrid
          products={showControls ? matches : products}
          onPressProduct={onOpen}
          onImpression={onImpression}
          renderItemAction={listingStatus === "ready" ? (product) => (
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${product.title} from Saved`}
              disabled={busy} onPress={() => void setItemSaved(product.id, false)} style={styles.remove}>
              <Ionicons name="bookmark-outline" size={15} color="#555" accessible={false} />
              <Text style={styles.removeText}>Remove</Text>
            </Pressable>
          ) : undefined}
          emptyTitle={showControls && hasFilters ? "No matches in Saved" : "No saved products yet"}
          emptyDescription={showControls && hasFilters
            ? "Try a different search or category."
            : "Tap ☆ Save on products in your feed to build your collection."}
          emptyActionLabel={listingStatus === "ready"
            ? (hasFilters ? "Clear saved filters" : "Browse Feed") : undefined}
          onEmptyAction={hasFilters ? clearFilters : onBrowseFeed}
        />
      )}
      {showControls && hasFilters && matches.length > 0 && (
        <Pressable accessibilityRole="button" onPress={clearFilters} style={styles.clearAll}>
          <Text style={styles.clearText}>Clear saved filters</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  collection: { gap: 12 },
  header: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heading: { fontSize: 20, fontWeight: "800", color: "#111" },
  count: {
    minWidth: 28, textAlign: "center", fontSize: 13, fontWeight: "700", color: "#333",
    borderWidth: 1, borderColor: "#ddd", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4,
  },
  inputRow: {
    flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fafafa",
    borderWidth: 1, borderColor: "#ddd", borderRadius: 10, paddingHorizontal: 11,
  },
  input: { minHeight: 44, flex: 1, color: "#111", fontSize: 16 },
  clearIcon: { minWidth: 30, minHeight: 36, alignItems: "center", justifyContent: "center" },
  chips: { gap: 8, paddingVertical: 2 },
  sortRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 38, justifyContent: "center", borderRadius: 18, paddingHorizontal: 12, backgroundColor: "#f4f4f4" },
  activeChip: { backgroundColor: "#1c1c1c" },
  chipText: { color: "#1c1c1c", fontSize: 13, fontWeight: "600" },
  activeChipText: { color: "#fff" },
  muted: { color: "#666" },
  loading: { marginTop: 12, minHeight: 120, alignItems: "center", justifyContent: "center", gap: 8 },
  error: { color: "#b00020", fontSize: 12 },
  clearAll: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 2 },
  clearText: { color: "#07599b", fontWeight: "700" },
  remove: {
    minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#ddd",
  },
  removeText: { color: "#454545", fontWeight: "600", fontSize: 13 },
  notice: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  noticeAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
});
