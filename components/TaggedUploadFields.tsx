import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { combineUploadBrands, combineUploadProducts, findUploadBrands, findUploadProducts, type UploadBrand, type UploadProduct } from "../lib/uploadCatalog";

type Result<T> = { scope: string; rows: readonly T[]; state: "ready" | "error" };
const noResults: readonly never[] = [];

function useOptions<T>(key: string, fetchRows: (signal: AbortSignal) => Promise<T[]>) {
  const [attempt, setAttempt] = useState(0);
  const scope = JSON.stringify([key, attempt]);
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let active = true;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const debounce = setTimeout(() => {
      deadline = setTimeout(() => {
        if (active) setResult({ scope, state: "error", rows: [] });
        active = false;
        controller.abort();
      }, 5_000);
      void fetchRows(controller.signal).then((rows) => {
        if (active) setResult({ scope, state: "ready", rows });
      }).catch(() => {
        if (active) setResult({ scope, state: "error", rows: [] });
      }).finally(() => { if (deadline) clearTimeout(deadline); });
    }, 230);
    return () => {
      active = false;
      clearTimeout(debounce);
      if (deadline) clearTimeout(deadline);
      controller.abort();
    };
  }, [fetchRows, key, scope]);
  const current = key && result?.scope === scope ? result : undefined;
  return {
    rows: current?.rows ?? noResults,
    state: current?.state ?? (key ? "loading" : "idle"),
    retry: () => setAttempt((previous) => previous + 1),
  };
}

type Props = {
  brand: string;
  selectedBrand: UploadBrand | null;
  selectedProduct: UploadProduct | null;
  disabled: boolean;
  onBrandText: (text: string) => void;
  onBrand: (item: UploadBrand) => void;
  onProduct: (item: UploadProduct | null) => void;
};

export function TaggedUploadFields({
  brand, selectedBrand, selectedProduct, disabled, onBrandText, onBrand, onProduct,
}: Props) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const [productSearch, setProductSearch] = useState("");
  const brandTerm = brand.trim();
  const searchBrands = useCallback((signal: AbortSignal) => findUploadBrands(brandTerm, signal), [brandTerm]);
  const brandRead = useOptions(focused && !disabled && !selectedBrand && brandTerm.length >= 2 ? brandTerm : "", searchBrands);
  const brandChoices = useMemo(() => !selectedBrand && brandTerm ? combineUploadBrands(brandTerm, brandRead.rows) : [],
    [brandRead.rows, brandTerm, selectedBrand]);
  const searchProducts = useCallback((signal: AbortSignal) =>
    selectedBrand ? findUploadProducts(selectedBrand, productSearch, signal) : Promise.resolve([]), [productSearch, selectedBrand]);
  const productRead = useOptions(focused && !disabled && selectedBrand && !selectedProduct
    ? JSON.stringify([selectedBrand.id, selectedBrand.slug, productSearch]) : "", searchProducts);
  const productChoices = useMemo(() => selectedBrand && productRead.state !== "idle"
    ? combineUploadProducts(selectedBrand, productSearch, productRead.rows) : [],
  [productRead.rows, productRead.state, productSearch, selectedBrand]);

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.heading}>Product details</Text>
      <Text style={styles.hint}>Optional. Skip these if you don’t know the brand or product.</Text>
      <Text style={styles.label}>Brand</Text>
      <TextInput accessibilityLabel="Brand" value={brand} editable={!disabled} maxLength={80} autoCorrect={false}
        placeholder="Start typing a brand" placeholderTextColor="#666" style={styles.input}
        onChangeText={(value) => {
          setProductSearch("");
          onBrandText(value);
        }} />
      {!selectedBrand && brandChoices.length > 0 && (
        <View style={styles.options} accessibilityLabel="Brand suggestions">
          {brandChoices.map((entry) => (
            <Pressable key={entry.id ?? entry.slug} accessibilityRole="button" accessibilityLabel={`Brand suggestion: ${entry.name}`}
              style={styles.option} disabled={disabled} onPress={() => { setProductSearch(""); onBrand(entry); }}>
              <Text style={styles.optionText}>{entry.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {brandRead.state === "loading" && <Text accessibilityLiveRegion="polite" style={styles.hint}>Checking more brands…</Text>}
      {brandRead.state === "error" && (
        <Pressable accessibilityRole="button" accessibilityLabel="Retry brand suggestions" style={styles.option} onPress={brandRead.retry}>
          <Text style={styles.optionText}>More brands are unavailable. Retry</Text>
        </Pressable>
      )}
      {!selectedBrand && !!brandTerm && brandRead.state !== "loading" &&
        <Text style={styles.hint}>Can’t find it? Keep what you typed. You can still post without a product.</Text>}
      {selectedBrand && (
        <>
          <Text style={styles.label}>Product</Text>
          {selectedProduct ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel="Change selected product" disabled={disabled}
                style={styles.option} onPress={() => { setProductSearch(""); onProduct(null); }}>
                <Text style={styles.optionText}>{selectedProduct.name} · Change</Text>
              </Pressable>
              {!selectedProduct.id && (
                <Text style={styles.hint}>This starter suggestion fills the category but doesn’t link a catalog product.</Text>
              )}
            </>
          ) : (
            <>
              <TextInput accessibilityLabel="Search products for selected brand" value={productSearch} editable={!disabled}
                placeholder={`Search ${selectedBrand.name} products`} placeholderTextColor="#666" maxLength={80}
                style={styles.input} onChangeText={setProductSearch} />
              {productRead.state === "loading" && (
                <Text accessibilityLiveRegion="polite" style={styles.hint}>
                  {productChoices.length ? "Showing starter products while checking the catalog…" : "Finding products…"}
                </Text>
              )}
              {productRead.state === "ready" && !productChoices.length &&
                <Text style={styles.hint}>No matching products for {selectedBrand.name}. You can still post.</Text>}
              {productRead.state === "error" && (
                <Pressable accessibilityRole="button" accessibilityLabel="Retry product suggestions" style={styles.option} onPress={productRead.retry}>
                  <Text style={styles.optionText}>More products are unavailable. Retry</Text>
                </Pressable>
              )}
              <View style={styles.options} accessibilityLabel={`Products from ${selectedBrand.name}`}>
                {productChoices.map((entry) => (
                  <Pressable key={entry.key} accessibilityRole="button"
                    accessibilityLabel={`Product suggestion: ${entry.name}${entry.model ? `, ${entry.model}` : ""}`}
                    style={styles.option} disabled={disabled} onPress={() => onProduct(entry)}>
                    <Text style={styles.optionText}>{entry.name}{entry.model ? ` · ${entry.model}` : ""}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8, marginBottom: 16 },
  heading: { color: "#19221C", fontSize: 20, fontWeight: "700" },
  label: { color: "#19221C", fontSize: 15, fontWeight: "700", marginTop: 4 },
  hint: { color: "#525A53", fontSize: 14 },
  input: { borderWidth: 1, borderColor: "#8C988E", borderRadius: 8, paddingHorizontal: 12, minHeight: 46, color: "#19221C", fontSize: 16 },
  options: { gap: 4 },
  option: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 7, backgroundColor: "#E9EFE8" },
  optionText: { fontSize: 15, fontWeight: "600", color: "#1C3221" },
});
