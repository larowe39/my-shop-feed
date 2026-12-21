import { SafeAreaView } from "react-native-safe-area-context";
import { profileSignInHref } from "../../lib/authReturn";
import { avatarImageUrl } from "../../lib/avatarImageUrl";
import { accountDeletionEnabled } from "../../lib/accountDeletion";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
// app/(tabs)/profile.tsx
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useId, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { INDEPENDENT_PRIVATE_COLLECTIONS } from "../../lib/privateCollectionPilot";
import { ProfileCollections } from "../../components/ProfileCollections";
import { SavedCollection } from "../../components/SavedCollection";
import { useAuth } from "../../hooks/AuthContext";
import { orderSavedProducts } from "../../lib/savedCollection";
import { useSignOutFeedback } from "../../hooks/use-sign-out-feedback";
import { useProducts } from "../../hooks/ProductsContext";
import { useOlderSavedPublicPhotos } from "../../hooks/useOlderPublicPhoto";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { trackEvent } from "../../lib/analytics";
import { supabase } from "../../lib/supabase";
import { startProfileReadWindow } from "../../lib/profileReadWindow";

const PROFILE_COLLECTIONS = process.env.EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS === "1";

type UserProfile = {
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
};

export default function ProfileScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { products, withheldCatalogProductIds, sellerProfiles, savedIds, savedReadStatus, refreshReactions, setProductSaved, loading: productsLoading, error, refresh } = useProducts();
  const { blockedSellerIds, status: blocksStatus, canShowSeller, retry: retrySellerBlocks } = useSellerBlocks();
  const [profileResult, setProfileResult] = useState<{
    userId: string;
    attempt: number;
    profile: UserProfile | null;
    status: "loading" | "retrying" | "ready" | "error";
  }>();
  const [profileAttempt, setProfileAttempt] = useState(0);
  const { requestSignOut, signingOut, signOutError } = useSignOutFeedback();
  const viewerId = user?.id;
  const [collectionOwner, setCollectionOwner] = useState<string | null>(null);
  const [profileFocused, setProfileFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setProfileFocused(true);
    return () => setProfileFocused(false);
  }, []));
  const showCollections = PROFILE_COLLECTIONS && Boolean(viewerId) && collectionOwner === viewerId;
  React.useEffect(() => {
    setCollectionOwner((owner) => owner === viewerId ? owner : null);
  }, [viewerId]);
  const profileFocusPrefix = useId();
  const recentlyViewedFocusId = `${profileFocusPrefix}-recently-viewed`;
  const rememberBlockFocus = useListingReturnFocus(viewerId ?? "guest", 0, recentlyViewedFocusId);
  const ownProfile = profileResult?.userId === viewerId ? profileResult : undefined;
  const profile = ownProfile?.profile;
  const profileRetrying = ownProfile?.status === "retrying" ||
    (ownProfile?.status === "error" && ownProfile.attempt !== profileAttempt);
  const profileFailed = ownProfile?.status === "error" && !profileRetrying;

  useFocusEffect(useCallback(() => {
    if (!viewerId) return;
    const controller = new AbortController();
    setProfileResult((current) => {
      const previous = current?.userId === viewerId ? current : undefined;
      return {
        userId: viewerId,
        attempt: profileAttempt,
        profile: previous?.profile ?? null,
        status: previous?.status === "error" || previous?.status === "retrying" ? "retrying" : "loading",
      };
    });
    const matchesRequest = (result: typeof profileResult) =>
      result?.userId === viewerId && result.attempt === profileAttempt;
    const markFailed = () => {
      if (controller.signal.aborted) return;
      setProfileResult((current) => current && matchesRequest(current)
        ? { ...current, status: "error" } : current);
    };
    // A held details read must release the Retry control independently
    // of Saved. Cancelling the request on blur is not a failed read.
    const finishRead = startProfileReadWindow(controller, markFailed);
    const load = async () => {
      try {
        const { data, error: profileError } = await supabase
          .from("user_profiles")
          .select("display_name, avatar_url, bio")
          .eq("user_id", viewerId)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (controller.signal.aborted) return;
        if (profileError) throw profileError;
        setProfileResult((current) => matchesRequest(current)
          ? { userId: viewerId, attempt: profileAttempt, profile: data, status: "ready" } : current);
      } catch {
        markFailed();
      } finally {
        finishRead();
      }
    };
    void load();
    return () => {
      finishRead();
      controller.abort();
    };
  }, [viewerId, profileAttempt]));

  const missingSavedIds = useMemo(() => {
    const visibleIds = new Set(products.map((photo) => photo.id));
    return savedIds.filter((id) => !visibleIds.has(id) && !withheldCatalogProductIds.has(id));
  }, [withheldCatalogProductIds, products, savedIds]);
  // Recheck an older bookmark when returning from its detail. It could
  // have been withdrawn even though its private membership is unchanged.
  const olderSaved = useOlderSavedPublicPhotos(missingSavedIds,
    profileFocused && !loading && !productsLoading && !error && blocksStatus === "ready" && savedReadStatus === "ready", viewerId);
  const savedProducts = useMemo(() => orderSavedProducts(
    [...olderSaved.products.filter((photo) => canShowSeller(photo.user_id)), ...products], savedIds,
  ), [canShowSeller, olderSaved.products, products, savedIds]);
  const savedDisplayStatus = savedReadStatus !== "ready" ? savedReadStatus
    : olderSaved.status === "loading" || olderSaved.status === "error" ? olderSaved.status : "ready";

  if (loading) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.center}>
        <ActivityIndicator size="large" color="#111" />
        <Text style={styles.muted}>Loading…</Text>
      </SafeAreaView>
    );
  }

  if (!user) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.center}>
        <Text accessibilityRole="header" style={styles.title}>Profile</Text>
        <Text style={styles.muted}>You’re not signed in.</Text>

        <TouchableOpacity
          accessibilityRole="button"
          style={styles.button}
          onPress={() => router.push(profileSignInHref)}
        >
          <Text style={styles.buttonText}>Sign In</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const avatarUri = avatarImageUrl(profile?.avatar_url);
  const displayName = profile?.display_name?.trim() || "Creator";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* User Card */}
        <View style={styles.userCard}>
          <View style={styles.avatarWrapper}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Text style={styles.avatarPlaceholderText}>
                  {displayName.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.userDetails}>
            <Text accessibilityRole="header" style={styles.displayName}>{displayName}</Text>
            <Text style={styles.emailText}>{user.email}</Text>
            {!!profile?.bio && <Text style={styles.bioText} numberOfLines={2}>{profile.bio}</Text>}
          </View>
        </View>

        {(profileFailed || profileRetrying) && (
          <View style={styles.profileNotice}>
            <Text accessibilityRole={profileFailed ? "alert" : undefined}
              accessibilityLiveRegion="polite" style={styles.muted}>
              {profileFailed ? "Couldn’t load your profile details. You can still use Saved." : "Retrying profile details…"}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Retry profile details"
              accessibilityState={{ busy: profileRetrying, disabled: profileRetrying }}
              disabled={profileRetrying}
              onPress={() => setProfileAttempt((attempt) => attempt + 1)}
              style={styles.profileRetry}
            >
              <Text style={styles.actionButtonText}>{profileRetrying ? "Retrying…" : "Retry profile details"}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Profile Action Buttons */}
        <View accessibilityRole="group" accessibilityLabel="Profile actions" style={styles.actionButtonsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Edit Profile"
            style={[styles.actionButton, styles.compactAction]}
            onPress={() => router.push("/edit-profile")}
          >
            <Ionicons accessible={false} name="pencil-outline" size={15} color="#111" />
            <Text style={styles.actionButtonText}>Edit Profile</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Public Profile"
            style={[styles.actionButton, styles.compactAction]}
            onPress={() => router.push(`/seller/${encodeURIComponent(user.id)}`)}
          >
            <Ionicons accessible={false} name="images-outline" size={15} color="#111" />
            <Text style={styles.actionButtonText}>Public Profile</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
            accessibilityState={{ busy: signingOut, disabled: signingOut }}
            style={[styles.actionButton, styles.compactAction, styles.signOutActionBtn]}
            onPress={() => void requestSignOut()}
            disabled={signingOut}
          >
            <Ionicons accessible={false} name="log-out-outline" size={15} color="#b00020" />
            <Text style={[styles.signOutActionText, styles.flexLabel]}>{signingOut ? "Signing out…" : "Sign Out"}</Text>
          </TouchableOpacity>
        </View>

        {signOutError && <Text accessibilityRole="alert" style={styles.signOutActionText}>Couldn’t sign out. You’re still signed in. Try again.</Text>}

        {accountDeletionEnabled && (
          <TouchableOpacity
            style={[styles.actionButton, styles.signOutActionBtn]}
            accessibilityRole="button"
            onPress={() => router.push("/delete-account")}
          >
            <Text style={styles.signOutActionText}>Delete account</Text>
          </TouchableOpacity>
        )}

        <SellerListingStatus />
        {blocksStatus === "ready" && blockedSellerIds.size > 0 && (
          <View>
            <Text accessibilityRole="header" style={styles.savedTitle}>Blocked creators</Text>
            {[...blockedSellerIds].map((sellerId) => {
              const name = sellerProfiles[sellerId]?.display_name || `Creator • ${sellerId.slice(-6)}`;
              const blockFocusId = `${profileFocusPrefix}-block-${encodeURIComponent(sellerId)}`;
              return (
                <TouchableOpacity
                  key={sellerId}
                  nativeID={blockFocusId}
                  style={styles.actionButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Manage block for ${name}`}
                  onPress={(event) => {
                    rememberBlockFocus(event.target, blockFocusId);
                    router.push(`/seller/${encodeURIComponent(sellerId)}`);
                  }}
                >
                  <Text style={styles.actionButtonText}>{name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TouchableOpacity nativeID={recentlyViewedFocusId}
          accessibilityRole="button" accessibilityLabel="Recently Viewed" style={styles.actionButton}
          onPress={() => router.push("/recently-viewed")}>
          <Ionicons accessible={false} name="time-outline" size={18} color="#111" />
          <Text style={styles.actionButtonText}>Recently Viewed</Text>
        </TouchableOpacity>
        {PROFILE_COLLECTIONS && (
          <View style={styles.collectionTabs} accessibilityRole="tablist">
            {(["Saved", "Collections"] as const).map((tab) => (
              <TouchableOpacity key={tab} accessibilityRole="tab"
                accessibilityState={{ selected: showCollections === (tab === "Collections") }}
                aria-selected={showCollections === (tab === "Collections")}
                style={[styles.actionButton, styles.collectionTab,
                  showCollections === (tab === "Collections") && styles.collectionTabSelected]}
                onPress={() => setCollectionOwner(tab === "Collections" ? user.id : null)}>
                <Text style={styles.actionButtonText}>{tab}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {showCollections ? <ProfileCollections key={user.id} accountId={user.id}
          products={INDEPENDENT_PRIVATE_COLLECTIONS ? products : savedProducts}
          independent={INDEPENDENT_PRIVATE_COLLECTIONS} canShowSeller={canShowSeller}
          withheld={withheldCatalogProductIds}
          photosReady={!productsLoading && !error && blocksStatus === "ready" &&
            (INDEPENDENT_PRIVATE_COLLECTIONS || savedDisplayStatus === "ready")}
          photosFailed={Boolean(error || blocksStatus === "error" ||
            (!INDEPENDENT_PRIVATE_COLLECTIONS && savedDisplayStatus === "error"))}
          onRetryPhotos={() => {
            if (blocksStatus === "error") retrySellerBlocks();
            if (error) void refresh();
            else if (!INDEPENDENT_PRIVATE_COLLECTIONS && savedReadStatus === "error") void refreshReactions("save");
            else if (!INDEPENDENT_PRIVATE_COLLECTIONS && olderSaved.status === "error") void olderSaved.retry();
          }}
          onOpen={(photo) => router.push(`/${encodeURIComponent(photo.id)}`)} />
        : <SavedCollection
          key={user.id}
          accountId={user.id}
          products={savedProducts}
          hasUnavailableSaves={savedIds.length > savedProducts.length}
          loading={productsLoading}
          listingStatus={blocksStatus}
          catalogError={error}
          onRetry={() => error ? refresh() : olderSaved.status === "error" ? olderSaved.retry() : refreshReactions("save")}
          onRefresh={refresh}
          onBrowseFeed={() => router.navigate("/")}
          savedReadStatus={savedDisplayStatus}
          onSetSaved={async (id, saved) => {
            const result = await setProductSaved(id, saved);
            return result === "unconfirmed" ? result : result === "updated";
          }}
          onOpen={(product) => {
            trackEvent({
              eventType: "product_open",
              productId: product.id,
              sellerId: product.user_id ?? null,
              category: product.category ?? null,
              metadata: { source: "saved" },
            });
            router.push(`/${encodeURIComponent(String(product.id))}`);
          }}
          onImpression={(product) =>
            trackEvent({
              eventType: "product_impression",
              productId: product.id,
              sellerId: product.user_id ?? null,
              category: product.category ?? null,
              metadata: { source: "saved" },
            })
          }
        />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  collectionTabs: { flexDirection: "row", gap: 10 },
  collectionTab: { flex: 1, minHeight: 44, justifyContent: "center" },
  collectionTabSelected: { borderBottomColor: "#447253", borderBottomWidth: 3 },
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 24,
    gap: 14,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    backgroundColor: "#fff",
    gap: 10,
  },
  title: { fontSize: 22, fontWeight: "800" },
  muted: { color: "#666" },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 6,
  },
  avatarWrapper: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    borderColor: "#e5e5e5",
    overflow: "hidden",
    backgroundColor: "#f5f5f5",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
    borderRadius: 34,
  },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    borderRadius: 34,
    backgroundColor: "#ececec",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarPlaceholderText: {
    fontSize: 26,
    fontWeight: "800",
    color: "#777",
  },
  userDetails: {
    flex: 1,
    gap: 3,
  },
  displayName: {
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
  },
  emailText: {
    fontSize: 13,
    color: "#666",
  },
  bioText: {
    fontSize: 13,
    color: "#444",
    marginTop: 2,
  },
  profileNotice: { alignItems: "flex-start", gap: 4 },
  profileRetry: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10, borderWidth: 1,
    borderColor: "#ddd", borderRadius: 10, backgroundColor: "#fafafa" },
  actionButtonsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  compactAction: { flexGrow: 1, flexBasis: 108 },
  actionButton: {
    minHeight: 44,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#ddd",
    backgroundColor: "#fafafa",
  },
  actionButtonText: {
    flexShrink: 1,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
  },
  flexLabel: { flexShrink: 1, textAlign: "center" },
  signOutActionBtn: {
    borderColor: "#ffcdd2",
    backgroundColor: "#fff5f5",
  },
  signOutActionText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#b00020",
  },
  savedTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#111",
  },
  button: {
    backgroundColor: "#111",
    padding: 14,
    borderRadius: 12,
    marginTop: 8,
    minWidth: 160,
    alignItems: "center",
  },
  buttonText: { color: "#fff", fontWeight: "800" },
});
