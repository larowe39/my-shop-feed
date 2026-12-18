import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useProducts, type Product } from "../hooks/ProductsContext";
import { storeListingPhoto, type PickedListingPhoto } from "../lib/storeListingPhoto";
import { photoReplacementConfirmed, photoReplacementEnabled } from "../lib/stagingPhotoReplacement";
import { StagingHeicUploadError } from "../lib/stagingHeicUpload";
import { supabase } from "../lib/supabase";

type Draft = { photo: PickedListingPhoto; expectedPhoto: string | null };

export function StagingListingPhotoReplacement({
  product, disabled, onBusy,
}: { product: Product; disabled: boolean; onBusy: (busy: boolean) => void }) {
  const { session } = useAuth();
  const { refresh } = useProducts();
  const viewerId = session?.user.id;
  const token = session?.access_token;
  const liveToken = useRef(token);
  useLayoutEffect(() => {
    liveToken.current = token;
    return () => { liveToken.current = undefined; };
  }, [token]);
  const eligible = photoReplacementEnabled(
    process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT,
    product.user_id, viewerId,
  );
  const mounted = useRef(false);
  const picking = useRef(false);
  const saving = useRef(false);
  const uploaded = useRef<{ draft: Draft; token: string; path: string; locator: string } | null>(null);
  const confirmedPhoto = useRef<string | null>(null);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [alert, setAlert] = useState("");
  const [reopen, setReopen] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const choose = async () => {
    if (!eligible || disabled || reopen || picking.current || saving.current || !token) return;
    picking.current = true;
    try {
      if (Platform.OS !== "web") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          if (mounted.current) setAlert("Allow photo library access to choose a replacement.");
          return;
        }
      }
      const choice = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [4, 5], quality: 0.9,
      });
      if (!mounted.current || liveToken.current !== token || choice.canceled || !choice.assets[0]?.uri) return;
      uploaded.current = null;
      setDraft({ photo: choice.assets[0], expectedPhoto: confirmedPhoto.current ?? product.image_url ?? null });
      setMessage("");
      setAlert("");
    } catch {
      if (mounted.current) setAlert("Couldn’t select that photo. Your current listing photo is still in place.");
    } finally {
      picking.current = false;
    }
  };

  const save = async () => {
    if (!eligible || disabled || reopen || product.moderation || picking.current || saving.current ||
        !draft || !viewerId || !token) return;
    saving.current = true;
    onBusy(true);
    setBusy(true);
    setAlert("");
    setMessage("");
    const current = () => mounted.current && liveToken.current === token;
    let sentChange = false;
    try {
      let candidate = uploaded.current;
      if (!candidate || candidate.draft !== draft || candidate.token !== token) {
        const stored = await storeListingPhoto(draft.photo, viewerId, current, "0");
        if (!current()) return;
        candidate = { ...stored, draft, token };
        uploaded.current = candidate;
      }
      if (!current()) return;
      sentChange = true;
      const { data, error } = await supabase.rpc("replace_staging_listing_photo", {
        listing_id: product.id,
        expected_image_url: draft.expectedPhoto,
        new_object_path: candidate.path,
      });
      if (!current()) return;
      if (error || !photoReplacementConfirmed(data, product.id, candidate.locator)) {
        setReopen(true);
        if (error?.code === "40001") {
          setAlert("The listing photo changed elsewhere. Reopen this listing and check the current photo before trying again.");
        } else if (error?.code === "42501") {
          setAlert("This listing isn’t eligible for a replacement in staging. The existing photo was not changed.");
        } else {
          setAlert("Couldn’t confirm the replacement. Reopen this listing to check its photo before trying again.");
        }
        return;
      }
      confirmedPhoto.current = candidate.locator;
      uploaded.current = null;
      setDraft(undefined);
      setMessage("Replacement photo saved.");
      void refresh().catch(() => {});
    } catch (error) {
      if (!current()) return;
      if (sentChange) {
        setReopen(true);
        setAlert("Couldn’t confirm the replacement. Reopen this listing to check its photo before trying again.");
      } else {
        setAlert(error instanceof StagingHeicUploadError ? error.message :
          "Couldn’t upload the replacement. The old photo is still in place. Try again.");
      }
    } finally {
      saving.current = false;
      if (mounted.current) {
        setBusy(false);
        onBusy(false);
      }
    }
  };

  if (!eligible) return null;
  if (product.moderation) {
    return <Text style={styles.hint}>Photo replacement isn’t available for listings with a moderation record in staging.</Text>;
  }
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Replace listing photo</Text>
      <Text style={styles.hint}>The current photo stays until the replacement is saved. This does not save your text edits.</Text>
      <Pressable accessibilityRole="button" disabled={disabled || busy || reopen} onPress={choose} style={styles.outline}>
        <Text>{draft ? "Choose a different photo" : "Choose replacement photo"}</Text>
      </Pressable>
      {draft && <Text style={styles.hint}>Replacement selected, not yet saved.</Text>}
      {draft && !reopen && (
        <Pressable accessibilityRole="button" accessibilityState={{ busy }}
          disabled={disabled || busy} onPress={save} style={styles.primary}>
          <Text style={styles.primaryText}>{busy ? "Saving replacement…" : "Save replacement photo"}</Text>
        </Pressable>
      )}
      {alert ? <Text accessibilityRole="alert" style={styles.alert}>{alert}</Text> : null}
      {message ? <Text accessibilityLiveRegion="polite">{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { padding: 14, borderWidth: 1, borderColor: "#ddd", borderRadius: 12, gap: 8 },
  title: { fontSize: 17, fontWeight: "700" },
  hint: { color: "#555", lineHeight: 19 },
  outline: { alignItems: "center", padding: 10, borderWidth: 1, borderColor: "#999", borderRadius: 10 },
  primary: { alignItems: "center", padding: 10, backgroundColor: "#111", borderRadius: 10 },
  primaryText: { color: "#fff", fontWeight: "700" },
  alert: { color: "#b00020" },
});
