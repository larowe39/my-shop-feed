import { useFocusEffect } from "expo-router";
import React, { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Product } from "../hooks/ProductsContext";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { ProductGrid } from "./ProductGrid";
import { SavedListControls } from "./SavedListControls";

// List membership is local to the current account. Only photos still present
// in that account's ready, visible Saved inventory may render in a list.
export function ProfileCollections({ accountId, products, photosReady, photosFailed, onOpen }: {
  accountId: string; products: Product[]; photosReady: boolean; photosFailed: boolean;
  onOpen: (photo: Product) => void;
}) {
  const lists = useSavedPhotoLists(accountId);
  const load = useRef(lists.load);
  useLayoutEffect(() => { load.current = lists.load; }, [lists.load]);
  useFocusEffect(useCallback(() => { void load.current(); }, []));
  const photoIds = lists.activeList?.photoIds;
  const photos = useMemo(() => {
    if (!photosReady || !photoIds) return [];
    const members = new Set(photoIds);
    return products.filter((item) => members.has(item.id) && relatedPhotoPreview(item));
  }, [photoIds, photosReady, products]);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Collections</Text>
      <SavedListControls state={lists} onChoose={lists.setSelected} standalone />
      {lists.phase === "ready" && !lists.activeList && (
        <Text style={styles.copy}>{lists.lists.length ? "Choose a collection to see its photos." :
          "Create a private list to begin collecting your saved photos."}</Text>
      )}
      {lists.phase === "ready" && lists.activeList && (!photosReady ? (
        <Text accessibilityLiveRegion="polite" style={styles.copy}>
          {photosFailed ? "Can’t show saved photos right now. Your list is still here." : "Checking your saved photos…"}
        </Text>
      ) : (
        <ProductGrid products={photos} onPressProduct={onOpen} photoFirst photoWall
          emptyTitle="No available photos in this collection"
          emptyDescription="Hold a saved photo on Feed or Discover, or organize it from its details." />
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { gap: 12 },
  title: { color: "#111", fontSize: 20, fontWeight: "800" },
  copy: { color: "#555" },
});
