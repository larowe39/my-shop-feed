import { SafeAreaView } from "react-native-safe-area-context";
import { avatarImageUrl } from "../lib/avatarImageUrl";
// app/edit-profile.tsx
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { usePreventRemove, useRouter } from "expo-router";
import type { User } from "@supabase/supabase-js";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useProducts } from "../hooks/ProductsContext";
import { supabase } from "../lib/supabase";
import { getListingPhotoFormat } from "../lib/listingDraft";
import { draftExitDecision } from "../lib/draftExit";
import { startProfileReadWindow } from "../lib/profileReadWindow";

function makeFileName(ext: string) {
  return `avatar-${Date.now()}-${Math.random().toString(16).slice(2)}.${ext}`;
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  if (authLoading) return <ProfileLoading />;
  if (!user) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.title}>Sign in required</Text>
        <Text style={styles.muted}>You must be signed in to edit your profile.</Text>
        <Pressable style={styles.btnPrimary} onPress={() => router.push("/sign-in")}>
          <Text style={styles.btnPrimaryText}>Sign In</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  return <OwnedProfileEditor key={user.id} user={user} />;
}

function ProfileLoading({ onBack }: { onBack?: () => void } = {}) {
  return (
    <SafeAreaView style={styles.center}>
      <ActivityIndicator size="large" color="#111" />
      <Text accessibilityLiveRegion="polite" style={styles.muted}>Loading profile…</Text>
      {onBack && (
        <Pressable accessibilityRole="button" style={[styles.btnSecondary, styles.loadingBack]} onPress={onBack}>
          <Text style={styles.btnSecondaryText}>Back</Text>
        </Pressable>
      )}
    </SafeAreaView>
  );
}

function AvatarPreview({ uri, initial, uploading }: { uri: string | null; initial: string; uploading: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <View style={styles.avatarWrapper}>
        {uri && !failed ? (
          <Image
            accessibilityLabel="Profile photo preview"
            accessible
            source={{ uri }}
            style={styles.avatarImage}
            onError={() => setFailed(true)}
          />
        ) : (
          <View style={styles.avatarPlaceholder} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.avatarPlaceholderText}>{initial}</Text>
          </View>
        )}
        {uploading && (
          <View style={styles.avatarLoadingOverlay}>
            <ActivityIndicator color="#fff" />
          </View>
        )}
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={styles.previewHint}>
          Couldn’t load this photo preview. Try another image.
        </Text>
      )}
    </>
  );
}

function OwnedProfileEditor({ user }: { user: User }) {
  const router = useRouter();
  const { refresh } = useProducts();
  const userId = user.id;
  const fallbackName = user.user_metadata?.full_name ?? user.email?.split("@")[0] ?? "Seller";
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [initialProfile, setInitialProfile] = useState({ name: "", bio: "", avatar: "" });
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [approvedExit, setApprovedExit] = useState(false);
  const pendingExit = useRef<(() => void) | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const storedDraft = useRef<{ photo: ImagePicker.ImagePickerAsset; url: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerLock = useRef(false);
  const editorActive = useRef(false);
  useLayoutEffect(() => {
    editorActive.current = true;
    return () => { editorActive.current = false; };
  }, []);
  const [loadStatus, setLoadStatus] = useState<"loading" | "error" | "ready">("loading");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [slowSave, setSlowSave] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<"missing-name" | "bad-avatar" | "bad-photo" | "upload-error" | "error" | "saved" | null>(null);
  const saveLock = useRef(false);
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const avatarInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const finishRead = startProfileReadWindow(controller, () => setLoadStatus("error"));
    const fetchProfile = async () => {
      try {
        const { data, error } = await supabase
          .from("user_profiles")
          .select("display_name, avatar_url, bio")
          .eq("user_id", userId)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (error) throw error;
        if (controller.signal.aborted) return;
        const initial = {
          name: data ? data.display_name ?? "" : fallbackName,
          bio: data?.bio ?? "",
          avatar: data?.avatar_url ?? "",
        };
        setInitialProfile(initial);
        setDisplayName(initial.name);
        setBio(initial.bio);
        setAvatarUrl(initial.avatar);
        setLoadStatus("ready");
      } catch {
        if (!controller.signal.aborted) setLoadStatus("error");
      } finally {
        finishRead();
      }
    };
    void fetchProfile();
    return () => {
      finishRead();
      controller.abort();
    };
  }, [userId, fallbackName, loadAttempt]);

  useEffect(() => {
    if (!saving) return;
    const timer = setTimeout(() => setSlowSave(true), 6_000);
    return () => clearTimeout(timer);
  }, [saving]);

  const hasDraft = loadStatus === "ready" && (
    displayName.trim() !== initialProfile.name.trim() ||
    bio.trim() !== initialProfile.bio.trim() ||
    avatarUrl.trim() !== initialProfile.avatar.trim() ||
    avatarDraft !== null
  );
  const exitDecision = () => draftExitDecision(hasDraft, saveLock.current);
  const promptToDiscard = () => {
    Keyboard.dismiss();
    setConfirmLeave(true);
  };
  const disablePrevention = usePreventRemove(
    !approvedExit && draftExitDecision(hasDraft, saving) !== "leave",
    ({ repeat }) => {
      if (exitDecision() !== "confirm") return;
      pendingExit.current = repeat;
      promptToDiscard();
    },
  );
  const leaveEditor = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/profile");
  };
  const goBack = () => {
    const decision = exitDecision();
    if (decision === "confirm") promptToDiscard();
    if (decision === "leave") leaveEditor();
  };
  const keepEditing = () => {
    pendingExit.current = null;
    setConfirmLeave(false);
  };
  const discardChanges = () => {
    const repeat = pendingExit.current;
    pendingExit.current = null;
    setApprovedExit(true);
    setConfirmLeave(false);
    if (repeat) repeat();
    else {
      disablePrevention();
      leaveEditor();
    }
  };

  const handlePickImage = async () => {
    if (saveLock.current || pickerLock.current) return;
    pickerLock.current = true;
    try {
      if (Platform.OS !== "web") {
        setPickerOpen(true);
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!editorActive.current) return;
        if (!permission.granted) {
          Alert.alert("Permission needed", "Please allow photo library access to change your avatar.");
          return;
        }
      }

      // Browsers require the chooser to open directly in the tap handler,
      // before waiting on a permission promise or disabling the control.
      const picker = ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (Platform.OS === "web") setPickerOpen(true);
      const result = await picker;
      if (!editorActive.current || result.canceled || !result.assets[0]?.uri) return;
      const selected = result.assets[0];
      if (!getListingPhotoFormat(selected)) {
        setSaveFeedback("bad-photo");
        return;
      }
      storedDraft.current = null;
      setAvatarDraft(selected);
      setSaveFeedback(null);
    } catch {
      if (editorActive.current) setSaveFeedback("bad-photo");
    } finally {
      pickerLock.current = false;
      if (editorActive.current) setPickerOpen(false);
    }
  };

  const uploadAvatarDraft = async (selected: ImagePicker.ImagePickerAsset) => {
    const cached = storedDraft.current;
    if (cached?.photo === selected) return cached.url;

    const response = await fetch(selected.uri);
    if (!response.ok) throw new Error("Could not read the selected photo");
    const format = getListingPhotoFormat(selected, response.headers.get("content-type"));
    if (!format) throw new Error("Unsupported avatar format");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || !editorActive.current) throw new Error("No photo to upload");

    const path = `${userId}/${makeFileName(format.extension)}`;
    const bucket = supabase.storage.from("product-images");
    const { error } = await bucket.upload(path, bytes, { contentType: format.contentType, cacheControl: "3600" });
    if (error || !editorActive.current) throw new Error("Could not finish the upload");
    const url = avatarImageUrl(bucket.getPublicUrl(path).data.publicUrl);
    if (!url) throw new Error("Could not confirm the photo address");
    storedDraft.current = { photo: selected, url };
    return url;
  };

  const handleSave = async () => {
    if (loadStatus !== "ready" || pickerLock.current || saveLock.current) return;
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setSaveFeedback("missing-name");
      nameInput.current?.focus();
      return;
    }

    const changedAvatar = avatarUrl.trim() !== initialProfile.avatar.trim();
    const checkedAvatar = avatarImageUrl(avatarUrl);
    if (!avatarDraft && changedAvatar && avatarUrl.trim() && !checkedAvatar) {
      setSaveFeedback("bad-avatar");
      avatarInput.current?.focus();
      return;
    }

    saveLock.current = true;
    setSlowSave(false);
    setSaving(true);
    setSaveFeedback(null);
    let awaitingAvatar = Boolean(avatarDraft);
    try {
      setUploadingImage(awaitingAvatar && storedDraft.current?.photo !== avatarDraft);
      const nextAvatar = avatarDraft ? await uploadAvatarDraft(avatarDraft)
        : changedAvatar ? checkedAvatar : initialProfile.avatar || null;
      if (!editorActive.current) return;
      awaitingAvatar = false;
      setUploadingImage(false);
      const { error } = await supabase.from("user_profiles").upsert({
        user_id: userId,
        display_name: trimmedName,
        bio: bio.trim() || null,
        avatar_url: nextAvatar,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });

      if (error) throw error;
      if (!editorActive.current) return;
      setInitialProfile({ name: trimmedName, bio: bio.trim(), avatar: nextAvatar ?? "" });
      setAvatarUrl(nextAvatar ?? "");
      setAvatarDraft(null);
      storedDraft.current = null;
      setSaveFeedback("saved");
      // A follow-up feed refresh cannot turn a confirmed write into a failure.
      void refresh().catch(() => {});
    } catch {
      if (editorActive.current) setSaveFeedback(awaitingAvatar ? "upload-error" : "error");
    } finally {
      saveLock.current = false;
      if (editorActive.current) {
        setUploadingImage(false);
        setSaving(false);
      }
    }
  };

  if (loadStatus === "loading") return <ProfileLoading onBack={goBack} />;
  if (loadStatus === "error") {
    return (
      <SafeAreaView style={styles.center}>
        <Text accessibilityRole="header" style={styles.title}>Edit Profile</Text>
        <Text accessibilityRole="alert" style={styles.muted}>Couldn’t load your profile. Try again before editing.</Text>
        <Pressable accessibilityRole="button" style={styles.btnPrimary} onPress={() => {
          setLoadStatus("loading");
          setLoadAttempt((attempt) => attempt + 1);
        }}>
          <Text style={styles.btnPrimaryText}>Retry profile</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.btnSecondary} onPress={goBack}>
          <Text style={styles.btnSecondaryText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  const busy = saving || pickerOpen;
  const previewAvatarUri = avatarDraft?.uri ?? avatarImageUrl(avatarUrl);

  return (
    <SafeAreaView style={styles.container}>
      <Modal visible={confirmLeave} transparent onRequestClose={keepEditing}>
        <View style={styles.leaveOverlay}>
          <View accessibilityViewIsModal style={styles.leaveCard}>
            <Text accessibilityRole="header" style={styles.title}>Discard unsaved profile edits?</Text>
            <Text style={styles.leaveBody}>Leaving now will discard your unsaved text and photo changes.</Text>
            <Pressable accessibilityRole="button" style={styles.btnPrimary} onPress={keepEditing}>
              <Text style={styles.btnPrimaryText}>Keep editing</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.btnSecondary} onPress={discardChanges}>
              <Text style={styles.btnSecondaryText}>Discard changes</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.navBar}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.backBtn} disabled={saving} accessibilityState={{ disabled: saving }} onPress={goBack}>
            <Ionicons name="chevron-back" size={22} color="#111" />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text accessibilityRole="header" style={styles.navTitle}>Edit Profile</Text>
          <View style={{ width: 60 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Avatar Section */}
          <View style={styles.avatarSection}>
            <AvatarPreview
              key={previewAvatarUri ?? "no-avatar"}
              uri={previewAvatarUri}
              initial={(displayName.trim() || "S").charAt(0).toUpperCase()}
              uploading={uploadingImage}
            />

            <Pressable
              style={styles.changePhotoBtn}
              accessibilityRole="button"
              accessibilityLabel="Change Photo"
              accessibilityState={{ disabled: busy, busy: pickerOpen }}
              onPress={handlePickImage}
              disabled={busy}
            >
              <Ionicons name="camera-outline" size={18} color="#111" />
              <Text style={styles.changePhotoText}>
                {pickerOpen ? "Choosing photo…" : "Change Photo"}
              </Text>
            </Pressable>
            {avatarDraft && (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.fieldHint}>
                  Photo selected. It uploads when you save.
                </Text>
                <Pressable accessibilityRole="button" disabled={busy} style={styles.changePhotoBtn} onPress={() => {
                  storedDraft.current = null;
                  setAvatarDraft(null);
                  setSaveFeedback(null);
                }}>
                  <Text style={styles.changePhotoText}>Remove selected photo</Text>
                </Pressable>
              </>
            )}
          </View>

          {/* Form Fields */}
          <View style={styles.formGroup}>
            <Text style={styles.label}>Display Name *</Text>
            <TextInput
              style={styles.input}
              ref={nameInput}
              accessibilityLabel="Display Name"
              aria-required={true}
              aria-invalid={saveFeedback === "missing-name"}
              value={displayName}
              editable={!saving}
              onChangeText={(value) => { setDisplayName(value); setSaveFeedback(null); }}
              placeholder="e.g. Vintage Vault"
              placeholderTextColor="#999"
              autoCapitalize="words"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Bio</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              accessibilityLabel="Bio"
              value={bio}
              editable={!saving}
              onChangeText={(value) => { setBio(value); setSaveFeedback(null); }}
              placeholder="Tell shoppers about your store, drops, and curation style…"
              placeholderTextColor="#999"
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
          </View>

          <View style={styles.formGroup}>
            <Text style={styles.label}>Avatar Image URL (Optional)</Text>
            <TextInput
              style={styles.input}
              ref={avatarInput}
              accessibilityLabel="Avatar Image URL"
              aria-invalid={saveFeedback === "bad-avatar"}
              inputMode="url"
              value={avatarUrl}
              editable={!saving}
              onChangeText={(value) => {
                storedDraft.current = null;
                setAvatarDraft(null);
                setAvatarUrl(value);
                setSaveFeedback(null);
              }}
              placeholder="https://..."
              placeholderTextColor="#999"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.fieldHint}>
              You can paste an image URL or use Change Photo above to upload an image.
            </Text>
          </View>

          {saving && (
            <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.muted}>
              {uploadingImage
                ? slowSave ? "Still uploading your profile photo. Your changes aren’t confirmed yet." : "Uploading your profile photo…"
                : slowSave ? "Still waiting for save confirmation. No need to tap again." : "Saving your profile changes…"}
            </Text>
          )}
          {saveFeedback && (
            <Text
              accessibilityRole={saveFeedback === "saved" ? undefined : "alert"}
              accessibilityLiveRegion="polite"
              style={saveFeedback === "saved" ? styles.saved : styles.failure}
            >
              {saveFeedback === "saved" ? "Profile saved."
                : saveFeedback === "missing-name" ? "Enter a display name before saving."
                : saveFeedback === "bad-avatar" ? "Enter a full HTTP or HTTPS image URL, or leave it blank."
                : saveFeedback === "bad-photo" ? "Choose a supported photo from your library."
                : saveFeedback === "upload-error" ? "Couldn’t upload the photo. Your edits are still here. Try again."
                : "Couldn’t save your profile. Your edits are still here. Try again."}
            </Text>
          )}
          <View style={styles.actionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save Changes"
              accessibilityState={{ disabled: busy, busy: saving }}
              style={[styles.btnPrimary, busy && styles.btnDisabled]}
              disabled={busy}
              onPress={handleSave}
            >
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.btnPrimaryText}>Save Changes</Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              style={styles.btnSecondary}
              disabled={saving}
              onPress={goBack}
            >
              <Text style={styles.btnSecondaryText}>{saveFeedback === "saved" ? "Done" : "Cancel"}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  leaveOverlay: {
    flex: 1, justifyContent: "center", alignItems: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.4)",
  },
  leaveCard: { width: "100%", maxWidth: 380, padding: 20, gap: 12, borderRadius: 16, backgroundColor: "#fff" },
  leaveBody: { color: "#555", fontSize: 15, lineHeight: 21 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
    backgroundColor: "#fff",
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minWidth: 60,
  },
  backText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111",
  },
  navTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    gap: 20,
  },
  title: {
    fontSize: 22,
    fontWeight: "800",
    color: "#111",
  },
  muted: {
    color: "#666",
    fontSize: 14,
    textAlign: "center",
  },
  saved: { color: "#116543" },
  failure: { color: "#b00020" },
  avatarSection: {
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 8,
  },
  avatarWrapper: {
    width: 96,
    height: 96,
    borderRadius: 48,
    position: "relative",
    borderWidth: 1,
    borderColor: "#e5e5e5",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 48,
    backgroundColor: "#f5f5f5",
  },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    borderRadius: 48,
    backgroundColor: "#f0f0f0",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarPlaceholderText: {
    fontSize: 36,
    fontWeight: "800",
    color: "#888",
  },
  avatarLoadingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  changePhotoBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fafafa",
  },
  changePhotoText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
  },
  formGroup: {
    gap: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: "#222",
  },
  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#111",
    backgroundColor: "#fafafa",
  },
  textArea: {
    minHeight: 88,
    lineHeight: 20,
  },
  fieldHint: {
    fontSize: 12,
    color: "#888",
    lineHeight: 16,
  },
  previewHint: { color: "#666", fontSize: 13, textAlign: "center" },
  actionRow: {
    marginTop: 10,
    gap: 10,
  },
  btnPrimary: {
    backgroundColor: "#111",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  btnPrimaryText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  btnSecondary: {
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#ddd",
  },
  loadingBack: { minHeight: 44, minWidth: 96, marginTop: 14, paddingHorizontal: 16 },
  btnSecondaryText: {
    color: "#555",
    fontSize: 15,
    fontWeight: "600",
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
