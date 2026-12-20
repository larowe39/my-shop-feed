import { SafeAreaView } from "react-native-safe-area-context";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { BrowseCatalogStatus, BrowsePhotoRefresh } from "../components/BrowseCatalogStatus";
import { CategorySearchBar } from "../components/CategorySearchBar";
import { ProductGrid } from "../components/ProductGrid";
import { SellerListingStatus } from "../components/SellerListingStatus";
import { useBrowseCatalogRetry } from "../hooks/use-browse-catalog-retry";
import { useAuth } from "../hooks/AuthContext";
import { useListingReturnFocus } from "../hooks/use-listing-return-focus";
import { useProducts } from "../hooks/ProductsContext";
import { useSellerBlocks } from "../hooks/SellerBlocksContext";
import { recentlyViewed } from "../lib/recentlyViewed";
import { historySignInHref } from "../lib/authReturn";
import { PHOTO_POST_CAPTION_ENABLED } from "../lib/photoPostCaption";
import { normalizeSearchQuery, prepareProductSearchGroups, searchPhotoCaptionExcerpt } from "../lib/searchRanking";
import { recentlyViewedStorageChange, type RecentlyViewed } from "../lib/recentlyViewedStore";

type HistoryAction = "enable" | "disable" | "clear" | "retry";
const actionErrors = {
  enable: "Couldn’t turn on history on this device. Try again.",
  disable: "Couldn’t finish turning off and clearing history on this device.",
  clear: "Couldn’t finish clearing history on this device.",
} as const;

type Snapshot = { viewerId: string; history?: RecentlyViewed; error?: boolean };

export default function RecentlyViewedScreen() {
  const { user, loading } = useAuth();
  return <RecentlyViewedView key={user?.id ?? "signed-out"} viewerId={user?.id} authLoading={loading} />;
}

function RecentlyViewedView({ viewerId, authLoading }: { viewerId?: string; authLoading: boolean }) {
  const router = useRouter();
  const { products, loading: productsLoading, error: catalogError, refresh } = useProducts();
  const { status: blocksStatus } = useSellerBlocks();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [busy, setBusy] = useState(false);
  const [failedAction, setFailedAction] = useState<Exclude<HistoryAction, "retry">>();
  const [confirmation, setConfirmation] = useState<string>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [query, setQuery] = useState("");
  const mutation = useRef(false);
  const readVersion = useRef(0);
  const current = snapshot?.viewerId === viewerId ? snapshot : undefined;
  const history = current?.history;
  const backButton = useRef<ComponentRef<typeof Pressable>>(null);
  const historySearch = useRef<ComponentRef<typeof TextInput>>(null);
  const historyRefresh = useRef<ComponentRef<typeof Pressable>>(null);
  const historyRetry = useRef<ComponentRef<typeof Pressable>>(null);
  const clearButton = useRef<ComponentRef<typeof Pressable>>(null);
  const keepButton = useRef<ComponentRef<typeof Pressable>>(null);
  const confirmButton = useRef<ComponentRef<typeof Pressable>>(null);
  const nextConfirmationFocus = useRef<"keep" | "clear" | "back" | null>(null);
  useLayoutEffect(() => {
    const target = nextConfirmationFocus.current;
    nextConfirmationFocus.current = null;
    if (Platform.OS !== "web" || !target) return;
    const control: unknown = (target === "keep" ? keepButton : target === "clear" ? clearButton : backButton).current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [confirmClear]);
  const catalogRetry = useBrowseCatalogRetry({
    loading: productsLoading, failed: !!catalogError, refresh, primary: historySearch, fallback: backButton,
    successAction: historyRefresh, failureFallback: historyRetry,
    scope: JSON.stringify([viewerId, blocksStatus, history?.enabled, history?.ids, query]),
  });
  const rememberListingFocus = useListingReturnFocus(JSON.stringify([viewerId, blocksStatus, history?.enabled, query]));

  useFocusEffect(useCallback(() => {
    if (!viewerId) return;
    let active = true;
    const readCurrent = () => {
      const version = ++readVersion.current;
      void recentlyViewed.read(viewerId).then(
        (value) => {
          if (active && readVersion.current === version) setSnapshot({ viewerId, history: value });
        },
        () => {
          if (active && readVersion.current === version) setSnapshot({ viewerId, error: true });
        },
      );
    };
    const onStorage = (event: StorageEvent) => {
      // AsyncStorage on web uses this site's localStorage. These changes are
      // from another tab, not a hosted sync or a different person's history.
      if (event.storageArea !== window.localStorage) return;
      const change = recentlyViewedStorageChange(viewerId, event.key);
      if (!change) return;
      if (change === "reset") {
        const focused: unknown = document.activeElement;
        const back: unknown = backButton.current;
        if ((focused === keepButton.current || focused === confirmButton.current || focused === historySearch.current) && back instanceof HTMLElement &&
            back.getClientRects().length && !back.closest('[aria-hidden="true"], [inert]')) back.focus();
        setSnapshot(undefined);
        setQuery("");
        setConfirmation(undefined);
        setFailedAction(undefined);
        setConfirmClear(false);
      }
      readCurrent();
    };
    readCurrent();
    if (Platform.OS === "web") window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      if (Platform.OS === "web") window.removeEventListener("storage", onStorage);
    };
  }, [viewerId]));

  const entries = useMemo(() => {
    if (!history || blocksStatus !== "ready" || catalogError) return [];
    // A formerly visible photo can be covered or withdrawn after viewing.
    const viewed = new Set(history.ids);
    const visible = new Map(products.filter((product) => viewed.has(product.id) && relatedPhotoPreview(product))
      .map((product) => [product.id, product]));
    return history.ids.flatMap((id) => {
      const product = visible.get(id);
      return product ? [product] : [];
    });
  }, [blocksStatus, catalogError, history, products]);

  const rankHistory = useMemo(() => prepareProductSearchGroups(entries, {
    includeApprovedCaptions: PHOTO_POST_CAPTION_ENABLED,
  }), [entries]);
  const hasQuery = !!normalizeSearchQuery(query);
  const shown = useMemo(() => hasQuery ? rankHistory(query).ranked : entries,
    [entries, hasQuery, query, rankHistory]);
  const showSearch = entries.length > 0 && blocksStatus === "ready" && !productsLoading &&
    !catalogError && !catalogRetry.retrying;
  const showHistoryRefresh = (history?.ids.length ?? 0) > 0 && blocksStatus === "ready" &&
    !productsLoading && !catalogError && !catalogRetry.retrying;
  const showHistorySearch = showSearch || (hasQuery && !!history?.enabled && blocksStatus === "ready" &&
    (productsLoading || !!catalogError || catalogRetry.retrying));
  const clearSearch = () => {
    setQuery("");
    if (Platform.OS === "web") historySearch.current?.focus();
  };

  const historyUnavailable = Boolean(history?.enabled) && !productsLoading && !catalogError &&
    !catalogRetry.retrying && blocksStatus === "ready" && (history?.ids.length ?? 0) > entries.length;
  const allHistoryUnavailable = historyUnavailable && entries.length === 0;

  const leave = () => router.canGoBack() ? router.back() : router.replace("/profile");
  const changeHistory = async (action: HistoryAction) => {
    if (!viewerId || mutation.current) return;
    mutation.current = true;
    const version = ++readVersion.current;
    setBusy(true);
    setConfirmation(undefined);
    // A read retry does not resolve a previously failed cleanup.
    if (action !== "retry") setFailedAction(undefined);
    if (action === "clear" || action === "disable") setQuery("");
    try {
      const value = action === "retry" ? await recentlyViewed.read(viewerId)
        : action === "clear" ? await recentlyViewed.clear(viewerId)
        : await recentlyViewed.setEnabled(viewerId, action === "enable");
      if (readVersion.current !== version) return;
      setSnapshot({ viewerId, history: value });
      if (action === "clear") setConfirmation("History cleared on this device.");
      if (action === "disable") setConfirmation("History turned off and cleared on this device.");
    } catch {
      // A multi-step local change can fail after removing permission or
      // invalidating entries. Do not display the previous snapshot as truth.
      if (readVersion.current !== version) return;
      setSnapshot({ viewerId, error: true });
      if (action !== "retry") {
        setFailedAction(action);
        try {
          const actual = await recentlyViewed.read(viewerId);
          if (readVersion.current === version) setSnapshot({ viewerId, history: actual });
        } catch {
          // Keep the history hidden until the current device state is readable.
        }
      }
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable ref={backButton} accessibilityRole="button" accessibilityLabel="Back from Recently Viewed" onPress={leave} style={styles.button}>
          <Text style={styles.action}>Back</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Recently Viewed</Text>
        <Text style={styles.hint}>Optional browsing history for this account, stored only on this device.</Text>
        {confirmation && (
          <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>{confirmation}</Text>
        )}
        {failedAction && (
          <View>
            <Text accessibilityRole="alert" style={styles.error}>{actionErrors[failedAction]}</Text>
            {(failedAction === "clear" || failedAction === "disable") && (
              <Pressable accessibilityRole="button" disabled={busy}
                onPress={() => void changeHistory(failedAction)} style={styles.button}>
                <Text style={styles.action}>
                  {failedAction === "clear" ? "Retry clearing history" : "Retry turning off and clearing history"}
                </Text>
              </Pressable>
            )}
          </View>
        )}
        {authLoading || (viewerId && !current) ? <ActivityIndicator color="#111" />
          : !viewerId ? (
            <>
              <Text style={styles.hint}>Sign in to use Recently Viewed.</Text>
              <Pressable accessibilityRole="button" onPress={() => router.push(historySignInHref)} style={styles.button}>
                <Text style={styles.action}>Sign In</Text>
              </Pressable>
            </>
          )
          : current?.error ? (
            <>
              <Text accessibilityRole="alert" style={styles.error}>Couldn’t read history on this device.</Text>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changeHistory("retry")} style={styles.button}>
                <Text style={styles.action}>Retry history</Text>
              </Pressable>
            </>
          ) : !history?.enabled ? (
            <>
              <Text style={styles.hint}>History is off. Turn it on to keep the last 12 photos you open.</Text>
              <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changeHistory("enable")} style={styles.button}>
                <Text style={styles.action}>Turn on history</Text>
              </Pressable>
            </>
          ) : (
            <>
              {confirmClear ? (
                <View style={styles.confirmBox}>
                  <Text accessibilityRole="header" style={styles.confirmTitle}>Clear Recently Viewed?</Text>
                  <Text accessibilityLiveRegion="polite" style={styles.hint}>
                    This removes your viewed photos on this device. New views will still be recorded.
                  </Text>
                  <View style={styles.actions}>
                    <Pressable ref={keepButton} accessibilityRole="button" style={styles.button} onPress={() => {
                      nextConfirmationFocus.current = "clear";
                      setConfirmClear(false);
                    }}>
                      <Text style={styles.action}>Keep history</Text>
                    </Pressable>
                    <Pressable ref={confirmButton} accessibilityRole="button" disabled={busy} style={styles.button} onPress={() => {
                      nextConfirmationFocus.current = "back";
                      setConfirmClear(false);
                      void changeHistory("clear");
                    }}>
                      <Text style={styles.error}>Confirm clear history</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.actions}>
                  <Pressable ref={clearButton} accessibilityRole="button" disabled={busy || !history.ids.length} style={styles.button} onPress={() => {
                    nextConfirmationFocus.current = "keep";
                    setConfirmClear(true);
                  }}>
                    <Text style={styles.action}>Clear history</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={busy} onPress={() => void changeHistory("disable")} style={styles.button}>
                    <Text style={styles.action}>Turn off and clear</Text>
                  </Pressable>
                </View>
              )}
              <SellerListingStatus />
              {historyUnavailable && !allHistoryUnavailable && (
                <Text accessibilityLiveRegion="polite" style={styles.hint}>Some viewed photos aren’t available.</Text>
              )}
              {showHistoryRefresh && (
                <BrowsePhotoRefresh controlRef={historyRefresh} label="Check photo availability" onRefresh={catalogRetry.retry} />
              )}
              {showHistorySearch && (
                <CategorySearchBar inputRef={historySearch} placeholder="Search recently viewed photos"
                  value={query} onChangeText={(value) => setQuery(value.slice(0, 120))} />
              )}
              {productsLoading || catalogError || catalogRetry.retrying
                ? <BrowseCatalogStatus loading={productsLoading} retrying={catalogRetry.retrying}
                    retryRef={historyRetry} onRetry={catalogRetry.retry} />
                : blocksStatus !== "ready" ? null
                : <ProductGrid photoFirst products={showSearch ? shown : entries}
                      photoCaptionExcerpt={PHOTO_POST_CAPTION_ENABLED && showSearch && hasQuery
                        ? (item) => searchPhotoCaptionExcerpt(item, query) : undefined}
                      emptyTitle={allHistoryUnavailable ? "Your viewed photos aren’t available"
                        : showSearch && hasQuery ? "No matches in Recently Viewed" : "Nothing to show yet"}
                      emptyDescription={allHistoryUnavailable
                        ? "You can still clear your history on this device."
                        : showSearch && hasQuery ? "Try a different search."
                          : "Open a photo to see it here. Unavailable photos don’t appear."}
                      emptyActionLabel={showSearch && hasQuery ? "Clear history search" : "Browse Feed"}
                      onEmptyAction={showSearch && hasQuery ? clearSearch : () => router.navigate("/")}
                      onOpenFocus={rememberListingFocus}
                      onPressProduct={(product) => router.push(`/${encodeURIComponent(product.id)}`)} />}
            </>
          )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { paddingHorizontal: 16, paddingBottom: 32, gap: 12 },
  title: { fontSize: 28, fontWeight: "800", color: "#111" },
  hint: { color: "#555", lineHeight: 21 },
  error: { color: "#a62222" },
  confirmBox: { backgroundColor: "#f7f7f7", padding: 12, borderRadius: 8, gap: 6 },
  confirmTitle: { fontSize: 16, fontWeight: "700", color: "#111" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8, alignSelf: "flex-start" },
  action: { fontWeight: "700", color: "#07599b" },
});
