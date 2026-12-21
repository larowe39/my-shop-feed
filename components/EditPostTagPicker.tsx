import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { TaggedUploadFields } from "./TaggedUploadFields";
import type { UploadBrand, UploadProduct } from "../lib/uploadCatalog";
import { catalogTagChoice, type CatalogTagChoice } from "../lib/listingCatalogTag";

export function EditPostTagPicker({ initialBrand, disabled, onChoose, onCancel }: {
  initialBrand: string;
  disabled: boolean;
  onChoose: (choice: CatalogTagChoice) => void;
  onCancel: () => void;
}) {
  const [brandText, setBrandText] = useState(initialBrand);
  const [brand, setBrand] = useState<UploadBrand | null>(null);
  const [product, setProduct] = useState<UploadProduct | null>(null);
  const choice = catalogTagChoice(brand, product);
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>Find a product to tag</Text>
      <Text style={styles.hint}>Choose an exact match. You can keep this post without a tag.</Text>
      <TaggedUploadFields brand={brandText} selectedBrand={brand} selectedProduct={product} disabled={disabled}
        onBrandText={(value) => { setBrandText(value); setBrand(null); setProduct(null); }}
        onBrand={(value) => { setBrandText(value.name); setBrand(value); setProduct(null); }}
        onProduct={setProduct} onMatchedCatalogPick={() => {}} />
      {product && !choice && (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          This suggestion is not verified in the product catalog. Choose a verified match or keep the post untagged.
        </Text>
      )}
      {choice && (
        <Pressable accessibilityRole="button" style={styles.action} disabled={disabled}
          accessibilityState={{ disabled }} accessibilityHint="Adds the product to the draft. Does not change the published photo."
          onPress={() => { if (!disabled) onChoose(choice); }}>
          <Text style={styles.heading}>Use this product tag</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" style={styles.action} onPress={onCancel}>
        <Text style={styles.heading}>Cancel product selection</Text>
      </Pressable>
    </View>
  );
}
const styles = StyleSheet.create({
  section: { padding: 12, gap: 8, borderRadius: 8, backgroundColor: "#F2F5F2" },
  heading: { color: "#234C39", fontWeight: "700" },
  hint: { color: "#48554D" },
  action: { minHeight: 44, justifyContent: "center" },
});
