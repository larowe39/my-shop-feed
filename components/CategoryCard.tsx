import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { CategoryItem } from "../constants/categories";
import { categoryCover } from "../lib/categoryCover";

export type CategoryCardProps = {
  category: CategoryItem;
  productCount?: number;
  onPress: NonNullable<React.ComponentProps<typeof Pressable>["onPress"]>;
  nativeID?: string;
};

export function CategoryCard({
  category,
  productCount,
  onPress,
  nativeID,
}: CategoryCardProps) {
  const [readyPhoto, setReadyPhoto] = useState<string>();
  const [unavailablePhoto, setUnavailablePhoto] = useState<string>();
  const { imageUrl } = category;
  const cover = categoryCover(category.id);

  return (
    <Pressable
      style={({ pressed }) => [
        styles.card,
        pressed && styles.cardPressed,
      ]}
      nativeID={nativeID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Browse ${category.name} category`}
    >
      <View style={[styles.image, { backgroundColor: cover.color }]} pointerEvents="none"
        testID={`category-cover-fallback-${category.id}`} accessible={false} aria-hidden>
        <Ionicons name={cover.icon} size={84} color="rgba(255,255,255,0.34)" style={styles.fallbackIcon}
          accessible={false} aria-hidden />
      </View>
      {!!imageUrl && imageUrl !== unavailablePhoto && (
        <Image
          key={imageUrl}
          testID={`category-cover-photo-${category.id}`}
          source={{ uri: imageUrl }}
          style={[styles.image, { opacity: readyPhoto === imageUrl ? 1 : 0 }]}
          resizeMode="cover"
          onLoad={() => setReadyPhoto(imageUrl)}
          onError={() => setUnavailablePhoto(imageUrl)}
          accessible={false}
          aria-hidden
        />
      )}

      {/* Dark overlay for editorial contrast */}
      <View style={styles.overlay} />

      {/* Card Content */}
      <View style={styles.content}>
        <View style={styles.topRow}>
          {typeof productCount === "number" && productCount > 0 ? (
            <View style={styles.countBadge}>
              <Text style={styles.countText}>
                {productCount} {productCount === 1 ? "item" : "items"}
              </Text>
            </View>
          ) : (
            <View style={styles.exploreBadge}>
              <Text style={styles.exploreBadgeText}>DISCOVER</Text>
            </View>
          )}
          <View style={styles.arrowIconWrap}>
            <Ionicons name="arrow-forward" size={14} color="#fff" />
          </View>
        </View>

        <View style={styles.bottomMeta}>
          <Text style={styles.title}>
            {category.name}
          </Text>
          {!!category.subtitle && (
            <Text style={styles.subtitle}>
              {category.subtitle}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 170,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#1a1a1a",
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  image: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  fallbackIcon: {
    position: "absolute",
    right: 12,
    bottom: 12,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0, 0, 0, 0.42)",
  },
  content: {
    flexGrow: 1,
    padding: 14,
    gap: 16,
    justifyContent: "space-between",
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  countBadge: {
    flexShrink: 1,
    backgroundColor: "rgba(255, 255, 255, 0.22)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.35)",
  },
  countText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  exploreBadge: {
    flexShrink: 1,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
  },
  exploreBadgeText: {
    color: "rgba(255, 255, 255, 0.9)",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  arrowIconWrap: {
    flexShrink: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.3)",
  },
  bottomMeta: {
    gap: 3,
  },
  title: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 0.2,
    textShadowColor: "rgba(0, 0, 0, 0.4)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  subtitle: {
    color: "rgba(255, 255, 255, 0.82)",
    fontSize: 11,
    fontWeight: "500",

  },
});
