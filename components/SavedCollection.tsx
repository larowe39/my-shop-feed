import { BOOKMARK_UNCONFIRMED } from "../lib/bookmarkReceipt";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useBrowseCatalogRetry } from "../hooks/use-browse-catalog-retry";
import { useListingReturnFocus } from "../hooks/use-listing-return-focus";
import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Product, SavedReadStatus } from "../hooks/ProductsContext";
import type { SellerBlockStatus } from "../lib/sellerListingVisibility";
import { canSortDiscoveryPrices } from "../lib/discoveryPricePresentation";
import { normalizeSearchQuery, searchPhotoCaptionExcerpt } from "../lib/searchRanking";
import { PHOTO_POST_CAPTION_ENABLED } from "../lib/photoPostCaption";
import { ALL_SAVED_CATEGORIES, prepareSavedCollectionFilter, savedCollectionCategories, sortSavedMatches, type SavedSort } from "../lib/savedCollection";
import { BrowsePhotoRefresh } from "./BrowseCatalogStatus";
import { ListingPriceSort } from "./ListingPriceSort";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { SavedListControls, SavedPhotoListPicker } from "./SavedListControls";
import { ProductGrid } from "./ProductGrid";

type Props = {
  accountId: string;
  products: Product[];
  loading: boolean;
  hasUnavailableSaves: boolean;
  listingStatus: SellerBlockStatus;
  catalogError?: string | null;
  onRetry: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onBrowseFeed: () => void;
  savedReadStatus: SavedReadStatus;
  onOpen: (product: Product) => void;
  onImpression: (product: Product) => void;
  onSetSaved: (productId: string, saved: boolean) => Promise<boolean | "unconfirmed">;
};


export function SavedCollection({
  accountId, products, hasUnavailableSaves, loading, listingStatus, catalogError, savedReadStatus, onRetry, onRefresh, onBrowseFeed, onOpen, onImpression, onSetSaved,
}: Props) {
  const [query, setQuery] = useState("");
  const lists = useSavedPhotoLists(accountId);
  const currentLists = useRef(lists);
  useLayoutEffect(() => { currentLists.current = lists; }, [lists]);
  const [organizingId, setOrganizingId] = useState<string | null>(null);
  const organizerSource = useRef<HTMLElement | null>(null);
  const activePhotoIds = lists.activeList?.photoIds;
  const listProducts = useMemo(() => {
    if (!activePhotoIds) return products;
    const included = new Set(activePhotoIds);
    return products.filter((p) => included.has(p.id));
  }, [activePhotoIds, products]);
  const savedSearch = useRef<React.ComponentRef<typeof TextInput>>(null);
  const savedRefresh = useRef<React.ComponentRef<typeof Pressable>>(null);
  const savedRetryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const seenImpressions = useRef(new Set<string>());
  const savedHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const [preferredSort, setSort] = useState<SavedSort>("recent");
  const canSortPrices = canSortDiscoveryPrices(listProducts);
  const sort = canSortPrices ? preferredSort : "recent";
  const [notice, setNotice] = useState<{ message: string; undoId?: string; error?: boolean; unconfirmed?: boolean }>();
  const [pendingAction, setPendingAction] = useState<"remove" | "undo" | null>(null);
  const busy = pendingAction !== null;
  const undoId = notice?.undoId;
  const mutation = useRef(false);
  const undoButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const noticeText = useRef<React.ComponentRef<typeof Text>>(null);
  const focusSession = useRef(0);
  const removeIdPrefix = useId();
  const focusAfterSave = useRef<{ source: HTMLElement; target: "undo" | "notice" | "remove"; id: string; session: number }>(null);
  useFocusEffect(useCallback(() => {
    // Lists can have changed from a saved photo's detail while this tab
    // was offscreen. Keep the selected list but reload its memberships.
    const state = currentLists.current;
    if (state.phase === "ready") void state.load();
    return () => { focusSession.current += 1; setOrganizingId(null); };
  }, []));
  useLayoutEffect(() => {
    const focus = focusAfterSave.current;
    if (!focus || Platform.OS !== "web") return;
    focusAfterSave.current = null;
    // Restore focus only if the initiating control had it and the viewer
    // has not tabbed elsewhere or left this screen during the request.
    if (focus.session !== focusSession.current ||
      (document.activeElement !== focus.source && document.activeElement !== document.body)) return;
    const target = focus.target === "undo" ? undoButton.current :
      focus.target === "remove" ? document.getElementById(`${removeIdPrefix}-remove-${focus.id}`) ?? noticeText.current :
        noticeText.current;
    if (target instanceof HTMLElement) target.focus();
  }, [notice, removeIdPrefix]);

  const setItemSaved = async (id: string, saved: boolean, activator: unknown) => {
    if (mutation.current) return;
    mutation.current = true;
    setPendingAction(saved ? "undo" : "remove");
    const session = focusSession.current;
    const button = Platform.OS === "web" && activator instanceof HTMLElement
      ? activator.closest<HTMLElement>('[role="button"]') : null;
    const source = button && document.activeElement === button ? button : null;
    try {
      const ok = await onSetSaved(id, saved);
      if (ok === "unconfirmed") {
        if (source) focusAfterSave.current = { source, target: "notice", id, session };
        setNotice({ message: BOOKMARK_UNCONFIRMED, error: true, unconfirmed: true });
        return;
      }
      if (!ok) throw new Error("Save change not confirmed");
      if (source) focusAfterSave.current = { source, target: saved ? "notice" : "undo", id, session };
      setNotice(saved ? { message: "Added back to Saved." } :
        { message: "Removed from Saved.", undoId: id });
    } catch {
      if (source) focusAfterSave.current = { source, target: saved ? "undo" : "remove", id, session };
      setNotice(saved ? { message: "Couldn’t undo the removal. Try again.", undoId: id, error: true } :
        { message: "Couldn’t remove that item from Saved. Try again.", error: true });
    } finally {
      mutation.current = false;
      setPendingAction(null);
    }
  };
  const [selectedCategory, setSelectedCategory] = useState(ALL_SAVED_CATEGORIES);
  const rememberListingFocus = useListingReturnFocus(JSON.stringify([query, selectedCategory, sort, listingStatus, lists.selected]));
  // An empty selected category is still a filter. Removing its final item
  // should not silently display another category, and Undo should stay here.
  const categories = useMemo(() => savedCollectionCategories(listProducts, selectedCategory), [listProducts, selectedCategory]);
  const category = selectedCategory;
  const filter = useMemo(() => prepareSavedCollectionFilter(listProducts, category, {
    includeApprovedCaptions: PHOTO_POST_CAPTION_ENABLED,
  }), [listProducts, category]);
  const matches = useMemo(() => sortSavedMatches(filter(query), sort), [filter, query, sort]);
  const savedUnavailable = savedReadStatus === "error";
  const readsPending = loading || listingStatus === "loading" || (!catalogError && savedReadStatus === "loading");
  const savedRetry = useBrowseCatalogRetry({
    loading: readsPending, failed: !!catalogError || savedUnavailable || listingStatus === "error",
    refresh: onRetry, primary: savedSearch, fallback: savedHeading,
    successAction: savedRefresh, failureFallback: savedRetryButton,
    scope: JSON.stringify([query, selectedCategory, sort, lists.selected]),
  });
  const waiting = readsPending || savedRetry.retrying;
  const confirmedUnavailable = hasUnavailableSaves && !waiting && !catalogError &&
    savedReadStatus === "ready" && listingStatus === "ready";
  const allUnavailable = confirmedUnavailable && products.length === 0;
  const hasSearch = !!normalizeSearchQuery(query);
  const filtersActive = hasSearch || category !== ALL_SAVED_CATEGORIES || !!lists.activeList;
  const showControls = !waiting && !catalogError && !savedUnavailable && listingStatus === "ready" &&
    (products.length > 0 || filtersActive);
  const hasFilters = showControls && filtersActive;
  // Keep just the current search editable during a transient read failure.
  const showSearch = showControls || (hasSearch && listingStatus === "ready" && (waiting || !!catalogError || savedUnavailable));
  const savedPhotoLabel = products.length === 1 ? "saved photo" : "saved photos";
  const focusAfterClear = (controlsWillHide: boolean) => {
    if (Platform.OS !== "web") return;
    if (!controlsWillHide) savedSearch.current?.focus();
    else {
      const heading: unknown = savedHeading.current;
      if (heading instanceof HTMLElement) heading.focus();
    }
  };
  const clearSavedSearch = () => {
    focusAfterClear(products.length === 0 && category === ALL_SAVED_CATEGORIES);
    setQuery("");
  };
  const clearFilters = () => {
    focusAfterClear(products.length === 0);
    setQuery("");
    setSelectedCategory(ALL_SAVED_CATEGORIES);
    lists.setSelected(null);
  };
  const openList = (id: number | null) => {
    setSelectedCategory(ALL_SAVED_CATEGORIES);
    lists.setSelected(id);
  };
  const organizingPhoto = !waiting && !catalogError && !savedUnavailable && listingStatus === "ready"
    ? products.find((p) => p.id === organizingId) : undefined;
  const closeOrganizer = () => {
    const initialFocus = organizerSource.current;
    organizerSource.current = null;
    setOrganizingId(null);
    if (Platform.OS === "web" && initialFocus) requestAnimationFrame(() => {
      const current = document.activeElement;
      if (current !== document.body && current?.isConnected) return;
      const target: unknown = initialFocus.isConnected ? initialFocus : savedHeading.current;
      if (target instanceof HTMLElement && target.getClientRects().length) target.focus({ preventScroll: true });
    });
  };
  const changeCategory = (id: string) => {
    if (id === ALL_SAVED_CATEGORIES && products.length === 0 && !hasSearch) {
      focusAfterClear(true);
    }
    setSelectedCategory(id);
  };

  return (
    <View style={styles.collection}>
      <View style={styles.header}>
        <Text ref={savedHeading} {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
          accessibilityRole="header" style={styles.heading}>Saved</Text>
        {!waiting && !catalogError && !savedUnavailable && !allUnavailable && listingStatus === "ready" && (
          <Text
            accessibilityLiveRegion="polite"
            aria-live="polite"
            accessibilityLabel={`${hasFilters ? `${matches.length} of ` : ""}${products.length} ${savedPhotoLabel}`}
            style={styles.count}
          >
            {hasFilters ? `${matches.length} of ${products.length}` : products.length}
          </Text>
        )}
      </View>
      {!waiting && !catalogError && !savedUnavailable && listingStatus === "ready" &&
        <SavedListControls state={lists} onChoose={openList} />}
      {organizingPhoto && <SavedPhotoListPicker product={organizingPhoto} state={lists} onClose={closeOrganizer} />}
      {confirmedUnavailable && !allUnavailable && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>Some saved photos aren’t available.</Text>
      )}
      {!busy && ((showControls && products.length > 0) || allUnavailable) && (
        <BrowsePhotoRefresh controlRef={savedRefresh} label="Refresh Saved photos"
          onRefresh={(event) => void savedRetry.retry(event, onRefresh)} />
      )}
      {showSearch && (
          <View style={styles.inputRow}>
            <Ionicons name="search-outline" size={17} color="#555" accessible={false} />
            <TextInput
              ref={savedSearch}
              accessibilityLabel="Search saved photos"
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
                onPress={clearSavedSearch} style={styles.clearIcon}>
                <Ionicons name="close-circle" size={17} color="#555" accessible={false} />
              </Pressable>
            )}
          </View>
      )}
      {showControls && (
        <>
          {canSortPrices && (
            <ListingPriceSort label="Sort Saved" defaultLabel="Recently saved"
              order={sort === "recent" ? "default" : sort}
              onChange={(order) => setSort(order === "default" ? "recent" : order)} />
          )}
          {categories.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
              {[{ id: ALL_SAVED_CATEGORIES, name: "All saved" }, ...categories].map((item) => {
                const selected = item.id === category;
                return (
                  <Pressable key={item.id} accessibilityRole="button"
                    accessibilityLabel={item.id === ALL_SAVED_CATEGORIES ? item.name : `Saved category: ${item.name}`}
                    accessibilityState={{ selected }} aria-pressed={selected}
                    onPress={() => changeCategory(item.id)}
                    style={[styles.chip, selected && styles.activeChip]}>
                    <Text style={[styles.chipText, selected && styles.activeChipText]}>{item.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </>
      )}
      {pendingAction && (
        <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.muted}>
          {pendingAction === "remove" ? "Removing from Saved…" : "Adding back to Saved…"}
        </Text>
      )}
      {!!notice && !catalogError && !waiting && (notice.unconfirmed ? savedUnavailable : !savedUnavailable) && (
        <View style={styles.notice}>
          <Text ref={noticeText} {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
            accessibilityRole={notice.error ? "alert" : undefined} accessibilityLiveRegion="polite"
            style={notice.error ? styles.error : styles.muted}>{notice.message}</Text>
          {!!undoId && (
            <Pressable ref={undoButton} accessibilityRole="button" accessibilityLabel="Undo"
              accessibilityState={{ busy: pendingAction === "undo", disabled: busy }}
              aria-busy={pendingAction === "undo"}
              disabled={Platform.OS !== "web" && busy}
              style={styles.noticeAction} onPress={(event) => void setItemSaved(undoId, true, event.target)}>
              <Text style={styles.clearText}>{pendingAction === "undo" ? "Restoring…" : "Undo"}</Text>
            </Pressable>
          )}
        </View>
      )}
      {savedRetry.retrying || (!readsPending && (catalogError || savedUnavailable)) ? (
        <View style={styles.notice}>
          {savedRetry.retrying
            ? <Text accessibilityLiveRegion="polite" style={styles.muted}>Checking saved photos…</Text>
            : <Text accessibilityRole="alert" style={styles.error}>Couldn’t load Saved right now.</Text>}
          <Pressable ref={savedRetryButton} accessibilityRole="button" accessibilityLabel="Retry Saved"
            accessibilityState={{ busy: savedRetry.retrying, disabled: savedRetry.retrying }} aria-busy={savedRetry.retrying}
            disabled={Platform.OS !== "web" && savedRetry.retrying}
            style={styles.noticeAction} onPress={savedRetry.retry}>
            <Text style={styles.clearText}>{savedRetry.retrying ? "Retrying…" : "Retry Saved"}</Text>
          </Pressable>
        </View>
      ) : waiting ? (
        <View style={styles.loading}>
          <ActivityIndicator size="small" color="#111" />
          <Text style={styles.muted}>Loading saved photos…</Text>
        </View>
      ) : listingStatus === "error" && products.length === 0 ? null : (
        <ProductGrid
          photoFirst={sort === "recent"}
          products={showControls ? matches : listProducts}
          photoCaptionExcerpt={PHOTO_POST_CAPTION_ENABLED && showControls && hasSearch
            ? (item) => searchPhotoCaptionExcerpt(item, query) : undefined}
          onPressProduct={onOpen}
          onOpenFocus={rememberListingFocus}
          onImpression={onImpression}
          seenImpressionsRef={seenImpressions}
          renderItemAction={listingStatus === "ready" ? (product) => (
            <View>
              {lists.expanded && lists.phase === "ready" && !!lists.lists.length && !savedUnavailable && !catalogError && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Organize ${product.title} into private lists`}
                  style={styles.remove} disabled={busy} onPress={(event) => {
                    const node = event.target;
                    const source = Platform.OS === "web" && node instanceof HTMLElement
                      ? node.closest<HTMLElement>('[role="button"]') : null;
                    organizerSource.current = source === (Platform.OS === "web" ? document.activeElement : null) ? source : null;
                    setOrganizingId(product.id);
                  }}>
                  <Text style={styles.removeText}>Organize</Text>
                </Pressable>
              )}
              <Pressable nativeID={`${removeIdPrefix}-remove-${product.id}`} accessibilityRole="button"
                accessibilityLabel={`Remove ${product.title} from Saved`}
                disabled={busy} onPress={(event) => void setItemSaved(product.id, false, event.target)} style={styles.remove}>
                <Ionicons name="bookmark-outline" size={15} color="#555" accessible={false} />
                <Text style={styles.removeText}>Remove</Text>
              </Pressable>
            </View>
          ) : undefined}
          emptyTitle={allUnavailable ? "Your saved photos aren’t available" : hasFilters ? lists.activeList && !hasSearch && category === ALL_SAVED_CATEGORIES ? "No photos in this list yet" : "No matches in Saved" : "No saved photos yet"}
          emptyDescription={allUnavailable
            ? "This doesn’t remove anything from your collection."
            : hasFilters ? lists.activeList && !hasSearch && category === ALL_SAVED_CATEGORIES
              ? "Choose a photo in All saved photos, then tap Organize." : "Try a different search, category, or list."
            : "Tap ☆ Save on a photo to keep it here."}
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
  input: { minHeight: 44, minWidth: 0, flex: 1, color: "#111", fontSize: 16 },
  clearIcon: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  chips: { gap: 8, paddingVertical: 2 },
  chip: { minHeight: 44, justifyContent: "center", borderRadius: 18, paddingHorizontal: 12, backgroundColor: "#f4f4f4" },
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
