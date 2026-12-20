import * as ImagePicker from "expo-image-picker";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useProducts, type Product } from "../hooks/ProductsContext";
import { getListingPhotoFormat } from "../lib/listingDraft";
import { storeListingPhoto, type PickedListingPhoto } from "../lib/storeListingPhoto";
import { photoReplacementConfirmed, photoReplacementEnabled } from "../lib/stagingPhotoReplacement";
import { StagingHeicUploadError } from "../lib/stagingHeicUpload";
import { supabase } from "../lib/supabase";

type Draft = { photo: PickedListingPhoto; expectedPhoto: string | null };

export function StagingListingPhotoReplacement({
  product, disabled, onBusy, onDraft,
}: { product: Product; disabled: boolean; onBusy: (busy: boolean) => void; onDraft: (hasDraft: boolean) => void }) {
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
  const pickSequence = useRef(0);
  const pendingPick = useRef<number | null>(null);
  const nativePickerOpen = useRef(false);
  const [choosing, setChoosing] = useState(false);
  const keepChooserButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const chooserButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const focusAfterKeep = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || choosing) return;
    const previous = focusAfterKeep.current;
    focusAfterKeep.current = null;
    if (!previous || (document.activeElement !== previous && document.activeElement !== document.body)) return;
    const control: unknown = chooserButton.current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [choosing]);
  const saving = useRef(false);
  const uploaded = useRef<{ draft: Draft; token: string; path: string; locator: string } | null>(null);
  const confirmedPhoto = useRef<string | null>(null);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [alert, setAlert] = useState("");
  const [reopen, setReopen] = useState(false);
  useLayoutEffect(() => {
    onDraft(eligible && !product.moderation && Boolean(draft));
  }, [draft, eligible, product.moderation, onDraft]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const keepCurrentChoice = () => {
    const control: unknown = keepChooserButton.current;
    if (Platform.OS === "web" && control instanceof HTMLElement && document.activeElement === control) {
      focusAfterKeep.current = control;
    }
    pendingPick.current = null;
    setChoosing(false);
    onBusy(false);
    setAlert("");
    setMessage(draft ? "Kept the selected replacement." : "No replacement chosen. The current photo is unchanged.");
  };

  const choose = async () => {
    if (!eligible || disabled || reopen || pendingPick.current !== null || nativePickerOpen.current || saving.current || !token) return;
    const attempt = ++pickSequence.current;
    pendingPick.current = attempt;
    nativePickerOpen.current = Platform.OS !== "web";
    setChoosing(true);
    onBusy(true);
    setMessage("");
    setAlert("");
    const current = () => mounted.current && liveToken.current === token && pendingPick.current === attempt;
    try {
      if (Platform.OS !== "web") {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!current()) return;
        if (!permission.granted) {
          setAlert("Allow photo library access to choose a replacement.");
          return;
        }
      }
      const choice = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [4, 5], quality: 0.9,
      });
      if (!current()) return;
      if (choice.canceled || !choice.assets[0]?.uri) {
        setMessage(draft ? "Kept the selected replacement." : "No replacement chosen. The current photo is unchanged.");
        return;
      }
      if (!getListingPhotoFormat(choice.assets[0])) {
        setAlert(draft ? "Choose a supported photo. Your selected replacement was kept."
          : "Choose a supported photo. The current photo is unchanged.");
        return;
      }
      uploaded.current = null;
      setDraft({ photo: choice.assets[0], expectedPhoto: confirmedPhoto.current ?? product.image_url ?? null });
    } catch {
      if (current()) setAlert("Couldn’t select that photo. Your current listing photo is still in place.");
    } finally {
      nativePickerOpen.current = false;
      if (pendingPick.current === attempt) {
        pendingPick.current = null;
        if (mounted.current) {
          setChoosing(false);
          onBusy(false);
        }
      }
    }
  };

  const save = async () => {
    if (!eligible || disabled || reopen || product.moderation || pendingPick.current !== null || saving.current ||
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
    return <Text style={styles.hint}>This photo has entered review, so it can’t be replaced in the Staging pilot. You can still edit the post’s text.</Text>;
  }
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>Replace listing photo</Text>
      <Text style={styles.hint}>The current photo stays until the replacement is saved. This does not save your text edits.</Text>
      <Pressable ref={chooserButton} accessibilityRole="button"
        disabled={disabled || busy || reopen || choosing} onPress={choose} style={styles.outline}>
        <Text>{draft ? "Choose a different photo" : "Choose replacement photo"}</Text>
      </Pressable>
      {choosing && (
        <View style={styles.choiceNote}>
          <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
            Finish choosing before saving a replacement, or keep your current selection.
          </Text>
          <Pressable ref={keepChooserButton} accessibilityRole="button" onPress={keepCurrentChoice} style={styles.outline}>
            <Text>Keep current selection</Text>
          </Pressable>
        </View>
      )}
      {draft && <Text style={styles.hint}>Replacement selected, not yet saved.</Text>}
      {draft && !reopen && (
        <Pressable accessibilityRole="button" disabled={disabled || busy || choosing} style={styles.outline}
          onPress={() => {
            if (saving.current || pendingPick.current !== null) return;
            uploaded.current = null;
            setDraft(undefined);
            setAlert("");
            setMessage("Replacement selection cleared. The current photo is unchanged.");
          }}>
          <Text>Clear replacement selection</Text>
        </Pressable>
      )}
      {draft && !reopen && (
        <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: disabled || busy || choosing }}
          disabled={disabled || busy || choosing} onPress={save} style={styles.primary}>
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
  choiceNote: { gap: 6 },
  outline: { minHeight: 44, justifyContent: "center", alignItems: "center", padding: 10, borderWidth: 1, borderColor: "#999", borderRadius: 10 },
  primary: { minHeight: 44, justifyContent: "center", alignItems: "center", padding: 10, backgroundColor: "#111", borderRadius: 10 },
  primaryText: { color: "#fff", fontWeight: "700" },
  alert: { color: "#b00020" },
});
