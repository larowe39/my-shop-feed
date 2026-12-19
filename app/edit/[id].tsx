import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StagingListingPhotoReplacement } from "../../components/StagingListingPhotoReplacement";
import { useAuth } from "../../hooks/AuthContext";
import { useProducts, type Product } from "../../hooks/ProductsContext";
import { ownsListing, prepareListingFields } from "../../lib/listingDraft";

type EditValues = { title: string; brand: string; price: string; category: string; url: string };
const fields = [
  { name: "title", placeholder: "Title" },
  { name: "brand", placeholder: "Brand" },
  { name: "price", placeholder: "Price (optional)" },
  { name: "category", placeholder: "Category" },
  { name: "url", placeholder: "URL (optional)" },
] as const;

function EditOwnedListing({ product, onFinish }: { product: Product; onFinish: () => void }) {
  const { updateProduct } = useProducts();
  // Remount on a listing or owner change, not on a feed refresh for this row.
  const [draft, setDraft] = useState<EditValues>(() => ({
    title: product.title ?? "",
    brand: product.brand ?? "",
    price: product.price == null ? "" : String(product.price),
    category: product.category ?? "",
    url: product.url ?? "",
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const savingRef = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const handleSave = async () => {
    if (savingRef.current || photoSaving) return;
    const checked = prepareListingFields(draft);
    setErrors(checked.errors);
    setSaveError(null);
    if (!checked.listing) return;

    savingRef.current = true;
    setSaving(true);
    try {
      await updateProduct(product.id, checked.listing);
    } catch {
      if (mounted.current) setSaveError("Couldn’t save those changes. Your edits are still here. Try again.");
      return;
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
    if (mounted.current) onFinish();
  };

  return (
    <SafeAreaView style={styles.container}>
      <Pressable accessibilityRole="button" onPress={onFinish} disabled={saving || photoSaving} style={styles.topBack}>
        <Text style={styles.topBackText}>← Back</Text>
      </Pressable>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>Edit product</Text>
          {fields.map(({ name, placeholder }) => (
            <View key={name} style={styles.field}>
              <TextInput
                style={[styles.input, errors[name] && styles.inputError]}
                value={draft[name]}
                onChangeText={(value) => {
                  setDraft((previous) => ({ ...previous, [name]: value }));
                  setErrors((previous) => ({ ...previous, [name]: "" }));
                }}
                accessibilityLabel={placeholder}
                placeholder={placeholder}
                editable={!saving}
                keyboardType={name === "price" ? "decimal-pad" : name === "url" ? "url" : "default"}
                autoCapitalize={name === "url" ? "none" : "sentences"}
              />
              {errors[name] ? <Text accessibilityRole="alert" style={styles.error}>{errors[name]}</Text> : null}
            </View>
          ))}
          {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
          <StagingListingPhotoReplacement product={product} disabled={saving} onBusy={setPhotoSaving} />

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: saving || photoSaving, busy: saving }}
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving || photoSaving}
          >
            {saving ? <ActivityIndicator /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function EditProductScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { products, loading: productsLoading, error: catalogError, refresh } = useProducts();
  const { user, loading: authLoading } = useAuth();
  const product = typeof id === "string" ? products.find((row) => row.id === id) : undefined;
  const onFinish = () => {
    if (router.canGoBack()) router.back();
    else if (product) router.replace(`/${encodeURIComponent(product.id)}`);
    else router.replace("/(tabs)");
  };

  if (authLoading || (!product && productsLoading)) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.header}>Loading listing…</Text>
      </SafeAreaView>
    );
  }

  if (!product && catalogError) {
    return (
      <SafeAreaView style={styles.container}>
        <Text accessibilityRole="alert" style={styles.header}>Couldn’t load this listing to edit.</Text>
        <Text style={styles.note}>Try loading the listing again.</Text>
        <Pressable accessibilityRole="button" style={styles.btn} onPress={() => void refresh()}>
          <Text style={styles.btnText}>Retry listing</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.topBack} onPress={onFinish}>
          <Text style={styles.topBackText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!product || !ownsListing(product.user_id, user?.id)) {
    return (
      <SafeAreaView style={styles.container}>
        <Text accessibilityRole="header" style={styles.header}>{product ? "Not allowed" : "Product not found"}</Text>
        {product ? <Text style={styles.note}>Only the person who posted this item can edit it.</Text> : null}
        <Pressable accessibilityRole="button" style={styles.btn} onPress={onFinish}>
          <Text style={styles.btnText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return <EditOwnedListing key={`${user?.id}:${product.id}`} product={product} onFinish={onFinish} />;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  topBack: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  topBackText: { fontSize: 16, fontWeight: "600" },

  field: { gap: 4 },
  error: { color: "#b00020", lineHeight: 20 },
  inputError: { borderColor: "#b00020" },

  content: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
    gap: 12,
  },

  title: { fontSize: 24, fontWeight: "800", marginBottom: 6 },
  header: { fontSize: 20, fontWeight: "800", padding: 16 },
  note: { paddingHorizontal: 16, color: "#666", marginBottom: 12 },

  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: "#fff",
  },

  saveBtn: {
    marginTop: 8,
    backgroundColor: "#111",
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 16 },

  btn: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: "#111",
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
});
