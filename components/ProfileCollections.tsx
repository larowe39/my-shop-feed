import { useFocusEffect } from "expo-router";
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useOlderSavedPublicPhotos } from "../hooks/useOlderPublicPhoto";
import type { Product } from "../hooks/ProductsContext";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { ProductGrid } from "./ProductGrid";
import { SavedListControls } from "./SavedListControls";

// Membership is local to the current account. IDs never stand in for current
// visibility; older photos must pass the existing anonymous public read.
export function ProfileCollections({ accountId, products, photosReady, photosFailed, onRetryPhotos, onOpen, independent, canShowSeller, withheld }: {
  accountId: string; products: Product[]; photosReady: boolean; photosFailed: boolean;
  independent: boolean; withheld: ReadonlySet<string>; canShowSeller: (seller?: string | null) => boolean;
  onRetryPhotos: () => void; onOpen: (photo: Product) => void;
}) {
  const lists = useSavedPhotoLists(accountId);
  const load = useRef(lists.load);
  useLayoutEffect(() => { load.current = lists.load; }, [lists.load]);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    void load.current();
    return () => setFocused(false);
  }, []));
  const photoIds = lists.activeList?.photoIds;
  const missing = useMemo(() => {
    if (!independent || !photosReady || !photoIds) return [];
    const known = new Set(products.map((item) => item.id));
    return photoIds.filter((id) => !known.has(id) && !withheld.has(id));
  }, [independent, photoIds, photosReady, products, withheld]);
  // A verified older photo may have been withdrawn while its detail was open.
  // Stop the read on blur and start a fresh check when this collection returns.
  const older = useOlderSavedPublicPhotos(missing, independent && photosReady && focused, accountId);
  const photos = useMemo(() => {
    if (!photosReady || !photoIds) return [];
    const members = new Set(photoIds);
    return [...products, ...older.products].filter((item) =>
      members.has(item.id) && !withheld.has(item.id) && canShowSeller(item.user_id) && relatedPhotoPreview(item));
  }, [photoIds, photosReady, products, older.products, canShowSeller, withheld]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Collections</Text>
      <SavedListControls state={lists} onChoose={lists.setSelected} standalone independent={independent} />
      {lists.phase === "ready" && !lists.activeList && (
        <Text style={styles.copy}>{lists.lists.length ? "Choose a collection to see its photos." :
          independent ? "Hold a photo to add it to a private collection." : "Create a private list to begin collecting your saved photos."}</Text>
      )}
      {lists.phase === "ready" && lists.activeList && (!photosReady ? (
        photosFailed ? (
          <View style={styles.section}>
            <Text accessibilityRole="alert" style={styles.copy}>Can’t check collection photos right now. Your list is still here.</Text>
            <RetryCollectionPhotos label="Retry collection photos" onPress={onRetryPhotos} />
          </View>
        ) : <Text accessibilityLiveRegion="polite" style={styles.copy}>Checking collection photos…</Text>
      ) : (
        <View style={styles.section}>
          {older.status === "loading" && (
            <Text accessibilityLiveRegion="polite" style={styles.copy}>Checking older collection photos…</Text>
          )}
          {older.status === "error" && (
            <>
              <Text accessibilityRole="alert" style={styles.copy}>Can’t check older collection photos right now.</Text>
              <RetryCollectionPhotos label="Retry older collection photos" onPress={() => void older.retry()} />
            </>
          )}
          {(photos.length > 0 || (older.status !== "loading" && older.status !== "error")) && (
            <ProductGrid products={photos} onPressProduct={onOpen} photoFirst photoWall
              emptyTitle="No available photos in this collection"
              emptyDescription={independent ? "Hold a photo in Discover or Categories to add it without saving." :
                "Hold a saved photo on Feed or Discover, or organize it from its details."} />
          )}
        </View>
      ))}
    </View>
  );
}
function RetryCollectionPhotos({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.retry}>
      <Text style={styles.retryText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  title: { color: "#111", fontSize: 20, fontWeight: "800" },
  copy: { color: "#555" },
  retry: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingRight: 14 },
  retryText: { color: "#07599b", fontWeight: "700" },
});
