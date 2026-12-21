import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, Text, TextInput, View, type GestureResponderEvent } from "react-native";
import { useAuth } from "../hooks/AuthContext";
import { useLedgerEntry } from "../hooks/LedgerEntryContext";
import { BARCODE_SIZE_GUIDANCE, photoSuggestionAnnouncement } from "../lib/photoSuggestionAnnouncement";
import { reviewStarterCatalogRows } from "../lib/starterCatalogReview";
import { readPickedPhotoBarcode, supportsPickedPhotoBarcode, type PickedBarcodePhoto } from "../lib/pickedPhotoBarcode";
import { combineUploadBrands, combineUploadProducts, findIndexedPhotoProduct, findUploadBrands, findUploadProducts, starterCatalogPickFromCaption, type PhotoCatalogPick, type UploadBrand, type UploadCatalogOptions, type UploadProduct } from "../lib/uploadCatalog";

type Result<T> = { scope: object; rows: readonly T[]; state: "ready" | "partial" | "error" | "loading" };
const noResults: readonly never[] = [];

function useOptions<T>(
  key: string, fetchRows: (signal: AbortSignal, onAvailable: (rows: readonly T[]) => void) => Promise<UploadCatalogOptions<T>>,
) {
  const [attempt, setAttempt] = useState(0);
  // Each visit to a query gets a separate identity. A → B → A must not
  // flash a completed lookup from the first A while the new read is pending.
  const scope = useMemo(() => ({ key, attempt, fetchRows }), [attempt, fetchRows, key]);
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    let active = true;
    let verifiedRows: readonly T[] = noResults;
    const finishIncomplete = () => setResult({
      scope, state: verifiedRows.length ? "partial" : "error", rows: verifiedRows,
    });
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const debounce = setTimeout(() => {
      deadline = setTimeout(() => {
        if (active) finishIncomplete();
        active = false;
        controller.abort();
      }, 5_000);
      void fetchRows(controller.signal, (rows) => {
        if (!active) return;
        verifiedRows = rows;
        setResult({ scope, state: "loading", rows });
      }).then(({ rows, complete }) => {
        if (active) setResult({ scope, state: complete ? "ready" : rows.length ? "partial" : "error", rows });
      }).catch(() => {
        if (active) finishIncomplete();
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

type InputKey = Parameters<NonNullable<React.ComponentProps<typeof TextInput>["onKeyPress"]>>[0];

function useSuggestionKeys<T>(scope: string, rows: readonly T[], keyFor: (row: T) => string, select: (row: T) => void) {
  const [cursor, setCursor] = useState<{ scope: string; key: string }>();
  const [closedScope, setClosedScope] = useState<string>();
  // Later catalog indexes can rebuild or reorder the list. Keep the
  // highlighted identity, never the row that lands in its old position.
  const active = cursor?.scope === scope && closedScope !== scope
    ? rows.findIndex((row) => keyFor(row) === cursor.key) : -1;
  const reset = () => { setCursor(undefined); setClosedScope(undefined); };
  const onKeyPress = (event: InputKey) => {
    if (Platform.OS !== "web" || !rows.length ||
        ("isComposing" in event.nativeEvent && event.nativeEvent.isComposing === true)) return;
    const key = event.nativeEvent.key;
    if (key === "Escape") {
      event.preventDefault();
      setCursor(undefined);
      setClosedScope(scope);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const index = active < 0 ? key === "ArrowDown" ? 0 : rows.length - 1
        : (active + (key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      setClosedScope(undefined);
      setCursor({ scope, key: keyFor(rows[index]) });
    } else if (key === "Enter" && active >= 0) {
      event.preventDefault();
      select(rows[active]);
      reset();
    }
  };
  return { active, closed: closedScope === scope, reset, onKeyPress };
}

function ownsWebFocus(event: GestureResponderEvent) {
  if (Platform.OS !== "web") return false;
  const target = event.target;
  return target instanceof HTMLElement && target.closest('[role="button"]') === document.activeElement;
}

type Props = {
  brand: string;
  selectedBrand: UploadBrand | null;
  selectedProduct: UploadProduct | null;
  disabled: boolean;
  barcodePhoto?: PickedBarcodePhoto | null;
  captionForTag?: string;
  offerStarterCatalogReview?: boolean;
  onBrandText: (text: string) => void;
  onBrand: (item: UploadBrand) => void;
  onProduct: (item: UploadProduct | null, photoDerived?: boolean, previousStarter?: UploadProduct) => void;
  onMatchedCatalogPick: (brand: UploadBrand, product: UploadProduct) => void;
};

export function TaggedUploadFields({
  brand, selectedBrand, selectedProduct, disabled, barcodePhoto, captionForTag, offerStarterCatalogReview, onBrandText, onBrand, onProduct, onMatchedCatalogPick,
}: Props) {
  const { user } = useAuth();
  const ledger = useLedgerEntry();
  const brandFeedback = useRef<React.ComponentRef<typeof Pressable>>(null);
  const barcodeFeedback = useRef<React.ComponentRef<typeof Pressable>>(null);
  const productFeedback = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const [manualProductSearch, setManualProductSearch] = useState("");
  const barcodeScope = useMemo(() => ({ barcodePhoto, brand, selectedBrand, selectedProduct, disabled, focused }),
    [barcodePhoto, brand, selectedBrand, selectedProduct, disabled, focused]);
  const [barcodeState, setBarcodeState] = useState<{ scope: typeof barcodeScope } & (
    { outcome: "pending" | "unreadable" | "ambiguous" | "too-large" } | { outcome: "decoded"; code: string } |
    { outcome: "index-read" } | { outcome: "index-result"; result: PhotoCatalogPick }
  )>();
  const currentBarcode = barcodeState?.scope === barcodeScope ? barcodeState : undefined;
  const indexedPhotoPick = currentBarcode?.outcome === "index-result" ? currentBarcode.result : null;
  const barcodePending = currentBarcode?.outcome === "pending" || currentBarcode?.outcome === "index-read";
  const barcodeDecoded = currentBarcode?.outcome === "decoded";
  const productSearch = currentBarcode?.outcome === "decoded" ? currentBarcode.code : manualProductSearch;
  const activeBarcode = useRef<AbortController | null>(null);
  const cancelBarcode = useCallback(() => {
    activeBarcode.current?.abort();
    activeBarcode.current = null;
    setBarcodeState(undefined);
  }, []);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const state = AppState.addEventListener("change", (value) => {
      // A barcode scan is optional. Backgrounding never completes or
      // restarts it, and a prior manually typed/confirmed value stays put.
      if (value !== "active" && activeBarcode.current) cancelBarcode();
    });
    return () => state.remove();
  }, [cancelBarcode]);
  useLayoutEffect(() => () => {
    activeBarcode.current?.abort();
    activeBarcode.current = null;
  }, [barcodeScope]);
  const productInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const changeProduct = useRef<React.ComponentRef<typeof Pressable>>(null);
  const focusAfterChoice = useRef<"product-input" | "change-product" | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !focused || disabled) return;
    const target = focusAfterChoice.current === "product-input" && selectedBrand && !selectedProduct
      ? productInput.current : focusAfterChoice.current === "change-product" && selectedProduct
        ? changeProduct.current : null;
    if (target instanceof HTMLElement && target.getClientRects().length &&
        !target.closest('[aria-hidden="true"], [inert]')) {
      focusAfterChoice.current = null;
      target.focus();
    }
  }, [disabled, focused, selectedBrand, selectedProduct]);
  const brandTerm = brand.trim();
  const starterCaptionPick = useMemo(() => !brandTerm && !selectedBrand && !selectedProduct && captionForTag
    ? starterCatalogPickFromCaption(captionForTag) : null, [brandTerm, captionForTag, selectedBrand, selectedProduct]);
  const searchBrands = useCallback((signal: AbortSignal, onAvailable: (rows: readonly UploadBrand[]) => void) =>
    findUploadBrands(brandTerm, signal, onAvailable), [brandTerm]);
  const brandRead = useOptions(focused && !disabled && !selectedBrand && brandTerm.length >= 2 ? brandTerm : "", searchBrands);
  const brandChoices = useMemo(() => !selectedBrand && brandTerm ? combineUploadBrands(brandTerm, brandRead.rows) : [],
    [brandRead.rows, brandTerm, selectedBrand]);
  const searchProducts = useCallback((signal: AbortSignal, onAvailable: (rows: readonly UploadProduct[]) => void) =>
    selectedBrand ? findUploadProducts(selectedBrand, productSearch, signal, barcodeDecoded, onAvailable)
      : Promise.resolve({ rows: [], complete: true }),
    [barcodeDecoded, productSearch, selectedBrand]);
  const productRead = useOptions(focused && !disabled && selectedBrand && !selectedProduct
    ? JSON.stringify([selectedBrand.id, selectedBrand.slug, productSearch, barcodeDecoded]) : "", searchProducts);
  const productChoices = useMemo(() => selectedBrand && productRead.state !== "idle"
    ? barcodeDecoded ? productRead.rows : combineUploadProducts(selectedBrand, productSearch, productRead.rows)
    : [], [barcodeDecoded, productRead.rows, productRead.state, productSearch, selectedBrand]);
  const starterScope = useMemo(() => ({ disabled, focused, selectedBrand, selectedProduct, viewerId: user?.id }),
    [disabled, focused, selectedBrand, selectedProduct, user?.id]);
  const [requestedStarterScope, setRequestedStarterScope] = useState<object>();
  const starterCheckControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const starterFeedbackControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const canCheckStarter = !!(offerStarterCatalogReview && user && focused && !disabled &&
    selectedBrand && selectedProduct && !selectedProduct.id);
  const starterCheckActive = canCheckStarter && requestedStarterScope === starterScope;
  const checkStarter = useCallback((signal: AbortSignal) => selectedBrand && selectedProduct
    ? findUploadProducts(selectedBrand, selectedProduct.name, signal, false, undefined, { requireUncapped: true })
    : Promise.resolve({ rows: [], complete: false }), [selectedBrand, selectedProduct]);
  const starterRead = useOptions(starterCheckActive && selectedBrand && selectedProduct
    ? JSON.stringify([selectedBrand.slug, selectedProduct.key, user?.id]) : "", checkStarter);
  const starterReview = useMemo(() => selectedProduct && starterRead.state === "ready"
    ? reviewStarterCatalogRows(selectedProduct, starterRead.rows, true) : null,
  [selectedProduct, starterRead.rows, starterRead.state]);
  const checkingStarter = starterCheckActive && starterRead.state === "loading";
  const starterCheckNeedsRetry = starterCheckActive && (starterRead.state === "error" || starterRead.state === "partial");
  const starterControlLabel = checkingStarter ? "Checking the catalog…"
    : starterCheckNeedsRetry ? "Couldn’t check all matches. Retry catalog check."
    : starterCheckActive ? "Check for an exact catalog match again" : "Check for an exact catalog match";

  // React Native's live-region prop does not announce these iOS status
  // changes. Say only the current, finished result; never the extracted
  // barcode, caption, or photo path, and never move VoiceOver focus.
  const lastAnnouncement = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const catalog = indexedPhotoPick?.state ?? (barcodeDecoded
      ? productRead.state === "error" ? "unavailable"
        : productRead.state === "partial" ? "partial"
          : productRead.state === "ready" ? productChoices.length ? "match" : "missing" : undefined
      : undefined);
    const message = photoSuggestionAnnouncement({
      phase: currentBarcode?.outcome, catalog, current: focused && !disabled,
      foreground: AppState.currentState === "active",
    });
    if (message && message !== lastAnnouncement.current) {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: false });
    }
    lastAnnouncement.current = message;
  }, [barcodeDecoded, currentBarcode?.outcome, disabled, focused, indexedPhotoPick?.state, productChoices.length, productRead.state]);

  const chooseBrand = (item: UploadBrand, moveFocus: boolean) => {
    if (disabled) return;
    cancelBarcode();
    if (moveFocus) focusAfterChoice.current = "product-input";
    setManualProductSearch("");
    onBrand(item);
  };
  const chooseProduct = (item: UploadProduct, moveFocus: boolean) => {
    if (disabled) return;
    cancelBarcode();
    if (moveFocus) focusAfterChoice.current = "change-product";
    onProduct(item, barcodeDecoded);
  };
  const brandKeys = useSuggestionKeys(brandTerm, !selectedBrand && !disabled ? brandChoices : [],
    (entry) => JSON.stringify([entry.slug, entry.id]), (entry) => chooseBrand(entry, true));
  const productKeys = useSuggestionKeys(JSON.stringify([selectedBrand?.id, selectedBrand?.slug, productSearch, barcodeDecoded]),
    !selectedProduct && !disabled ? productChoices : [], (entry) => entry.key, (entry) => chooseProduct(entry, true));
  const lookForBarcode = async () => {
    if (activeBarcode.current || !barcodePhoto || (!selectedBrand && brandTerm) || selectedProduct || disabled || !focused) return;
    if (Platform.OS === "ios" && AppState.currentState && AppState.currentState !== "active") return;
    const attempt = new AbortController();
    activeBarcode.current = attempt;
    setBarcodeState({ scope: barcodeScope, outcome: "pending" });
    const result = await readPickedPhotoBarcode(barcodePhoto, attempt);
    if (activeBarcode.current !== attempt) return;
    if (result && typeof result === "object" && !selectedBrand) {
      setBarcodeState({ scope: barcodeScope, outcome: "index-read" });
      const pick = await findIndexedPhotoProduct(result.code, attempt.signal).catch(() => ({ state: "unavailable" } as const));
      if (activeBarcode.current !== attempt) return;
      activeBarcode.current = null;
      setBarcodeState({ scope: barcodeScope, outcome: "index-result", result: pick });
      return;
    }
    activeBarcode.current = null;
    if (result && typeof result === "object") {
      productKeys.reset();
      setBarcodeState({ scope: barcodeScope, outcome: "decoded", code: result.code });
    } else {
      setBarcodeState({ scope: barcodeScope, outcome: result ?? "unreadable" });
    }
  };

  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.heading}>Product details</Text>
      <Text style={styles.hint}>Optional. Skip these if you don’t know the brand or product.</Text>
      <Text style={styles.label}>Brand</Text>
      <TextInput accessibilityLabel="Brand" value={brand} editable={!disabled} maxLength={80} autoCorrect={false}
        placeholder="Start typing a brand" placeholderTextColor="#666" style={styles.input}
        onKeyPress={brandKeys.onKeyPress}
        onChangeText={(value) => {
          cancelBarcode();
          brandKeys.reset();
          productKeys.reset();
          focusAfterChoice.current = null;
          setManualProductSearch("");
          onBrandText(value);
        }} />
      {!disabled && starterCaptionPick && (
        <>
          <Pressable accessibilityRole="button"
            accessibilityLabel={`Use caption suggestion: ${starterCaptionPick.brand.name}, ${starterCaptionPick.product.name}`}
            style={styles.option} onPress={(event) => {
              if (disabled) return;
              cancelBarcode();
              brandKeys.reset();
              productKeys.reset();
              setManualProductSearch("");
              if (ownsWebFocus(event)) focusAfterChoice.current = "change-product";
              onMatchedCatalogPick(starterCaptionPick.brand, starterCaptionPick.product);
            }}>
            <Text style={styles.optionText}>From your caption: {starterCaptionPick.brand.name} · {starterCaptionPick.product.name}</Text>
          </Pressable>
          <Text style={styles.hint}>Uses your text, not the photo. Adds a category, not a catalog link.</Text>
        </>
      )}
      {!selectedBrand && !brandTerm && supportsPickedPhotoBarcode(barcodePhoto) && (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel="Look up a product by barcode"
            accessibilityState={{ busy: barcodePending, disabled: disabled || barcodePending }}
            disabled={disabled || barcodePending} onPress={() => void lookForBarcode()} style={styles.option}>
            <Text style={styles.optionText}>{currentBarcode?.outcome === "index-read" ? "Checking the product catalog…"
              : barcodePending ? "Checking barcode…" : "Look up a product by barcode"}</Text>
          </Pressable>
          <Text style={styles.hint}>Reads a visible barcode on your device, not the brand logo. This check doesn’t upload the photo.</Text>
          {currentBarcode?.outcome === "too-large" &&
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>{BARCODE_SIZE_GUIDANCE}</Text>}
          {currentBarcode?.outcome === "unreadable" &&
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
              No readable product barcode found. You can enter the brand yourself or skip product details.
            </Text>}
          {currentBarcode?.outcome === "unreadable" && user && ledger && !disabled && (
            <Pressable ref={barcodeFeedback} accessibilityRole="button" style={styles.option}
              accessibilityHint="Opens a blank private feedback form. Your photo and caption are not included."
              onPress={() => ledger.open(barcodeFeedback.current)}>
              <Text style={styles.optionText}>Report a barcode problem privately</Text>
            </Pressable>
          )}
          {currentBarcode?.outcome === "ambiguous" &&
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
              More than one product barcode was found. Try a photo with one barcode or enter the brand yourself.
            </Text>}
          {indexedPhotoPick && (indexedPhotoPick.state === "match" ? (
            <>
              <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
                One catalog match found. Review it before adding it.
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Use suggested product: ${indexedPhotoPick.brand.name}, ${indexedPhotoPick.product.name}`}
                disabled={disabled} style={styles.option} onPress={(event) => {
                  if (disabled) return;
                  cancelBarcode();
                  setManualProductSearch("");
                  if (ownsWebFocus(event)) focusAfterChoice.current = "change-product";
                  onMatchedCatalogPick(indexedPhotoPick.brand, indexedPhotoPick.product);
                }}>
                <Text style={styles.optionText}>{indexedPhotoPick.brand.name} · {indexedPhotoPick.product.name} · Use suggestion</Text>
              </Pressable>
            </>
          ) : (
            <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
              {indexedPhotoPick.state === "ambiguous" ? "More than one product matches. Choose a brand to narrow the search."
                : indexedPhotoPick.state === "unavailable" ? "The product catalog couldn’t be checked. Retry or enter the brand yourself."
                  : "No exact product match came back. Choose a brand to check more product codes, or skip product details."}
            </Text>
          ))}
        </>
      )}
      {!selectedBrand && !brandKeys.closed && brandChoices.length > 0 && (
        <View style={styles.options} accessibilityLabel="Brand suggestions">
          {brandChoices.map((entry, index) => (
            <Pressable key={entry.id ?? entry.slug} accessibilityRole="button" accessibilityLabel={`Brand suggestion: ${entry.name}`}
              style={[styles.option, brandKeys.active === index && styles.activeOption]} disabled={disabled}
              onPress={(event) => chooseBrand(entry, ownsWebFocus(event))}>
              <Text style={styles.optionText}>{entry.name}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {brandKeys.active >= 0 && <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.srOnly}>
        {`Brand suggestion ${brandKeys.active + 1} of ${brandChoices.length}: ${brandChoices[brandKeys.active].name}`}
      </Text>}
      {brandRead.state === "loading" && <Text accessibilityLiveRegion="polite" style={styles.hint}>Checking more brands…</Text>}
      {(brandRead.state === "error" || brandRead.state === "partial") && (
        <Pressable accessibilityRole="button" accessibilityLabel="Retry brand suggestions" style={styles.option} onPress={brandRead.retry}>
          <Text style={styles.optionText}>{brandRead.state === "partial" ? "Some brand results couldn’t be checked. Retry" : "More brands are unavailable. Retry"}</Text>
        </Pressable>
      )}
      {!selectedBrand && !!brandTerm && brandRead.state !== "loading" &&
        <Text style={styles.hint}>Can’t find it? Keep what you typed. You can still post without a product.</Text>}
      {user && ledger && !disabled && !selectedBrand && brandRead.state === "ready" && brandChoices.length === 0 && (
        <Pressable ref={brandFeedback} accessibilityRole="button" style={styles.option}
          accessibilityHint="Opens a blank private feedback form. Your photo, caption, and search are not included."
          onPress={() => ledger.open(brandFeedback.current)}>
          <Text style={styles.optionText}>Report missing brand suggestion privately</Text>
        </Pressable>
      )}
      {selectedBrand && (
        <>
          <Text style={styles.label}>Product</Text>
          {selectedProduct ? (
            <>
              <Pressable ref={changeProduct} accessibilityRole="button" accessibilityLabel="Change selected product" disabled={disabled}
                style={styles.option} onPress={(event) => {
                  if (ownsWebFocus(event)) focusAfterChoice.current = "product-input";
                  productKeys.reset();
                  setManualProductSearch("");
                  onProduct(null);
                }}>
                <Text style={styles.optionText}>{selectedProduct.name} · Change</Text>
              </Pressable>
              {!selectedProduct.id && (
                <Text style={styles.hint}>This starter suggestion fills the category but doesn’t link a catalog product.</Text>
              )}
              {canCheckStarter && (
                <Pressable ref={starterCheckControl} accessibilityRole="button" accessibilityLabel={starterControlLabel}
                  accessibilityState={{ busy: checkingStarter, disabled: checkingStarter }}
                  style={styles.option} onPress={() => {
                    // Keep the initiating control mounted and focused while
                    // a result settles. A second press cannot start a read.
                    if (checkingStarter || disabled) return;
                    if (starterCheckActive) starterRead.retry();
                    else setRequestedStarterScope(starterScope);
                  }}>
                  <Text style={styles.optionText}>{starterControlLabel}</Text>
                </Pressable>
              )}
              {starterCheckActive && (
                <>
                  {starterRead.state === "loading" && (
                    <Text accessibilityLiveRegion="polite" style={styles.hint}>Checking the catalog. Your starter category is still selected.</Text>
                  )}
                  {starterCheckNeedsRetry && (
                    <>
                      <Text accessibilityLiveRegion="polite" style={styles.hint}>The starter category is still selected.</Text>
                      {user && ledger && (
                        <Pressable ref={starterFeedbackControl} accessibilityRole="button" style={styles.option}
                          accessibilityHint="Opens a blank private feedback form. The photo, caption and product details won’t be attached."
                          onPress={() => ledger.open(starterFeedbackControl.current)}>
                          <Text style={styles.optionText}>Report catalog check problem privately</Text>
                        </Pressable>
                      )}
                    </>
                  )}
                  {starterReview?.state === "missing" && (
                    <Text accessibilityLiveRegion="polite" style={styles.hint}>No exact catalog match was found. You can keep the starter category.</Text>
                  )}
                  {starterReview?.state === "multiple" && (
                    <Text accessibilityLiveRegion="polite" style={styles.hint}>More than one exact match was found. Change the product to choose one, or keep the starter category.</Text>
                  )}
                  {starterReview?.state === "match" && (
                    <Pressable accessibilityRole="button" style={styles.option}
                      accessibilityLabel={`Use catalog match: ${starterReview.product.name}`}
                      onPress={(event) => {
                        if (disabled || requestedStarterScope !== starterScope) return;
                        if (ownsWebFocus(event)) focusAfterChoice.current = "change-product";
                        setRequestedStarterScope(undefined);
                        onProduct(starterReview.product, false, selectedProduct);
                      }}>
                      <Text style={styles.optionText}>Use catalog match: {starterReview.product.name}</Text>
                    </Pressable>
                  )}
                  <Pressable accessibilityRole="button" style={styles.option} onPress={(event) => {
                    const trigger = starterCheckControl.current;
                    if (ownsWebFocus(event) && trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
                    setRequestedStarterScope(undefined);
                  }}>
                    <Text style={styles.optionText}>Keep starter category</Text>
                  </Pressable>
                </>
              )}
            </>
          ) : (
            <>
              <TextInput ref={productInput} accessibilityLabel="Search products for selected brand" value={productSearch} editable={!disabled}
                placeholder="Search by name, model, or barcode" placeholderTextColor="#666" maxLength={80}
                style={styles.input} onKeyPress={productKeys.onKeyPress} onChangeText={(value) => {
                  cancelBarcode();
                  productKeys.reset();
                  setManualProductSearch(value);
                }} />
              {supportsPickedPhotoBarcode(barcodePhoto) && (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Read product barcode from photo"
                    accessibilityState={{ busy: barcodePending, disabled: disabled || barcodePending }}
                    disabled={disabled || barcodePending} onPress={() => void lookForBarcode()} style={styles.option}>
                    <Text style={styles.optionText}>{barcodePending ? "Checking barcode…" : "Read product barcode from photo"}</Text>
                  </Pressable>
                  <Text style={styles.hint}>Only the product number is looked up. Checking does not upload your photo.</Text>
                  {currentBarcode?.outcome === "too-large" &&
                    <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>{BARCODE_SIZE_GUIDANCE}</Text>}
                  {currentBarcode?.outcome === "unreadable" && (
                    <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
                      No readable product barcode found. Type it in or leave the product blank.
                    </Text>
                  )}
                  {currentBarcode?.outcome === "ambiguous" && (
                    <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
                      More than one product barcode was found. Try a photo with one barcode or search by name.
                    </Text>
                  )}
                  {barcodeDecoded && (
                    <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.hint}>
                      {productRead.state === "loading" ? "Barcode read. Checking this brand’s catalog…"
                        : productRead.state === "error" ? "Barcode read, but the catalog couldn’t be checked. You can retry or search by name."
                          : productRead.state === "partial" ? "Barcode read. Some catalog matches couldn’t be checked. Review a match or retry."
                            : productChoices.length ? "Barcode found. Review the matching products before choosing one."
                            : `Barcode read, but no match came back for ${selectedBrand.name}. Search by name or leave the product blank.`}
                    </Text>
                  )}
                  {barcodeDecoded && (productRead.state === "error" || (productRead.state === "ready" && !productChoices.length)) && (
                    <Pressable accessibilityRole="button" accessibilityLabel="Browse products without barcode" style={styles.option}
                      onPress={() => {
                        cancelBarcode();
                        productKeys.reset();
                        setManualProductSearch("");
                        productInput.current?.focus();
                      }}>
                      <Text style={styles.optionText}>Browse products without barcode</Text>
                    </Pressable>
                  )}
                </>
              )}
              {productRead.state === "loading" && !barcodeDecoded && (
                <Text accessibilityLiveRegion="polite" style={styles.hint}>
                  {productRead.rows.length ? "Showing available products while checking the rest of the catalog…"
                    : productChoices.length ? "Showing starter products while checking the catalog…" : "Finding products…"}
                </Text>
              )}
              {productRead.state === "ready" && !productChoices.length && !barcodeDecoded &&
                <Text style={styles.hint}>No matching products for {selectedBrand.name}. You can still post.</Text>}
              {user && ledger && !disabled && productRead.state === "ready" && productChoices.length === 0 &&
                !barcodeDecoded && productSearch.trim().length >= 2 && (
                  <Pressable ref={productFeedback} accessibilityRole="button" style={styles.option}
                    accessibilityHint="Opens a blank private feedback form. Your photo, caption, and search are not included."
                    onPress={() => ledger.open(productFeedback.current)}>
                    <Text style={styles.optionText}>Report missing product suggestion privately</Text>
                  </Pressable>
                )}
              {(productRead.state === "error" || productRead.state === "partial") && (
                <Pressable accessibilityRole="button" accessibilityLabel="Retry product suggestions" style={styles.option} onPress={productRead.retry}>
                  <Text style={styles.optionText}>{productRead.state === "partial" ? "Some product results couldn’t be checked. Retry" : "More products are unavailable. Retry"}</Text>
                </Pressable>
              )}
              {productKeys.active >= 0 && <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.srOnly}>
                {`Product suggestion ${productKeys.active + 1} of ${productChoices.length}: ${productChoices[productKeys.active].name}`}
              </Text>}
              {!productKeys.closed && <View style={styles.options} accessibilityLabel={`Products from ${selectedBrand.name}`}>
                {productChoices.map((entry, index) => (
                  <Pressable key={entry.key} accessibilityRole="button"
                    accessibilityLabel={`Product suggestion: ${entry.name}${entry.model ? `, ${entry.model}` : ""}`}
                    style={[styles.option, productKeys.active === index && styles.activeOption]}
                    disabled={disabled} onPress={(event) => chooseProduct(entry, ownsWebFocus(event))}>
                    <Text style={styles.optionText}>{entry.name}{entry.model ? ` · ${entry.model}` : ""}</Text>
                  </Pressable>
                ))}
              </View>}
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
  activeOption: { borderWidth: 2, borderColor: "#294435" },
  srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden" },
  optionText: { fontSize: 15, fontWeight: "600", color: "#1C3221" },
});
