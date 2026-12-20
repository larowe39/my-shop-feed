import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import { displayListingPrice, missingListingPriceLabel } from "../lib/listingPrice";
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { isAppForeground, subscribeAppForeground } from "../hooks/foregroundVisibility";
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { Product } from "../hooks/ProductsContext";
import { ModeratedProductImage } from "./ModeratedProductImage";

type ProductGridProps = {
  products: Product[];
  // In photo-led views, omitted optional metadata is normal rather than an error.
  photoFirst?: boolean;
  photoCaptionExcerpt?: (product: Product) => string | null;
  onPressProduct: (product: Product) => void;
  // A screen-owned ID stays stable if its grid disappears during a reload.
  focusIdPrefix?: string;
  onOpenFocus?: (activator: unknown, returnId: string) => void;
  onImpression?: (product: Product) => void;
  renderItemAction?: (product: Product) => React.ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  emptyActionLabel?: string;
  emptyActionNativeID?: string;
  onEmptyAction?: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>;
};

function safeImageUri(uri?: string | null) {
  const value = (uri ?? "").trim();
  if (!value) return null;
  try {
    return encodeURI(value);
  } catch {
    return value;
  }
}

const VIEWABLE_TILE_RATIO = 0.5;
const VIEWABLE_TILE_MS = 350;

function ProductGridCell({ id, onSeen, children }: { id: string; onSeen?: () => void; children: React.ReactNode }) {
  const target = useRef<React.ComponentRef<typeof View>>(null);
  const currentOnSeen = useRef(onSeen);
  useLayoutEffect(() => { currentOnSeen.current = onSeen; }, [onSeen]);
  const tracking = !!onSeen;

  useEffect(() => {
    if (!tracking) return;
    // React Native's nested grid still uses its previous mount-based signal.
    // Web uses actual sheet/viewport intersection and never emits on render.
    if (Platform.OS !== "web") {
      currentOnSeen.current?.();
      return;
    }
    const element = target.current;
    if (typeof IntersectionObserver === "undefined" || !(element instanceof Element)) return;

    let eligible = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seen = false;
    const cancelTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const updateTimer = () => {
      if (seen || !eligible || document.visibilityState !== "visible") {
        cancelTimer();
        return;
      }
      if (timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (!eligible || document.visibilityState !== "visible") return;
        seen = true;
        observer.disconnect();
        currentOnSeen.current?.();
      }, VIEWABLE_TILE_MS);
    };
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      eligible = !!latest?.isIntersecting && latest.intersectionRatio >= VIEWABLE_TILE_RATIO;
      updateTimer();
    }, { threshold: [0, VIEWABLE_TILE_RATIO] });
    observer.observe(element);
    document.addEventListener("visibilitychange", updateTimer);
    return () => {
      cancelTimer();
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateTimer);
    };
  }, [id, tracking]);

  return <View ref={target} style={styles.card}>{children}</View>;
}

export function ProductGrid({
  products,
  photoFirst = false,
  photoCaptionExcerpt,
  onPressProduct,
  focusIdPrefix,
  onOpenFocus,
  onImpression,
  renderItemAction,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  emptyActionNativeID,
  onEmptyAction,
}: ProductGridProps) {
  // Dedupes impressions per mounted grid so scroll/re-render cycles don't spam analytics.
  const impressedIdsRef = useRef<Set<string>>(new Set());
  const gridId = useId();
  const focusRef = useRef(false);
  const [routeFocused, setRouteFocused] = useState(false);
  const [foreground, setForeground] = useState(isAppForeground);

  useFocusEffect(useCallback(() => {
    focusRef.current = true;
    setRouteFocused(true);
    return () => {
      focusRef.current = false;
      setRouteFocused(false);
    };
  }, []));
  const tracksImpressions = !!onImpression;
  useEffect(() => {
    if (tracksImpressions) return subscribeAppForeground(setForeground);
  }, [tracksImpressions]);

  if (!products.length) {
    return (
      <View style={styles.emptyCard}>
        <Text style={styles.emptyTitle}>{emptyTitle}</Text>
        <Text style={styles.emptyDescription}>{emptyDescription}</Text>
        {!!emptyActionLabel && !!onEmptyAction && (
          <Pressable nativeID={emptyActionNativeID} accessibilityRole="button" style={styles.emptyActionButton} onPress={onEmptyAction}>
            <Text style={styles.emptyActionButtonText}>{emptyActionLabel}</Text>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <FlatList
      data={products}
      keyExtractor={(item) => item.id}
      numColumns={2}
      scrollEnabled={false}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      renderItem={({ item }) => {
        const imageUri = safeImageUri(item.image_url);
        const priceLabel = displayListingPrice(item.price);
        const priceDescription = priceLabel ?? (photoFirst ? null : missingListingPriceLabel);
        const brandLabel = item.brand?.trim() || (photoFirst ? null : "PENCHANT");
        const listingControlId = `${focusIdPrefix ?? gridId}-open-${item.id}`;
        const priceId = `${gridId}-price-${item.id}`;
        const excerptId = `${gridId}-story-${item.id}`;
        const excerpt = photoCaptionExcerpt?.(item);
        const openLabel = `Open ${item.title}`;
        const descriptions = [excerpt && excerptId, priceDescription && priceId].filter(Boolean).join(" ");
        const describedDetails = Platform.OS === "web" && descriptions ? { "aria-describedby": descriptions } : {};
        const openWithDetails = Platform.OS === "web" ? openLabel : [
          openLabel, excerpt && `Caption: ${excerpt}`, priceLabel ? `price ${priceLabel}` : priceDescription,
        ].filter(Boolean).join(", ");
        const coveredPhoto = !!imageUri && listingMediaPolicy(item.moderation) === "covered";
        const photo = imageUri ? (
          <ModeratedProductImage
            uri={imageUri}
            style={styles.image}
            moderation={item.moderation}
            productId={item.id}
            sellerId={item.user_id}
          />
        ) : (
          <View style={[styles.image, styles.imagePlaceholder]}>
            <Text style={styles.imagePlaceholderText}>No Image</Text>
          </View>
        );

        const handleSeen = onImpression && routeFocused && foreground ? () => {
          if (!focusRef.current || !isAppForeground() || impressedIdsRef.current.has(item.id)) return;
          impressedIdsRef.current.add(item.id);
          onImpression(item);
        } : undefined;

        return (
          <ProductGridCell id={item.id} onSeen={handleSeen}>
            {coveredPhoto && photo}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={openWithDetails}
              {...describedDetails}
              nativeID={onOpenFocus ? listingControlId : undefined}
              onPress={(event) => {
                onOpenFocus?.(event.target, listingControlId);
                onPressProduct(item);
              }}
            >
              {!coveredPhoto && photo}
              <View style={styles.meta}>
                {brandLabel && <Text style={styles.brand} numberOfLines={1}>{brandLabel}</Text>}
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                {excerpt && <Text nativeID={excerptId} style={styles.captionExcerpt} numberOfLines={2}>{excerpt}</Text>}
                {priceDescription && <Text nativeID={priceId} style={[styles.price, !priceLabel && styles.missingPrice]}>
                  {priceDescription}
                </Text>}
              </View>
            </Pressable>
            {renderItemAction?.(item)}
          </ProductGridCell>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 24 },
  row: { gap: 12 },
  card: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: 12,
  },
  image: {
    width: "100%",
    aspectRatio: 1,
    backgroundColor: "#f3f3f3",
  },
  imagePlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  imagePlaceholderText: {
    color: "#777",
    fontSize: 12,
    fontWeight: "600",
  },
  meta: {
    padding: 10,
    gap: 4,
  },
  brand: {
    fontSize: 11,
    fontWeight: "700",
    color: "#888",
    textTransform: "uppercase",
  },
  title: {
    fontSize: 13,
    color: "#111",
    fontWeight: "600",
    minHeight: 32,
  },
  captionExcerpt: { color: "#515151", fontSize: 12, lineHeight: 16, marginTop: 4 },
  price: {
    fontSize: 13,
    color: "#111",
    fontWeight: "800",
  },
  missingPrice: { color: "#555", fontWeight: "500" },
  emptyCard: {
    borderWidth: 1,
    borderColor: "#ececec",
    borderRadius: 14,
    padding: 20,
    backgroundColor: "#fafafa",
    alignItems: "center",
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#111",
  },
  emptyDescription: {
    fontSize: 14,
    color: "#666",
    textAlign: "center",
    lineHeight: 20,
  },
  emptyActionButton: {
    marginTop: 8,
    minHeight: 44,
    minWidth: 44,
    maxWidth: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111",
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 8,
  },
  emptyActionButtonText: {
    textAlign: "center",
    color: "#fff",
    fontSize: 13,
    fontWeight: "700",
  },
});
