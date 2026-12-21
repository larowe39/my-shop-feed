import { useFocusEffect } from "expo-router";
import React, { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useOlderSavedPublicPhotos } from "../hooks/useOlderPublicPhoto";
import type { Product } from "../hooks/ProductsContext";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { ProductGrid } from "./ProductGrid";
import { SavedListControls } from "./SavedListControls";

// Membership is local to the current account. IDs never stand in for current
// visibility; older photos must pass the existing anonymous public read.
export function ProfileCollections({ accountId, products, photosReady, photosFailed, onOpen, independent, canShowSeller, moderatedAway }: {
  accountId: string; products: Product[]; photosReady: boolean; photosFailed: boolean;
  independent: boolean; moderatedAway: ReadonlySet<string>; canShowSeller: (seller?: string | null) => boolean;
  onOpen: (photo: Product) => void;
}) {
  const lists = useSavedPhotoLists(accountId);
  const load = useRef(lists.load);
  useLayoutEffect(() => { load.current = lists.load; }, [lists.load]);
  useFocusEffect(useCallback(() => { void load.current(); }, []));
  const photoIds = lists.activeList?.photoIds;
  const missing = useMemo(() => {
    if (!independent || !photosReady || !photoIds) return [];
    const known = new Set(products.map((item) => item.id));
    return photoIds.filter((id) => !known.has(id) && !moderatedAway.has(id));
  }, [independent, photoIds, photosReady, products, moderatedAway]);
  const older = useOlderSavedPublicPhotos(missing, independent && photosReady, accountId);
  const photos = useMemo(() => {
    if (!photosReady || !photoIds) return [];
    const members = new Set(photoIds);
    return [...products, ...older.products].filter((item) =>
      members.has(item.id) && !moderatedAway.has(item.id) && canShowSeller(item.user_id) && relatedPhotoPreview(item));
  }, [photoIds, photosReady, products, older.products, canShowSeller, moderatedAway]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Collections</Text>
      <SavedListControls state={lists} onChoose={lists.setSelected} standalone independent={independent} />
      {lists.phase === "ready" && !lists.activeList && (
        <Text style={styles.copy}>{lists.lists.length ? "Choose a collection to see its photos." :
          independent ? "Hold a photo to add it to a private collection." : "Create a private list to begin collecting your saved photos."}</Text>
      )}
      {lists.phase === "ready" && lists.activeList && (!photosReady || older.status === "loading" ? (
        <Text accessibilityLiveRegion="polite" style={styles.copy}>
          {photosFailed ? "Can’t show saved photos right now. Your list is still here." : "Checking your saved photos…"}
        </Text>
      ) : (
        <View style={styles.section}>
          {older.status === "error" && (
            <Text accessibilityRole="button" onPress={() => void older.retry()} style={styles.copy}>Retry older collection photos</Text>
          )}
          <ProductGrid products={photos} onPressProduct={onOpen} photoFirst photoWall
          emptyTitle="No available photos in this collection"
            emptyDescription={independent ? "Hold a photo in Discover to add it without saving." :
              "Hold a saved photo on Feed or Discover, or organize it from its details."} />
        </View>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { gap: 12 },
  title: { color: "#111", fontSize: 20, fontWeight: "800" },
  copy: { color: "#555" },
});
