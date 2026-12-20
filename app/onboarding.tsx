// app/onboarding.tsx
//
// PENCHANT Taste Onboarding (PR #35) — the first-user experience that turns
// a brand-new authenticated user from cold start into an explicit taste seed.
//
//   Stage 0  "What are you into?"               curated category multi-select
//   Stage 1  "Pick what catches your eye."      real-product visual selection
//   Stage 2  "Your Penchant is taking shape."   summary + Enter PENCHANT
//
// Selections are LOCAL while the user experiments — no events fire per tap.
// In-progress selections persist to the user's state row (no taste events);
// the explicit taste events are committed atomically by the
// complete_taste_onboarding RPC on completion. Navigation after completion is
// owned by the centralized gate in app/_layout.tsx (status flips to
// "completed" and the gate routes into the app).
import { SafeAreaView } from "react-native-safe-area-context";
import { BrowsePhotoRefresh } from "../components/BrowseCatalogStatus";
import { useBrowseCatalogRetry } from "../hooks/use-browse-catalog-retry";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ModeratedProductImage } from "../components/ModeratedProductImage";
import { SellerListingStatus } from "../components/SellerListingStatus";
import { useAuth } from "../hooks/AuthContext";
import { useSignOutFeedback } from "../hooks/use-sign-out-feedback";
import { useProducts } from "../hooks/ProductsContext";
import { useSellerBlocks } from "../hooks/SellerBlocksContext";
import { useTasteOnboarding, type TasteOnboardingStateRow } from "../hooks/TasteOnboardingContext";
import { listingSignInReturnId } from "../lib/listingSignInReturn";
import { isStagingEnvironment } from "../lib/stagingEnvironment";
import {
  getOnboardingCategories,
  ONBOARDING_MIN_CATEGORY_SELECTIONS,
  ONBOARDING_MIN_PRODUCT_SELECTIONS,
  ONBOARDING_PRODUCT_CANDIDATE_COUNT,
  normalizeOnboardingCategoryIds,
  requiredProductMinimum,
  selectOnboardingCandidates,
} from "../lib/tasteOnboarding";

const MAX_SETUP_PHOTO_RETRIES = 2;
type SetupPhotoState = { attempt: number; phase?: "loaded" | "failed" };

const STAGE_HEADLINES = [
  "What are you into?",
  "Pick what catches your eye.",
  "Your Penchant is taking shape.",
] as const;

export default function OnboardingScreen() {
  const { user } = useAuth();
  const { status, state } = useTasteOnboarding();
  if (status !== "required" || !user) {
    // The centralized gate owns navigation while the account state is read.
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator color="#111" />
        </View>
      </SafeAreaView>
    );
  }

  // Mount the picker only after that viewer’s saved state has been read.
  // A fresh session must not inherit another viewer’s unsent picks.
  return <OnboardingFlow key={user.id} initialState={state?.user_id === user.id ? state : null} />;
}

function OnboardingFlow({ initialState }: { initialState: TasteOnboardingStateRow | null }) {
  const { requestSignOut, signingOut, signOutError } = useSignOutFeedback();
  const { products, loading: catalogLoading, error: catalogError, refresh } = useProducts();
  const { status: blocksStatus } = useSellerBlocks();
  const { saveProgress, completeOnboarding, skipOnboarding } = useTasteOnboarding();

  const [savedCategories] = useState(() => normalizeOnboardingCategoryIds(initialState?.selected_categories));
  const [stage, setStage] = useState(savedCategories.length >= ONBOARDING_MIN_CATEGORY_SELECTIONS ? 1 : 0);
  const stepHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const refreshPhotoPicks = useRef<React.ComponentRef<typeof Pressable>>(null);
  const retryPhotoPicks = useRef<React.ComponentRef<typeof Pressable>>(null);
  const previousStage = useRef(stage);
  useLayoutEffect(() => {
    if (previousStage.current === stage) return;
    previousStage.current = stage;
    if (Platform.OS !== "web") return;
    const heading: unknown = stepHeading.current;
    if (heading instanceof HTMLElement && heading.getClientRects().length &&
        !heading.closest('[aria-hidden="true"], [inert]')) heading.focus();
  }, [stage]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(savedCategories);
  const [savedProductIds] = useState<string[]>(() =>
    Array.isArray(initialState?.selected_product_ids)
      ? [...new Set(initialState.selected_product_ids.map(listingSignInReturnId).filter((id): id is string => !!id))]
      : []
  );
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(savedProductIds);
  const [submitting, setSubmitting] = useState(false);
  const [skipError, setSkipError] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [photoRecovery, setPhotoRecovery] = useState(false);
  const [serverNeedsFullProductMinimum, setServerNeedsFullProductMinimum] = useState(false);
  const finishLock = useRef(false);
  const advanceLock = useRef(false);
  const [advancing, setAdvancing] = useState(false);
  const [progressError, setProgressError] = useState<string | null>(null);

  const categories = useMemo(() => getOnboardingCategories(), []);
  const stagingSetup = isStagingEnvironment();
  const [photoPass, setPhotoPass] = useState(0);
  const mediaRetryButton = useRef<React.ComponentRef<typeof Pressable>>(null);
  const mediaTileRefs = useRef(new Map<string, React.ComponentRef<typeof Pressable>>());
  const mediaRetryFocus = useRef<{ button: HTMLElement; keys: string[] } | null>(null);
  const [photoPhases, setPhotoPhases] = useState<Record<string, SetupPhotoState>>({});
  const photoKey = (id: string, uri?: string | null) => JSON.stringify([photoPass, id, (uri ?? "").trim()]);
  const setPhotoPhase = (key: string, attempt: number, phase: "loaded" | "failed") => setPhotoPhases((current) =>
    (current[key]?.attempt ?? 0) !== attempt || current[key]?.phase
      ? current : { ...current, [key]: { attempt, phase } });
  const refreshPhotoCatalog = useCallback(async () => {
    if (stagingSetup) {
      mediaRetryFocus.current = null;
      setPhotoPass((pass) => pass + 1);
      setPhotoPhases({});
    }
    await refresh();
  }, [refresh, stagingSetup]);

  const candidates = useMemo(
    () =>
      selectOnboardingCandidates({
        products,
        selectedCategoryIds: selectedCategories,
        retainProductIds: selectedProductIds,
        requireApprovedPublicMedia: stagingSetup,
        count: ONBOARDING_PRODUCT_CANDIDATE_COUNT,
      }),
    [products, selectedProductIds, selectedCategories, stagingSetup]
  );

  // Staging needs five approved public photos; hold the initial or current
  // picks across refreshes only while their media is still eligible.
  const needsFullProductMinimum = stagingSetup || serverNeedsFullProductMinimum;
  const productMinimum = needsFullProductMinimum
    ? ONBOARDING_MIN_PRODUCT_SELECTIONS : requiredProductMinimum(candidates.length);
  const canContinueCategories =
    selectedCategories.length >= ONBOARDING_MIN_CATEGORY_SELECTIONS;
  const selectedProductList = useMemo(
    () => candidates.filter((p) => selectedProductIds.includes(p.id)),
    [candidates, selectedProductIds]
  );
  // On the photo-first Staging walkthrough, an approved row with a broken
  // image can’t fill a taste-selection slot. Load evidence belongs to the
  // exact current image URL and this deliberate image check.
  const eligibleIds = selectedProductList.filter((product) =>
    !stagingSetup || photoPhases[photoKey(product.id, product.image_url)]?.phase === "loaded").map((product) => product.id);
  const failedPhotos = stagingSetup ? candidates.filter((product) =>
    photoPhases[photoKey(product.id, product.image_url)]?.phase === "failed").length : 0;
  const stagedPhotoKeys = stagingSetup ? candidates.map((product) => photoKey(product.id, product.image_url)) : [];
  const retryablePhotos = stagedPhotoKeys.filter((key) =>
    photoPhases[key]?.phase === "failed" && photoPhases[key].attempt < MAX_SETUP_PHOTO_RETRIES);
  const retryingPhotos = stagedPhotoKeys.some((key) => (photoPhases[key]?.attempt ?? 0) > 0 && !photoPhases[key]?.phase);
  useLayoutEffect(() => {
    const restore = mediaRetryFocus.current;
    if (Platform.OS !== "web" || !restore || retryingPhotos || retryablePhotos.length > 0) return;
    mediaRetryFocus.current = null;
    if (stage !== 1 || (document.activeElement !== restore.button && document.activeElement !== document.body)) return;
    const recovered = restore.keys.filter((key) => photoPhases[key]?.phase === "loaded");
    const targets: unknown[] = [...recovered.map((key) => mediaTileRefs.current.get(key)), refreshPhotoPicks.current, stepHeading.current];
    for (const node of targets) {
      if (node instanceof HTMLElement && node.getClientRects().length &&
          !node.closest('[aria-hidden="true"], [inert]')) {
        node.focus({ preventScroll: true });
        return;
      }
    }
  }, [photoPhases, retryablePhotos.length, retryingPhotos, stage]);
  const retryUnavailablePhotos = () => {
    if (advanceLock.current || finishLock.current || !retryablePhotos.length) return;
    const button: unknown = mediaRetryButton.current;
    if (Platform.OS === "web" && button instanceof HTMLElement && document.activeElement === button) {
      mediaRetryFocus.current = { button, keys: retryablePhotos };
    } else {
      mediaRetryFocus.current = null;
    }
    setPhotoPhases((current) => {
      const next = { ...current };
      let changed = false;
      for (const key of retryablePhotos) {
        const item = current[key];
        if (item?.phase === "failed" && item.attempt < MAX_SETUP_PHOTO_RETRIES) {
          next[key] = { attempt: item.attempt + 1 };
          changed = true;
        }
      }
      return changed ? next : current;
    });
  };
  const imageShortage = failedPhotos > 0 && candidates.length - failedPhotos < productMinimum;
  const productStepReady = !catalogLoading && !catalogError && blocksStatus === "ready";
  const canContinueProducts = productStepReady && eligibleIds.length >= productMinimum && productMinimum > 0;
  const canFinish = canContinueCategories && canContinueProducts;
  const photoPickRetry = useBrowseCatalogRetry({
    loading: catalogLoading, failed: Boolean(catalogError), refresh: refreshPhotoCatalog,
    scope: String(stage), primary: stepHeading, successAction: refreshPhotoPicks,
    failureFallback: retryPhotoPicks,
  });


  const summaryBrands = useMemo(() => {
    const seen = new Set<string>();
    for (const product of selectedProductList) {
      const brand = (product.brand ?? "").trim();
      if (brand) seen.add(brand);
      if (seen.size >= 4) break;
    }
    return [...seen];
  }, [selectedProductList]);

  const toggleCategory = (id: string) => {
    if (advanceLock.current || finishLock.current) return;
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const toggleProduct = (id: string) => {
    if (advanceLock.current || finishLock.current) return;
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const advance = async (next: 1 | 2) => {
    if (advanceLock.current || finishLock.current ||
        !canContinueCategories || (next === 2 && !canContinueProducts)) return;
    advanceLock.current = true;
    setAdvancing(true);
    setProgressError(null);
    try {
      const result = await saveProgress(selectedCategories, next === 1 ? selectedProductIds : eligibleIds);
      if (result === "cancelled") return;
      if (result === "unavailable") {
        setProgressError("Your picks are still here, but this step couldn’t be saved. Leaving before setup is finished may lose these changes.");
      }
      setFinishError(null);
      if (next === 2) setPhotoRecovery(false);
      setStage(next);
    } catch {
      setProgressError("Couldn’t save your picks. They’re still here. Try again.");
    } finally {
      advanceLock.current = false;
      setAdvancing(false);
    }
  };

  const onEnter = async () => {
    if (finishLock.current || advanceLock.current || !canFinish) return;
    finishLock.current = true;
    setFinishError(null);
    setSubmitting(true);
    try {
      const result = await completeOnboarding({
        categories: selectedCategories,
        productIds: eligibleIds,
        availableProductCount: candidates.length,
      });
      if (!result.ok) {
        // Honor the service minimum if it rejects the sparse selection.
        // Keep the buyer's picks and offer a catalog refresh before a retry.
        const minimumError = "complete_taste_onboarding: at least " +
          ONBOARDING_MIN_PRODUCT_SELECTIONS + " products are required";
        if (result.error?.trim() === minimumError) {
          setServerNeedsFullProductMinimum(true);
          setPhotoRecovery(true);
          setStage(1);
          // Check current availability without replaying completion.
          await refresh();
          return;
        }
        throw new Error("Onboarding not confirmed");
      }
      // Status is now "completed": the centralized gate routes into the app.
    } catch {
      setFinishError("Couldn’t finish setup. Your picks are still here. Try again.");
    } finally {
      finishLock.current = false;
      setSubmitting(false);
    }
  };

  const onSkip = async () => {
    if (finishLock.current || advanceLock.current || signingOut) return;
    finishLock.current = true;
    setSkipError(false);
    setSkipping(true);
    try {
      const result = await skipOnboarding();
      if (!result.ok) setSkipError(true);
    } catch {
      setSkipError(true);
    } finally {
      setSkipping(false);
      finishLock.current = false;
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.frame}>
        {/* Header: wordmark + progress + sign out */}
        <View style={styles.header}>
          <Text style={styles.wordmark}>PENCHANT</Text>
          <View
            style={styles.progressDots}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            {STAGE_HEADLINES.map((_, i) => (
              <View
                key={i}
                style={[styles.dot, i <= stage ? styles.dotActive : undefined]}
              />
            ))}
          </View>
          <Pressable
            onPress={() => void requestSignOut()}
            disabled={signingOut}
            accessibilityRole="button"
            accessibilityState={{ busy: signingOut, disabled: signingOut }}
            accessibilityLabel="Sign out"
            hitSlop={8}
          >
            <Text style={styles.signOut}>{signingOut ? "Signing out…" : "Sign out"}</Text>
          </Pressable>
        </View>

        {signOutError && <Text accessibilityRole="alert" style={styles.recoveryError}>Couldn’t sign out. You’re still signed in. Try again.</Text>}
        <Text style={styles.stepLabel}>{`Step ${stage + 1} of ${STAGE_HEADLINES.length}`}</Text>
        <Text ref={stepHeading} accessibilityRole="header"
          {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
          accessibilityLiveRegion={Platform.OS === "android" ? "polite" : undefined}
          style={styles.headline}>{STAGE_HEADLINES[stage]}</Text>
        {progressError && <Text accessibilityRole="alert" style={styles.recoveryError}>{progressError}</Text>}

        {stage === 0 && (
          <>
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.subcopy}>
              {canContinueCategories
                ? `${selectedCategories.length} selected`
                : `Choose at least ${ONBOARDING_MIN_CATEGORY_SELECTIONS} — ${
                    ONBOARDING_MIN_CATEGORY_SELECTIONS - selectedCategories.length
                  } to go`}
            </Text>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.categoryGrid}
            >
              {categories.map((category) => {
                const selected = selectedCategories.includes(category.id);
                return (
                  <Pressable
                    key={category.id}
                    style={[styles.categoryTile, selected && styles.tileSelected]}
                    onPress={() => toggleCategory(category.id)}
                    accessibilityRole="button"
                    disabled={advancing}
                    accessibilityState={{ selected, disabled: advancing }}
                    aria-pressed={selected}
                    accessibilityLabel={`${selected ? "Deselect" : "Select"} ${category.name}`}
                  >
                    <Image
                      source={{ uri: category.imageUrl }}
                      style={styles.tileImage}
                      resizeMode="cover"
                    />
                    <View
                      style={[styles.tileOverlay, selected && styles.tileOverlaySelected]}
                    />
                    <View style={styles.tileLabelWrap}>
                      <Text style={styles.tileLabel}>{category.name}</Text>
                    </View>
                    {selected && (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={14} color="#fff" />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              style={[styles.cta, (!canContinueCategories || advancing) && styles.ctaDisabled]}
              disabled={!canContinueCategories || advancing}
              onPress={() => void advance(1)}
              accessibilityRole="button"
              accessibilityLabel="Continue to product picks"
              accessibilityState={{ busy: advancing, disabled: !canContinueCategories || advancing }}
            >
              <Text style={styles.ctaText}>{advancing ? "Saving picks…" : "Continue"}</Text>
            </Pressable>
          </>
        )}

        {stage === 1 && (
          <>
            <SellerListingStatus />
            {photoRecovery && (
              <Text accessibilityLiveRegion="polite" style={styles.subcopy}>
                {submitting ? "Checking your photo choices again…" : "Review your photo choices before finishing setup."}
              </Text>
            )}
            {catalogLoading ? (
              <Text accessibilityLiveRegion="polite" style={styles.subcopy}>Loading product picks…</Text>
            ) : catalogError ? (
              <View style={styles.recovery}>
                <Text accessibilityRole="alert" style={styles.recoveryError}>Couldn’t load product picks.</Text>
                <Pressable ref={retryPhotoPicks} accessibilityRole="button" onPress={photoPickRetry.retry}>
                  <Text style={styles.backText}>Retry product picks</Text>
                </Pressable>
              </View>
            ) : productStepReady && needsFullProductMinimum && candidates.length < productMinimum ? (
              <View style={styles.recovery}>
                <Text accessibilityRole="alert" style={styles.recoveryError}>
                  {stagingSetup ? `Setup needs ${productMinimum} eligible photos. Your picks are still here.`
                    : `Setup needs ${productMinimum} available products. Your picks are still here.`}
                </Text>
                <BrowsePhotoRefresh controlRef={refreshPhotoPicks} onRefresh={photoPickRetry.retry}
                  label={stagingSetup ? "Check for photos" : "Check for products"} />
              </View>
            ) : productStepReady && imageShortage ? (
              <View style={styles.recovery}>
                <Text accessibilityRole="alert" style={styles.recoveryError}>
                  Some setup photos couldn’t load. Your choices are still here.
                </Text>
                <BrowsePhotoRefresh controlRef={refreshPhotoPicks} onRefresh={photoPickRetry.retry} label="Check for photos" />
              </View>
            ) : productStepReady && candidates.length === 0 ? (
              <View style={styles.recovery}>
                <Text style={styles.subcopy}>No products are available to pick yet.</Text>
                <Pressable accessibilityRole="button" onPress={() => void refresh()}>
                  <Text style={styles.backText}>Check for products</Text>
                </Pressable>
              </View>
            ) : productStepReady ? (
              <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.subcopy}>
                {canContinueProducts ? `${eligibleIds.length} picked`
                  : `Pick at least ${productMinimum} — ${productMinimum - eligibleIds.length} to go`}
              </Text>
            ) : null}
            {stagingSetup && productStepReady && candidates.length >= productMinimum && !imageShortage && (
              <BrowsePhotoRefresh controlRef={refreshPhotoPicks} onRefresh={photoPickRetry.retry} label="Refresh photo picks" />
            )}
            {productStepReady && (retryablePhotos.length > 0 || retryingPhotos) && (
              <Pressable ref={mediaRetryButton} accessibilityRole="button" style={styles.recoveryPhotoButton}
                onPress={retryUnavailablePhotos} aria-busy={retryingPhotos}
                disabled={advancing || submitting} accessibilityState={{ disabled: advancing || submitting, busy: retryingPhotos }}>
                <Text style={styles.backText}>Retry unavailable photos</Text>
              </Pressable>
            )}
            {productStepReady && retryingPhotos && (
              <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.subcopy}>Retrying unavailable photos…</Text>
            )}
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.productGrid}
            >
              {productStepReady && candidates.map((product) => {
                const selected = selectedProductIds.includes(product.id);
                const uri = (product.image_url ?? "").trim();
                const brand = product.brand?.trim();
                const imageKey = photoKey(product.id, uri);
                const attempt = photoPhases[imageKey]?.attempt ?? 0;
                const phase = stagingSetup ? photoPhases[imageKey]?.phase : "loaded";
                const disabled = phase !== "loaded" || advancing || submitting;
                const action = phase === "failed" ? "Photo unavailable:" : phase !== "loaded" ? "Loading photo:"
                  : selected ? "Deselect" : "Select";
                return (
                  <Pressable
                    key={product.id}
                    ref={(element) => {
                      if (element) mediaTileRefs.current.set(imageKey, element);
                      else mediaTileRefs.current.delete(imageKey);
                    }}
                    style={[styles.productTile, selected && styles.tileSelected]}
                    onPress={() => { if (!disabled) toggleProduct(product.id); }}
                    accessibilityRole="button"
                    disabled={disabled}
                    accessibilityState={{ selected, disabled }}
                    aria-pressed={selected}
                    accessibilityLabel={`${action} ${product.title ?? "product"}`}
                  >
                    <ModeratedProductImage
                      key={`${imageKey}:${attempt}`}
                      uri={uri}
                      style={styles.productImage}
                      moderation={product.moderation}
                      productId={product.id}
                      sellerId={product.user_id}
                      allowReveal={false}
                      publicCachePolicy={stagingSetup && (photoPass > 0 || attempt > 0) ? "reload" : undefined}
                      onLoad={stagingSetup ? () => setPhotoPhase(imageKey, attempt, "loaded") : undefined}
                      onError={stagingSetup ? () => setPhotoPhase(imageKey, attempt, "failed") : undefined}
                    />
                    <View style={styles.productMeta}>
                      {phase === "failed" && <Text style={styles.productBrand}>Photo unavailable</Text>}
                      {brand && (
                        <Text style={styles.productBrand} numberOfLines={1}>{brand}</Text>
                      )}
                      <Text style={styles.productTitle} numberOfLines={2}>
                        {product.title}
                      </Text>
                    </View>
                    {selected && (
                      <View style={styles.checkBadge}>
                        <Ionicons name="checkmark" size={14} color="#fff" />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.footerRow}>
              <Pressable
                onPress={() => {
                  if (advanceLock.current || finishLock.current) return;
                  setPhotoRecovery(false);
                  setStage(0);
                }}
                disabled={advancing || submitting}
                accessibilityRole="button"
                accessibilityLabel="Back to categories"
                hitSlop={8}
              >
                <Text style={styles.backText}>Back</Text>
              </Pressable>
              <Pressable
                style={[styles.cta, styles.ctaFlex, (!canContinueProducts || advancing || submitting) && styles.ctaDisabled]}
                disabled={!canContinueProducts || advancing || submitting}
                onPress={() => void advance(2)}
                accessibilityRole="button"
                accessibilityLabel="Continue to summary"
                accessibilityState={{ busy: advancing || submitting, disabled: !canContinueProducts || advancing || submitting }}
              >
                <Text style={styles.ctaText}>{advancing ? "Saving picks…" : "Continue"}</Text>
              </Pressable>
            </View>
          </>
        )}

        {stage === 2 && (
          <>
            <Text style={styles.subcopy}>
              Your picks are already shaping what PENCHANT shows you.
            </Text>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.summaryBody}>
              <Text style={styles.summaryLabel}>INTO</Text>
              <View style={styles.summaryChips}>
                {selectedCategories.map((id) => {
                  const category = categories.find((c) => c.id === id);
                  return (
                    <View key={id} style={styles.chip}>
                      <Text style={styles.chipText}>{category?.name ?? id}</Text>
                    </View>
                  );
                })}
              </View>
              {summaryBrands.length > 0 && (
                <>
                  <Text style={styles.summaryLabel}>BRANDS THAT CAUGHT YOUR EYE</Text>
                  <Text style={styles.summaryBrands}>{summaryBrands.join("  ·  ")}</Text>
                </>
              )}
              <Text style={styles.summaryLabel}>PICKED</Text>
              <Text style={styles.summaryCount}>
                {eligibleIds.length}{" "}
                {eligibleIds.length === 1 ? "photo" : "photos"}
              </Text>
            </ScrollView>
            {finishError && <Text accessibilityRole="alert" style={styles.recoveryError}>{finishError}</Text>}
            {!canFinish && !submitting && (
              <Text accessibilityLiveRegion="polite" style={styles.subcopy}>Go back to review your product picks.</Text>
            )}
            <View style={styles.footerRow}>
              <Pressable
                onPress={() => {
                  if (finishLock.current) return;
                  setFinishError(null);
                  setStage(1);
                }}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel="Back to product picks"
                hitSlop={8}
              >
                <Text style={styles.backText}>Back</Text>
              </Pressable>
              <Pressable
                style={[styles.cta, styles.ctaFlex, (!canFinish || submitting) && styles.ctaDisabled]}
                disabled={!canFinish || submitting}
                onPress={onEnter}
                accessibilityRole="button"
                accessibilityLabel="Enter PENCHANT"
              >
                {submitting ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.ctaText}>Enter PENCHANT</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
        {process.env.EXPO_PUBLIC_OPTIONAL_TASTE_SETUP === "1" && (
          <View style={styles.skipArea}>
            {skipError && <Text accessibilityRole="alert" style={styles.recoveryError}>Couldn’t skip setup. Your picks are still here. Try again.</Text>}
            <Pressable accessibilityRole="button" accessibilityHint="Use default discovery without submitting your current picks"
              accessibilityState={{ busy: skipping, disabled: skipping || submitting || advancing || signingOut }}
              disabled={skipping || submitting || advancing || signingOut} style={styles.skipAction} onPress={() => void onSkip()}>
              <Text style={styles.backText}>{skipping ? "Skipping setup…" : "Skip taste setup"}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  skipArea: { alignItems: "center", paddingTop: 4 },
  skipAction: { minHeight: 44, minWidth: 44, paddingHorizontal: 10, justifyContent: "center" },
  safe: { flex: 1, backgroundColor: "#fff" },
  frame: {
    flex: 1,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  recoveryPhotoButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  recovery: { paddingVertical: 12, gap: 8, alignItems: "flex-start" },
  recoveryError: { color: "#a32323", lineHeight: 20 },
  loadingWrap: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
  },
  wordmark: { fontSize: 13, fontWeight: "900", letterSpacing: 3, color: "#111" },
  progressDots: { flexDirection: "row", gap: 6 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#ddd",
  },
  dotActive: { backgroundColor: "#111" },
  signOut: { fontSize: 12, fontWeight: "600", color: "#888" },
  stepLabel: { fontSize: 14, fontWeight: "600", color: "#555", marginTop: 6 },
  headline: {
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
    color: "#111",
    marginTop: 8,
  },
  subcopy: { fontSize: 14, color: "#777", marginTop: 6, marginBottom: 14 },
  scroll: { flex: 1 },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingBottom: 20,
  },
  categoryTile: {
    width: "47%",
    flexGrow: 1,
    height: 150,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#1a1a1a",
    borderWidth: 2,
    borderColor: "transparent",
  },
  tileSelected: { borderColor: "#111" },
  tileImage: { ...StyleSheet.absoluteFill, width: "100%", height: "100%" },
  tileOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.38)",
  },
  tileOverlaySelected: { backgroundColor: "rgba(0,0,0,0.18)" },
  tileLabelWrap: { flex: 1, justifyContent: "flex-end", padding: 12 },
  tileLabel: { color: "#fff", fontSize: 16, fontWeight: "800", letterSpacing: 0.2 },
  checkBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#111",
    borderWidth: 1,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  productGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingBottom: 20,
  },
  productTile: {
    width: "47%",
    flexGrow: 1,
    maxWidth: "50%",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 2,
    borderColor: "#eee",
  },
  productImage: { width: "100%", aspectRatio: 1, backgroundColor: "#f3f3f3" },
  productMeta: { padding: 10 },
  productBrand: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: "#999",
  },
  productTitle: { fontSize: 13, fontWeight: "600", color: "#111", marginTop: 2 },
  cta: {
    backgroundColor: "#111",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 6,
  },
  ctaFlex: { flex: 1, marginTop: 0 },
  ctaDisabled: { opacity: 0.25 },
  ctaText: { color: "#fff", fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
  footerRow: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 6 },
  backText: { fontSize: 14, fontWeight: "700", color: "#777" },
  summaryBody: { paddingBottom: 20 },
  summaryLabel: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2,
    color: "#999",
    marginTop: 22,
    marginBottom: 10,
  },
  summaryChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#111",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  chipText: { fontSize: 13, fontWeight: "700", color: "#111" },
  summaryBrands: { fontSize: 16, fontWeight: "700", color: "#111" },
  summaryCount: { fontSize: 24, fontWeight: "800", color: "#111" },
});
