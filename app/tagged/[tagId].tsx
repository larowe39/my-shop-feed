import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useId, useMemo, useRef } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProductGrid } from "../../components/ProductGrid";
import { BrowseCatalogStatus, BrowsePhotoRefresh } from "../../components/BrowseCatalogStatus";
import { resolveListingDepartment } from "../../constants/categories";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useAuth } from "../../hooks/AuthContext";
import { useProducts } from "../../hooks/ProductsContext";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
import { useBrowseCatalogRetry } from "../../hooks/use-browse-catalog-retry";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { relatedPhotoPreview } from "../../lib/relatedListings";
import { TAGGED_PHOTO_COMPOSER } from "../../lib/taggedComposerMode";
import { exactTaggedPhotos } from "../../lib/taggedPhotoCollection";
import { validCatalogTagId } from "../../lib/taggedProductLabel";

export default function TaggedPhotosScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tagId?: string; from?: string }>();
  const tagId = validCatalogTagId(params.tagId) ? params.tagId : "";
  const from = validCatalogTagId(params.from) ? params.from : undefined;
  const { user } = useAuth();
  const { products, loading, error, refresh } = useProducts();
  const { canShowSeller, status, retry: retrySellerVisibility } = useSellerBlocks();
  const available = TAGGED_PHOTO_COMPOSER && !!tagId;
  const canRead = status === "ready" || status === "signed_out";
  const accessibleTagPhotos = useMemo(() => available && canRead ? exactTaggedPhotos(products, tagId).filter((photo) =>
    Boolean(relatedPhotoPreview(photo)) && canShowSeller(photo.user_id)
  ) : [], [available, canRead, products, tagId, canShowSeller]);
  const matches = useMemo(() => accessibleTagPhotos.filter((photo) => photo.id !== from), [accessibleTagPhotos, from]);
  const backId = useId();
  const title = useRef<React.ComponentRef<typeof Text>>(null);
  const retryControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const blockRetryControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const refreshControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const scope = JSON.stringify([user?.id, tagId, from]);
  const retry = useBrowseCatalogRetry({
    loading, failed: Boolean(error), refresh, primary: title, fallback: title,
    successAction: refreshControl, failureFallback: retryControl, scope,
  });
  const blockRetry = useBrowseCatalogRetry({
    loading: status === "loading", failed: status === "error",
    refresh: async () => retrySellerVisibility(), primary: title,
    failureFallback: blockRetryControl, scope,
  });
  const rememberFocus = useListingReturnFocus(scope, 0, backId);
  const browse = () => router.navigate("/search");
  const anchor = from ? accessibleTagPhotos.find((photo) => photo.id === from) : undefined;
  const nearbyDepartment = resolveListingDepartment(anchor?.category?.trim());
  const browseAlternative = () => {
    if (!nearbyDepartment || loading || error || retry.retrying) return browse();
    router.push({ pathname: "/category/[category]", params: { category: nearbyDepartment.id } });
  };
  const goBack = () => {
    if (router.canGoBack()) return router.back();
    // A reload loses the navigation stack. Only restore a currently visible
    // same-tag origin rather than trusting the URL or reopening an old result.
    if (from && !loading && !error && !retry.retrying && accessibleTagPhotos.some((photo) => photo.id === from)) {
      return router.replace(`/${encodeURIComponent(from)}`);
    }
    router.replace("/search");
  };
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body}>
        <Pressable nativeID={backId} style={styles.action} accessibilityRole="button" accessibilityLabel="Back from tagged photos"
          onPress={goBack}>
          <Text style={styles.actionText}>Back</Text>
        </Pressable>
        <Text ref={title} accessibilityRole="header" {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})} style={styles.heading}>
          Photos with this tag
        </Text>
        {!available ? (
          <View>
            <Text style={styles.hint}>This tag isn’t available.</Text>
            <Pressable style={styles.action} accessibilityRole="button" onPress={browse}>
              <Text style={styles.actionText}>Browse photos</Text>
            </Pressable>
          </View>
        ) : <>
          <Text style={styles.hint}>Other public photos tagged with the same product.</Text>
          <SellerListingStatus retryControl={blockRetryControl} onRetry={blockRetry.retry} />
          {(loading || error || retry.retrying) ? (
            <BrowseCatalogStatus loading={loading} retrying={retry.retrying}
              retryRef={retryControl} onRetry={retry.retry} />
          ) : canRead && (
            <>
              <BrowsePhotoRefresh controlRef={refreshControl} label="Refresh tagged photos" onRefresh={retry.retry} />
              <ProductGrid products={matches} photoFirst onOpenFocus={rememberFocus}
                onPressProduct={(p) => router.push({
                  pathname: "/[id]", params: { id: p.id, galleryTag: tagId, ...(from ? { galleryOrigin: from } : {}) },
                })}
                emptyTitle="No other photos with this tag yet"
                emptyDescription={nearbyDepartment ? "You can still find photos in the same category." : "Keep browsing to find more photos."}
                emptyActionLabel={nearbyDepartment ? `Browse ${nearbyDepartment.name} photos` : "Browse photos"} onEmptyAction={browseAlternative} />
            </>
          )}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#fff" },
  body: { gap: 9, paddingHorizontal: 16, paddingBottom: 32 },
  heading: { fontSize: 23, color: "#19281F", fontWeight: "800" },
  hint: { color: "#48584F", lineHeight: 20 },
  action: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  actionText: { color: "#245842", fontWeight: "700" },
});
