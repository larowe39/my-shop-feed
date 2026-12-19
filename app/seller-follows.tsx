import { SafeAreaView } from "react-native-safe-area-context";
import { avatarImageUrl } from "../lib/avatarImageUrl";
// app/seller-follows.tsx
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useListingReturnFocus } from "../hooks/use-listing-return-focus";
import { supabase } from "../lib/supabase";

type FollowUser = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  bio: string | null;
};

type FollowTab = "followers" | "following";
type FollowTabKeyEvent = Parameters<NonNullable<React.ComponentProps<typeof Pressable>["onKeyDown"]>>[0];

export default function SellerFollowsScreen() {
  const { user, loading: authPending } = useAuth();
  const { userId, type } = useLocalSearchParams<{ userId?: string | string[]; type?: string | string[] }>();
  const sellerId = String((Array.isArray(userId) ? userId[0] : userId) ?? "").trim();
  const initialTab = (Array.isArray(type) ? type[0] : type) === "following" ? "following" : "followers";
  // A route can stay mounted during sign-out on another tab. Keep rows and
  // in-flight reads scoped to the auth state that originally loaded them.
  return (
    <SellerFollowsList
      key={JSON.stringify([sellerId, initialTab, authPending, user?.id])}
      sellerId={sellerId}
      initialTab={initialTab}
      authPending={authPending}
    />
  );
}

async function readFollows(sellerId: string, signal: AbortSignal) {
  const [seller, followers, following] = await Promise.all([
    supabase.from("user_profiles").select("display_name").eq("user_id", sellerId).abortSignal(signal).maybeSingle(),
    supabase.from("user_follows").select("follower_id").eq("following_id", sellerId).abortSignal(signal),
    supabase.from("user_follows").select("following_id").eq("follower_id", sellerId).abortSignal(signal),
  ]);
  const followerIds = followers.error ? null : (followers.data ?? []).map((row) => row.follower_id).filter(Boolean);
  const followingIds = following.error ? null : (following.data ?? []).map((row) => row.following_id).filter(Boolean);
  const ids = [...new Set([...(followerIds ?? []), ...(followingIds ?? [])])];
  const profiles = new Map<string, FollowUser>();
  if (ids.length && !signal.aborted) {
    const { data, error } = await supabase.from("user_profiles")
      .select("user_id, display_name, avatar_url, bio").in("user_id", ids).abortSignal(signal);
    if (error) throw error;
    for (const profile of data ?? []) profiles.set(profile.user_id, {
      ...profile,
      display_name: profile.display_name || "Seller",
    });
  }
  const toProfile = (id: string): FollowUser =>
    profiles.get(id) ?? { user_id: id, display_name: "Seller", avatar_url: null, bio: null };
  return {
    sellerName: seller.data?.display_name || "Seller",
    followers: followerIds?.map(toProfile) ?? null,
    following: followingIds?.map(toProfile) ?? null,
  };
}

function SellerFollowsList({ sellerId, initialTab, authPending }: {
  sellerId: string; initialTab: FollowTab; authPending: boolean;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<FollowTab>(initialTab);
  const [loading, setLoading] = useState(Boolean(sellerId));
  const [refreshing, setRefreshing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState<string | null>(sellerId ? null : "Seller information is missing.");
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof readFollows>>>();
  const { sellerName = "Seller", followers = null, following = null } = snapshot ?? {};

  useEffect(() => {
    if (!sellerId || authPending) return;
    const controller = new AbortController();
    void readFollows(sellerId, controller.signal).then((data) => {
      if (controller.signal.aborted) return;
      setSnapshot(data);
      setError(null);
    }).catch((err: unknown) => {
      if (controller.signal.aborted) return;
      console.log("Error loading follows data", err);
      setError("Couldn’t load this list.");
    }).finally(() => {
      if (!controller.signal.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    });
    return () => controller.abort();
  }, [authPending, sellerId, refreshVersion]);

  const focusedRetry = useRef<{ tab: FollowTab; button: HTMLElement } | null>(null);
  const onRefresh = () => {
    if (!sellerId || refreshing) return;
    setRefreshing(true);
    setRefreshVersion((version) => version + 1);
  };

  const currentList = activeTab === "followers" ? followers : following;
  const rowFocusPrefix = useId();
  const followersControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const followingControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const tabId = (tab: FollowTab) => `${rowFocusPrefix}-tab-${tab}`;
  const panelId = `${rowFocusPrefix}-follow-panel`;
  const webTabProps = (tab: FollowTab) => Platform.OS === "web" ? {
    tabIndex: (activeTab === tab ? 0 : -1) as 0 | -1,
    "aria-controls": panelId,
    onKeyDown: (event: FollowTabKeyEvent) => {
      const key = "key" in event ? event.key : event.nativeEvent.key;
      const target = key === "Home" ? "followers" : key === "End" ? "following"
        : key === "ArrowLeft" || key === "ArrowRight" ? (tab === "followers" ? "following" : "followers")
          : null;
      if (!target) return;
      event.preventDefault();
      focusedRetry.current = null;
      setActiveTab(target);
      (target === "followers" ? followersControl : followingControl).current?.focus();
    },
  } : {};
  const webPanelProps = Platform.OS === "web" ? {
    role: "tabpanel" as const,
    "aria-labelledby": tabId(activeTab),
  } : {};
  const rememberRowFocus = useListingReturnFocus(JSON.stringify([sellerId, activeTab]));
  const currentTabLabel = activeTab === "followers" ? "Followers" : "Following";
  const currentError = error ?? (currentList === null ? `Couldn’t load ${currentTabLabel.toLowerCase()}.` : null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || refreshing) return;
    const saved = focusedRetry.current;
    focusedRetry.current = null;
    if (!saved || currentError || saved.tab !== activeTab) return;
    if (document.activeElement === document.body || document.activeElement === saved.button) {
      (activeTab === "followers" ? followersControl : followingControl).current?.focus();
    }
  }, [activeTab, currentError, refreshing]);
  const back = () => {
    if (router.canGoBack()) router.back();
    else if (sellerId) router.replace(`/seller/${encodeURIComponent(sellerId)}`);
    else router.replace("/search");
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Top App Bar */}
      <View style={styles.navBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back from followers" style={styles.backBtn} onPress={back}>
          <Ionicons name="chevron-back" size={22} color="#111" />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Text style={styles.navTitle} numberOfLines={1}>
          {sellerName}
        </Text>
        <View style={{ width: 60 }} />
      </View>

      {/* Segmented Tab Header */}
      <View style={styles.tabContainer} accessibilityRole="tablist" accessibilityLabel="Seller relationships">
        <Pressable
          style={[styles.tabButton, activeTab === "followers" && styles.tabButtonActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "followers" }}
          aria-selected={activeTab === "followers"}
          ref={followersControl}
          nativeID={tabId("followers")}
          {...webTabProps("followers")}
          onPress={() => { focusedRetry.current = null; setActiveTab("followers"); }}
        >
          <Text
            style={[
              styles.tabButtonText,
              activeTab === "followers" && styles.tabButtonTextActive,
            ]}
          >
            {followers ? `Followers (${followers.length})` : "Followers"}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.tabButton, activeTab === "following" && styles.tabButtonActive]}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "following" }}
          aria-selected={activeTab === "following"}
          ref={followingControl}
          nativeID={tabId("following")}
          {...webTabProps("following")}
          onPress={() => { focusedRetry.current = null; setActiveTab("following"); }}
        >
          <Text
            style={[
              styles.tabButtonText,
              activeTab === "following" && styles.tabButtonTextActive,
            ]}
          >
            {following ? `Following (${following.length})` : "Following"}
          </Text>
        </Pressable>
      </View>

      <View nativeID={panelId} style={styles.panel} {...webPanelProps}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#111" />
          <Text accessibilityLiveRegion="polite" style={styles.muted}>Loading...</Text>
        </View>
      ) : currentError ? (
        <View style={styles.center}>
          <Text accessibilityRole="alert" style={styles.errorText}>{currentError}</Text>
          {sellerId && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: refreshing, disabled: refreshing }}
              disabled={Platform.OS !== "web" && refreshing}
              aria-disabled={refreshing}
              style={styles.retryBtn}
              onPress={(event) => {
                if (refreshing) return;
                const target = event.target;
                const button = Platform.OS === "web" && target instanceof HTMLElement
                  ? target.closest<HTMLElement>('[role="button"]') : null;
                focusedRetry.current = button && button === document.activeElement ? { tab: activeTab, button } : null;
                onRefresh();
              }}
            >
              <Text style={styles.retryBtnText}>{refreshing ? "Retrying…" : `Retry ${currentTabLabel}`}</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <FlatList
          data={currentList ?? []}
          keyExtractor={(item) => item.user_id}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconCircle}>
                <Ionicons
                  name={activeTab === "followers" ? "people-outline" : "person-add-outline"}
                  size={32}
                  color="#888"
                />
              </View>
              <Text style={styles.emptyTitle}>
                {activeTab === "followers" ? "No followers yet" : "Not following anyone yet"}
              </Text>
              <Text style={styles.emptyDescription}>
                {activeTab === "followers"
                  ? "When users follow this profile, they will show up here."
                  : "When this seller follows other accounts, they will appear here."}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const avatarUri = avatarImageUrl(item.avatar_url);
            const rowFocusId = `${rowFocusPrefix}-${activeTab}-${item.user_id}`;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`View ${item.display_name}'s profile`}
                style={({ pressed }) => [
                  styles.userRow,
                  pressed && styles.userRowPressed,
                ]}
                nativeID={rowFocusId}
                onPress={(event) => {
                  rememberRowFocus(event.target, rowFocusId);
                  router.push(`/seller/${encodeURIComponent(item.user_id)}`);
                }}
              >
                {avatarUri ? (
                  <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarPlaceholderText}>
                      {(item.display_name || "S").charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={styles.userInfo}>
                  <Text style={styles.userName} numberOfLines={1}>
                    {item.display_name}
                  </Text>
                  {!!item.bio && (
                    <Text style={styles.userBio} numberOfLines={1}>
                      {item.bio}
                    </Text>
                  )}
                </View>

                <Ionicons name="chevron-forward" size={18} color="#bbb" />
              </Pressable>
            );
          }}
        />
      )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  panel: { flex: 1 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  muted: {
    color: "#666",
    fontSize: 14,
  },
  errorText: {
    color: "#b00020",
    fontSize: 15,
    textAlign: "center",
    fontWeight: "600",
  },
  retryBtn: {
    marginTop: 8,
    backgroundColor: "#111",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  retryBtnText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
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
    maxWidth: 180,
    textAlign: "center",
  },
  tabContainer: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  tabButton: {
    flex: 1,
    paddingVertical: 14,
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabButtonActive: {
    borderBottomColor: "#111",
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#777",
  },
  tabButtonTextActive: {
    color: "#111",
    fontWeight: "800",
  },
  listContent: {
    paddingVertical: 8,
    flexGrow: 1,
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#f8f8f8",
  },
  userRowPressed: {
    backgroundColor: "#f9f9f9",
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#f0f0f0",
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#f0f0f0",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarPlaceholderText: {
    fontSize: 20,
    fontWeight: "700",
    color: "#666",
  },
  userInfo: {
    flex: 1,
    gap: 3,
  },
  userName: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111",
  },
  userBio: {
    fontSize: 13,
    color: "#666",
    lineHeight: 18,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingTop: 60,
    gap: 10,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#f5f5f5",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111",
  },
  emptyDescription: {
    fontSize: 14,
    color: "#777",
    textAlign: "center",
    lineHeight: 20,
  },
});
