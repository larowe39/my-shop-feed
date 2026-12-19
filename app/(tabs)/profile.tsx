import { SafeAreaView } from "react-native-safe-area-context";
import { avatarImageUrl } from "../../lib/avatarImageUrl";
import { accountDeletionEnabled } from "../../lib/accountDeletion";
import { SellerListingStatus } from "../../components/SellerListingStatus";
import { useSellerBlocks } from "../../hooks/SellerBlocksContext";
// app/(tabs)/profile.tsx
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SavedCollection } from "../../components/SavedCollection";
import { useAuth } from "../../hooks/AuthContext";
import { orderSavedProducts } from "../../lib/savedCollection";
import { useSignOutFeedback } from "../../hooks/use-sign-out-feedback";
import { useProducts } from "../../hooks/ProductsContext";
import { trackEvent } from "../../lib/analytics";
import { supabase } from "../../lib/supabase";

type UserProfile = {
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
};

export default function ProfileScreen() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { products, sellerProfiles, savedIds, savedReadStatus, refreshReactions, setProductSaved, loading: productsLoading, error, refresh } = useProducts();
  const { blockedSellerIds, status: blocksStatus } = useSellerBlocks();
  const [profileResult, setProfileResult] = useState<{ userId: string; profile: UserProfile | null }>();
  const { requestSignOut, signingOut, signOutError } = useSignOutFeedback();
  const viewerId = user?.id;
  const profile = profileResult?.userId === viewerId ? profileResult?.profile : null;

  useFocusEffect(useCallback(() => {
    if (!viewerId) return;
    const controller = new AbortController();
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
        setProfileResult({ userId: viewerId, profile: data });
      } catch (err) {
        if (!controller.signal.aborted) console.log("Error loading user profile in profile tab", err);
      }
    };
    void load();
    return () => controller.abort();
  }, [viewerId]));

  const savedProducts = useMemo(() => orderSavedProducts(products, savedIds), [products, savedIds]);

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
        <Text style={styles.title}>Profile</Text>
        <Text style={styles.muted}>You’re not signed in.</Text>

        <TouchableOpacity
          style={styles.button}
          onPress={() => router.push("/sign-in")}
        >
          <Text style={styles.buttonText}>Sign In</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const avatarUri = avatarImageUrl(profile?.avatar_url);
  const displayName = profile?.display_name || user.email?.split("@")[0] || "Seller";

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
            <Text style={styles.displayName}>{displayName}</Text>
            <Text style={styles.emailText}>{user.email}</Text>
            {!!profile?.bio && <Text style={styles.bioText} numberOfLines={2}>{profile.bio}</Text>}
          </View>
        </View>

        {/* Profile Action Buttons */}
        <View style={styles.actionButtonsRow}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => router.push("/edit-profile")}
          >
            <Ionicons name="pencil-outline" size={15} color="#111" />
            <Text style={styles.actionButtonText}>Edit Profile</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => router.push(`/seller/${encodeURIComponent(user.id)}`)}
          >
            <Ionicons name="storefront-outline" size={15} color="#111" />
            <Text style={styles.actionButtonText}>Public Store</Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
            accessibilityState={{ busy: signingOut, disabled: signingOut }}
            style={[styles.actionButton, styles.signOutActionBtn]}
            onPress={() => void requestSignOut()}
            disabled={signingOut}
          >
            <Ionicons name="log-out-outline" size={15} color="#b00020" />
            <Text style={styles.signOutActionText}>{signingOut ? "Signing out…" : "Sign Out"}</Text>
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
            <Text style={styles.savedTitle}>Blocked sellers</Text>
            {[...blockedSellerIds].map((sellerId) => {
              const name = sellerProfiles[sellerId]?.display_name || `Seller • ${sellerId.slice(-6)}`;
              return (
                <TouchableOpacity
                  key={sellerId}
                  style={styles.actionButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Manage block for ${name}`}
                  onPress={() => router.push(`/seller/${encodeURIComponent(sellerId)}`)}
                >
                  <Text style={styles.actionButtonText}>{name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Recently Viewed" style={styles.actionButton}
          onPress={() => router.push("/recently-viewed")}>
          <Ionicons name="time-outline" size={18} color="#111" />
          <Text style={styles.actionButtonText}>Recently Viewed</Text>
        </TouchableOpacity>
        <SavedCollection
          key={user.id}
          products={savedProducts}
          loading={productsLoading}
          listingStatus={blocksStatus}
          catalogError={error}
          onRetry={() => void (error ? refresh() : refreshReactions())}
          onBrowseFeed={() => router.navigate("/")}
          savedReadStatus={savedReadStatus}
          onSetSaved={async (id, saved) => (await setProductSaved(id, saved)) === "updated"}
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
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  actionButtonsRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionButton: {
    flex: 1,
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
    fontSize: 13,
    fontWeight: "700",
    color: "#111",
  },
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
