import { photoCatalogCaption, undoPhotoCaptionLabel, applyPhotoCaptionLabel, type PhotoCaptionDraft } from "../../lib/photoCatalogCaption";
import { PHOTO_POST_CAPTION_ENABLED, PHOTO_POST_CAPTION_MAX_LENGTH, PHOTO_POST_CAPTION_VISIBILITY } from "../../lib/photoPostCaption";
// app/(tabs)/upload.tsx
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  AppState,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
} from "react-native";
import { CATEGORIES } from "../../constants/categories";
import { canChooseBarcodeLabelPhoto, supportsPickedPhotoBarcode } from "../../lib/pickedPhotoBarcode";
import { LocalWebLabelReview } from "../../components/LocalWebLabelReview";
import { FOOD_DRINK_DEPARTMENT, FOOD_DRINK_DISCOVERY_PILOT } from "../../lib/discoveryTaxonomy";
import { TaggedUploadFields } from "../../components/TaggedUploadFields";
import { PostDraftPreview } from "../../components/PostDraftPreview";
import { DeviceCaptionBackup } from "../../components/DeviceCaptionBackup";
import { captionBackupFixture, nativeCaptionDraft } from "../../lib/nativeCaptionDraft";
import { nativePublishReview, publishReviewFixture } from "../../lib/nativePublishReview";
import { nextPublishReviewAnnouncement, RESTORED_PUBLISH_NOTICE, UNLOCK_PUBLISH_NOTICE } from "../../lib/publishReviewAnnouncement";
import { StagingEnvironmentNotice } from "../../components/StagingEnvironmentNotice";
import { TAGGED_PHOTO_COMPOSER, type UploadBrand, type UploadProduct } from "../../lib/uploadCatalog";
import { useLedgerEntry } from "../../hooks/LedgerEntryContext";
import { useAuth } from "../../hooks/AuthContext";
import { useProducts } from "../../hooks/ProductsContext";
import { useListingFieldErrors } from "../../hooks/useListingFieldErrors";
import { useListingReturnFocus } from "../../hooks/use-listing-return-focus";
import { useWebDraftUnloadWarning } from "../../hooks/useWebDraftUnloadWarning";
import { trackEvent } from "../../lib/analytics";
import { findCatalogMatch, type ResolvedCatalogMatch } from "../../lib/catalog";
import { supabase } from "../../lib/supabase";
import { isStagingPhotoUpload, StagingHeicUploadError } from "../../lib/stagingHeicUpload";
import { isPrivateStagingListingPhoto } from "../../lib/stagingListingPhotos";
import { storeListingPhoto, type PickedListingPhoto as PickedPhoto } from "../../lib/storeListingPhoto";
import { canMakeSmallerPostJpeg, makeSmallerPostJpeg } from "../../lib/smallerPostJpeg";
import { photoUploadNextStep, PhotoUploadTransferError } from "../../lib/photoUploadTransport";
import { photoPublishDiagnostic } from "../../lib/photoPublishDiagnostic";
import { AUTHOR_REVIEW_NOTICE_DEADLINE_MS, applyAuthorReviewOutcome, expireAuthorReviewNotice,
  runAuthorPhotoReview, type AuthorReviewOutcome } from "../../lib/authorReviewReceipt";
import { catalogReadWithDeadline } from "../../lib/catalogReadDeadline";
import { boundedEarlierPostLookup } from "../../lib/earlierPostLookup";
import { getListingPhotoFormat, listingInsertLostCatalogTag, listingInsertWasRejected, listingPhotoPermissionRecovery, prepareListingDraft, UNASSIGNED_PHOTO_CATEGORY } from "../../lib/listingDraft";
import { createPendingModeration, moderateProductImage } from "../../lib/moderation";
import { uploadSignInHref } from "../../lib/authReturn";

const LOCAL_WEB_LABEL_PILOT = Platform.OS === "web" && TAGGED_PHOTO_COMPOSER && FOOD_DRINK_DISCOVERY_PILOT &&
  process.env.EXPO_PUBLIC_PENCHANT_LOCAL_WEB_LABEL === "1" &&
  (isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL) ||
    (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY === "offline-test-only" &&
      /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "")));

const DEFAULT_CATEGORY = "";
const LISTING_INSERT_DEADLINE_MS = 8_000;
const PUBLISH_REMINDER_WRITE_LIMIT_MS = 400;
type CatalogReviewChoice = "accept" | "skip" | "edit";
const supportedPhotoMessage = "Choose a JPEG, PNG, WebP, HEIC, or HEIF photo.";
const CAPTION_BACKUP_STORE = !TAGGED_PHOTO_COMPOSER ? null : Platform.OS === "ios" || Platform.OS === "android"
  ? nativeCaptionDraft
  : Platform.OS === "web" && process.env.EXPO_PUBLIC_PENCHANT_CAPTION_BACKUP_FIXTURE === "1" &&
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY === "offline-test-only" &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "") ? captionBackupFixture : null;

const PUBLISH_REVIEW_STORE = !TAGGED_PHOTO_COMPOSER ? null : Platform.OS === "ios" || Platform.OS === "android"
  ? nativePublishReview
  : Platform.OS === "web" && process.env.EXPO_PUBLIC_PENCHANT_PUBLISH_REVIEW_FIXTURE === "1" &&
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY === "offline-test-only" &&
    /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL ?? "") ? publishReviewFixture : null;

const POPULAR_BRANDS = [
  "Nike",
  "Ami Paris",
  "Salomon",
  "Tudor",
  "Sony",
  "Patagonia",
  "Aesop",
  "Lululemon",
];

const SOURCE_LINK_VALIDATION_SUMMARY = "Fix or remove the optional source link. Your photo and caption are still here.";
const PRIVATE_STAGING_RECEIPT = "This Staging photo stays private, even after review. It won’t appear in other accounts’ photo feeds.";

export default function UploadScreen() {
  const router = useRouter();
  const { session, loading } = useAuth();
  if (loading || !session) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
        <View style={styles.contentContainer}>
          <View style={styles.header}>
            <Text style={styles.eyebrow}>PENCHANT STUDIO</Text>
            <Text accessibilityRole="header" style={styles.title}>Post a Photo</Text>
            <StagingEnvironmentNotice />
            <Text style={styles.subtitle}>
              {loading ? "Checking your sign-in…" : "Sign in to share something you own."}
            </Text>
          </View>
          {loading ? <ActivityIndicator /> : (
            <TouchableOpacity accessibilityRole="button" style={styles.submitButton} onPress={() => router.push(uploadSignInHref)}>
              <Text style={styles.submitButtonText}>Sign In</Text>
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    );
  }
  // Listing text, a local photo, and a pending upload belong to this viewer.
  // A sign-out must never leave that draft on the next account’s screen.
  return <SignedInUpload key={session.user.id} />;
}

function SignedInUpload() {
  const router = useRouter();
  const { session } = useAuth();
  const { refresh } = useProducts();

  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [barcodeLabel, setBarcodeLabel] = useState<{ postPhoto: PickedPhoto; labelPhoto: PickedPhoto } | null>(null);
  const currentBarcodeLabel = barcodeLabel?.postPhoto === photo ? barcodeLabel?.labelPhoto ?? null : null;
  const imageUri = photo?.uri ?? null;
  const selectedPhotoFormat = photo ? getListingPhotoFormat(photo)?.extension : undefined;
  const needsWebHeicHint = Platform.OS === "web" && isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL) &&
    (selectedPhotoFormat === "heic" || selectedPhotoFormat === "heif");
  const [pickerNotice, setPickerNotice] = useState<{ text: string; error?: boolean; offerSettings?: boolean } | null>(null);
  const pickerAttempt = useRef(0);
  const pendingPickerAttempt = useRef<number | null>(null);
  const pickerLeftWithRoute = useRef(false);
  const [pickerPending, setPickerPending] = useState(false);
  const invalidatePicker = () => {
    pickerAttempt.current++;
    pendingPickerAttempt.current = null;
    setPickerPending(false);
  };
  const nativePickerOpen = useRef(false);
  const submitLock = useRef(false);
  const uncertainOwnerRef = useRef<string | null>(null);
  const ownerId = session?.user.id;
  const [publishReview, setPublishReview] = useState<{ ownerId: string; canFind: boolean; restored?: true } | null>(null);
  const uncertainPhoto = useRef<{ ownerId: string; url: string } | null>(null);
  const [restoringPublishReview, setRestoringPublishReview] = useState(Boolean(PUBLISH_REVIEW_STORE));
  const [publishReviewStoreFailed, setPublishReviewStoreFailed] = useState(false);
  const activeReceiptRead = useRef<symbol | null>(null);
  const receiptFindControl = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const receiptViewControl = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const receiptFocusSource = useRef<HTMLElement | null>(null);
  const openingRecoveredPost = useRef(false);
  const [captionBackupRevision, setCaptionBackupRevision] = useState(0);
  const [receiptReview, setReceiptReview] = useState<
    { state: "checking" | "missing" | "failed" } | { state: "found"; id: string; privateStagingPhoto: boolean } | null
  >(null);
  const clearPublishReview = () => {
    if (PUBLISH_REVIEW_STORE && ownerId && uncertainOwnerRef.current === ownerId) {
      void PUBLISH_REVIEW_STORE.clear(ownerId).catch(() => {
        if (currentOwnerId.current === ownerId) setPublishReviewStoreFailed(true);
      });
    }
    uncertainOwnerRef.current = null;
    uncertainPhoto.current = null;
    activeReceiptRead.current = null;
    receiptFocusSource.current = null;
    setPublishReview(null);
    setReceiptReview(null);
    setConfirmPublishRetry(false);
  };
  const [confirmDraftDiscard, setConfirmDraftDiscard] = useState(false);
  const [confirmPublishRetry, setConfirmPublishRetry] = useState(false);
  const needsPublishReview = Boolean(ownerId && publishReview?.ownerId === ownerId);
  const recoveredEarlierPost = needsPublishReview && receiptReview?.state === "found";
  const currentOwnerId = useRef(ownerId);
  useLayoutEffect(() => {
    currentOwnerId.current = ownerId;
    return () => { currentOwnerId.current = undefined; };
  }, [ownerId]);
  useEffect(() => {
    if (!PUBLISH_REVIEW_STORE || !ownerId) return;
    const store = PUBLISH_REVIEW_STORE;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted && currentOwnerId.current === ownerId;
    void catalogReadWithDeadline(() => store.check(ownerId), 2_000, controller.signal).then((marked) => {
      if (!marked || !isCurrent()) return;
      uncertainOwnerRef.current = ownerId;
      setPublishReview({ ownerId, canFind: false, restored: true });
    }).catch(() => {
      if (isCurrent()) setPublishReviewStoreFailed(true);
    }).finally(() => {
      if (isCurrent()) setRestoringPublishReview(false);
    });
    return () => controller.abort();
  }, [ownerId]);
  const uploadedPhoto = useRef<{ photo: PickedPhoto; ownerId: string; url: string } | null>(null);
  const [titleDraft, setTitleDraft] = useState<PhotoCaptionDraft>({ text: "" });
  const { text: title, suggested: usedPhotoCaption } = titleDraft;
  const [draftPreview, setDraftPreview] = useState<{ photo: PickedPhoto; ownerId: string; caption: string } | null>(null);
  const activePreview = draftPreview && draftPreview.ownerId === ownerId && draftPreview.photo === photo &&
    !needsPublishReview && !pickerPending ? draftPreview : null;
  const previewLaunch = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const restorePreviewFocus = useRef(false);
  const closeDraftPreview = () => {
    restorePreviewFocus.current = true;
    setDraftPreview(null);
  };
  const setTitle = (change: string | ((previous: string) => string)) => {
    setTitleDraft((current) => ({ text: typeof change === "function" ? change(current.text) : change }));
  };
  const [caption, setCaption] = useState("");
  const [brand, setBrand] = useState("");
  const [taggedBrand, setTaggedBrand] = useState<UploadBrand | null>(null);
  const [taggedProduct, setTaggedProduct] = useState<UploadProduct | null>(null);
  const [starterUpgrade, setStarterUpgrade] = useState<{ productId: string; starter: UploadProduct } | null>(null);
  const recoverStarter = starterUpgrade?.productId === taggedProduct?.id ? starterUpgrade?.starter : null;
  const [unavailableTag, setUnavailableTag] = useState<{ photo: PickedPhoto; productId: string } | null>(null);
  const canRemoveUnavailableTag = !!photo && unavailableTag?.photo === photo &&
    unavailableTag.productId === taggedProduct?.id;

  const [photoCaptionOffer, setPhotoCaptionOffer] =
    useState<{ photo: PickedPhoto; productKey: string; label: string } | null>(null);
  const suggestedPhotoCaption = photoCaptionOffer && photoCaptionOffer.photo === photo &&
    photoCaptionOffer.productKey === taggedProduct?.key ? photoCaptionOffer.label : null;
  const offerCatalogCaption = (brandName: string, product: UploadProduct | null) => {
    const label = product?.id && photo ? photoCatalogCaption(brandName, product.name) : null;
    setPhotoCaptionOffer(label && photo && product ? { photo, productKey: product.key, label } : null);
  };

  const [selectedCategory, setSelectedCategory] = useState(DEFAULT_CATEGORY);
  const [customCategory, setCustomCategory] = useState("");
  const [price, setPrice] = useState("");
  const [url, setUrl] = useState("");
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [requestCatalogMatch, setRequestCatalogMatch] = useState(false);
  const detailsId = useId();
  const hasOptionalDetails = Boolean(brand.trim() || price.trim() || url.trim());

  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const ledgerEntry = useLedgerEntry();
  const feedbackButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [sizeCopyCandidate, setSizeCopyCandidate] = useState<PickedPhoto | null>(null);
  const [preparedCopy, setPreparedCopy] = useState<{ original: PickedPhoto; copy: PickedPhoto } | null>(null);
  const copyAbort = useRef<AbortController | null>(null);
  useEffect(() => () => copyAbort.current?.abort(), []);
  const [photoFailureHint, setPhotoFailureHint] = useState<string | null>(null);
  const [storageDetails, setStorageDetails] = useState<{
    ownerId: string; photo: PickedPhoto; status: number; utcMinute: string; expanded: boolean;
    copyState?: "copying" | "copied" | "select";
  } | null>(null);
  const shownStorageDetails = storageDetails?.ownerId === ownerId && storageDetails?.photo === photo &&
    photoFailed && !submitting ? storageDetails : null;
  const uploadDetailsText = shownStorageDetails?.expanded
    ? `Staging photo upload · HTTP ${shownStorageDetails.status} · ${shownStorageDetails.utcMinute} UTC · No post attempted`
    : null;
  const copyStorageDetails = async () => {
    const details = shownStorageDetails;
    if (Platform.OS !== "web" || !details?.expanded || !uploadDetailsText ||
        details.copyState === "copying" || !uploadFocused.current) return;
    const copying = { ...details, copyState: "copying" as const };
    setStorageDetails((current) => current === details ? copying : current);
    let copyState: "copied" | "select" = "select";
    try {
      // This is a user-initiated clipboard write of a fixed short status.
      // Never copy the photo, caption, full error, account, or request URL.
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(uploadDetailsText);
        copyState = "copied";
      }
    } catch {}
    setStorageDetails((current) => current === copying ? { ...copying, copyState } : current);
  };
  const [submitSuccess, setSubmitSuccess] = useState<{
    message: string; listingId: string | null;
    receipt?: symbol; review?: AuthorReviewOutcome;
    privateStagingPhoto?: boolean;
  } | null>(null);
  const publishedListingId = submitSuccess?.listingId;
  const pendingAuthorReview = submitSuccess?.review ? null : submitSuccess?.receipt;
  useEffect(() => {
    if (!pendingAuthorReview) return;
    // Bound the status message, not the backend request. Do not auto-retry it.
    const timer = setTimeout(() => {
      setSubmitSuccess((current) => expireAuthorReviewNotice(current, pendingAuthorReview));
    }, AUTHOR_REVIEW_NOTICE_DEADLINE_MS);
    return () => clearTimeout(timer);
  }, [pendingAuthorReview]);
  const receiptActionId = useId();
  const rememberReceiptFocus = useListingReturnFocus(JSON.stringify([ownerId, publishedListingId]));
  const [catalogSuggestion, setCatalogSuggestion] = useState<ResolvedCatalogMatch | null>(null);
  const catalogReviewReply = useRef<((choice: CatalogReviewChoice) => void) | null>(null);
  const catalogReviewHeading = useRef<React.ComponentRef<typeof Text>>(null);
  const publishControl = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const uploadFocused = useRef(false);
  const restorePublishFocus = useRef(false);
  const closeCatalogReview = useCallback((choice: CatalogReviewChoice) => {
    const reply = catalogReviewReply.current;
    if (!reply) return;
    catalogReviewReply.current = null;
    reply(choice);
  }, []);
  useFocusEffect(useCallback(() => {
    uploadFocused.current = true;
    if (pickerLeftWithRoute.current) {
      pickerLeftWithRoute.current = false;
      setPickerPending(false);
      setPickerNotice({ text: "Photo selection ended when you left Studio. Your draft is still here." });
    }
    return () => {
      uploadFocused.current = false;
      setConfirmPublishRetry(false);
      copyAbort.current?.abort();
      restorePreviewFocus.current = false;
      setDraftPreview(null);
      if (pendingPickerAttempt.current !== null) {
        // The OS or browser can still complete the old gallery operation.
        // Do not let that response change a draft after the creator left.
        pickerAttempt.current++;
        pendingPickerAttempt.current = null;
        pickerLeftWithRoute.current = true;
      }
      closeCatalogReview("edit");
    };
  }, [closeCatalogReview, setConfirmPublishRetry]));
  const lastPublishReviewNotice = useRef({ restored: false, retryPrompt: false });
  const visibleRestoredPublishReview = needsPublishReview && publishReview?.restored === true;
  const visibleRetryPrompt = needsPublishReview && confirmPublishRetry && receiptReview?.state !== "found";
  useEffect(() => {
    const current = { restored: visibleRestoredPublishReview, retryPrompt: visibleRetryPrompt };
    const previous = lastPublishReviewNotice.current;
    lastPublishReviewNotice.current = current;
    if (Platform.OS !== "ios") return;
    const notice = nextPublishReviewAnnouncement(previous, current,
      AppState.currentState === "active" && uploadFocused.current && !submitting);
    if (notice) AccessibilityInfo.announceForAccessibilityWithOptions(notice, { queue: false });
  }, [submitting, visibleRestoredPublishReview, visibleRetryPrompt]);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !uploadFocused.current) return;
    const control: unknown = catalogSuggestion ? catalogReviewHeading.current : publishControl.current;
    if ((catalogSuggestion || (!submitting && restorePublishFocus.current)) && control instanceof HTMLElement) {
      restorePublishFocus.current = false;
      control.focus();
    }
  }, [catalogSuggestion, submitting]);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || activePreview || !restorePreviewFocus.current) return;
    restorePreviewFocus.current = false;
    const frame = requestAnimationFrame(() => {
      const node: unknown = previewLaunch.current;
      const current = document.activeElement;
      if (uploadFocused.current && node instanceof HTMLElement && node.getClientRects().length &&
        (current === document.body || !current || !current.isConnected)) node.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [activePreview]);
  const hasListingDraft = Boolean(
    photo || title.trim() || caption.trim() || brand.trim() || selectedCategory !== DEFAULT_CATEGORY ||
    customCategory.trim() || price.trim() || url.trim() || requestCatalogMatch
  );
  useWebDraftUnloadWarning(hasListingDraft || submitting || needsPublishReview);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const fields = useListingFieldErrors(formErrors);
  const reviewButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const reviewFocusSource = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !receiptReview || receiptReview.state === "checking") return;
    const source = receiptFocusSource.current;
    receiptFocusSource.current = null;
    // Disabling the active web button during a read can blur it. Only
    // recover focus if the creator hasn't already moved somewhere else.
    if (!source || !uploadFocused.current ||
        (document.activeElement !== source && document.activeElement !== document.body)) return;
    const control: unknown = (receiptReview.state === "found" ? receiptViewControl : receiptFindControl).current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [receiptReview]);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !needsPublishReview) return;
    const source = reviewFocusSource.current;
    reviewFocusSource.current = null;
    if (!source || (document.activeElement !== source && document.activeElement !== document.body)) return;
    const control: unknown = reviewButton.current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [needsPublishReview]);
  const discardButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const keepDraftButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const photoLibraryButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const changePhotoButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const errorRepickButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const keepCurrentPickerButton = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const pickerExitFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || pickerPending) return;
    const previous = pickerExitFocus.current;
    pickerExitFocus.current = null;
    if (!previous || (document.activeElement !== previous && document.activeElement !== document.body)) return;
    const control: unknown = (imageUri ? changePhotoButton : photoLibraryButton).current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [pickerPending, imageUri]);
  const retryPromptControl = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const keepPublishLockedControl = useRef<React.ComponentRef<typeof TouchableOpacity>>(null);
  const retryFocusTarget = useRef<"keep" | "prompt" | "publish" | null>(null);
  useLayoutEffect(() => {
    const destination = retryFocusTarget.current;
    retryFocusTarget.current = null;
    if (Platform.OS !== "web" || !uploadFocused.current || !destination) return;
    const control: unknown = (destination === "keep" ? keepPublishLockedControl :
      destination === "prompt" ? retryPromptControl : publishControl).current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [confirmPublishRetry, needsPublishReview]);

  const nextDraftFocus = useRef<"keep" | "discard" | "photo" | null>(null);
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !nextDraftFocus.current) return;
    const next = nextDraftFocus.current;
    nextDraftFocus.current = null;
    const control: unknown = next === "keep" ? keepDraftButton.current :
      next === "discard" ? discardButton.current : photoLibraryButton.current;
    if (control instanceof HTMLElement && control.getClientRects().length &&
        !control.closest('[aria-hidden="true"], [inert]')) control.focus();
  }, [confirmDraftDiscard, needsPublishReview]);

  const signedInEmail = useMemo(
    () => session?.user?.email ?? null,
    [session?.user?.email]
  );

  const clearError = (field: string) => {
    if (formErrors[field]) {
      setFormErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const sourceLinkInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const updateOptionalSource = (value: string) => {
    setUrl(value);
    clearError("url");
    setSubmitError((current) => current === SOURCE_LINK_VALIDATION_SUMMARY ? null : current);
  };

  const canPrepareSizeCopy = Platform.OS === "web" && TAGGED_PHOTO_COMPOSER &&
    typeof globalThis.createImageBitmap === "function" && !!photo && photo === sizeCopyCandidate &&
    preparedCopy?.copy !== photo && canMakeSmallerPostJpeg(photo);
  const prepareSizeCopy = async () => {
    if (!canPrepareSizeCopy || !photo || !ownerId || !uploadFocused.current ||
        submitLock.current || pendingPickerAttempt.current !== null || uncertainOwnerRef.current === ownerId) return;
    const original = photo;
    const version = ++pickerAttempt.current;
    const controller = new AbortController();
    copyAbort.current = controller;
    pendingPickerAttempt.current = version;
    setPickerPending(true);
    setPickerNotice({ text: "Making a smaller JPEG copy on this device…" });
    const active = () => currentOwnerId.current === ownerId && uploadFocused.current &&
      pickerAttempt.current === version && !submitLock.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error("Local copy timed out")); }, 10_000);
      });
      const copy = await Promise.race([makeSmallerPostJpeg(original, controller.signal), deadline]);
      if (!active() || controller.signal.aborted) return;
      uploadedPhoto.current = null;
      setBarcodeLabel((current) => current?.postPhoto === original ? { ...current, postPhoto: copy } : null);
      setPhoto(copy);
      setPreparedCopy({ original, copy });
      setSizeCopyCandidate(null);
      setPhotoFailed(false);
      setPhotoFailureHint(null);
      setSubmitError(null);
      clearError("image");
      setPickerNotice({ text: "Smaller JPEG is ready. Nothing was uploaded." });
    } catch {
      if (active()) setPickerNotice({ text: "Couldn’t make a smaller JPEG. Your original photo and draft are still here.", error: true });
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (copyAbort.current === controller) copyAbort.current = null;
      if (pendingPickerAttempt.current === version) {
        pendingPickerAttempt.current = null;
        setPickerPending(false);
      }
    }
  };
  const restoreOriginalPhoto = () => {
    if (!preparedCopy || preparedCopy.copy !== photo || submitting || needsPublishReview || pickerPending) return;
    const { original, copy } = preparedCopy;
    uploadedPhoto.current = null;
    setBarcodeLabel((current) => current?.postPhoto === copy ? { ...current, postPhoto: original } : null);
    setPhoto(original);
    setPreparedCopy(null);
    setSizeCopyCandidate(original);
    setPhotoFailed(true);
    setPhotoFailureHint(null);
    setSubmitError("Your original photo is back. You can still make a smaller copy.");
    clearError("image");
    setPickerNotice({ text: "Original photo restored. Nothing was uploaded." });
  };

  const pickListingPhoto = async (source: "library" | "camera", {
    mode = "post", recoveryFocusFrom,
  }: { mode?: "post" | "barcode-label"; recoveryFocusFrom?: HTMLElement } = {}) => {
    const labelOnly = mode === "barcode-label";
    if (labelOnly && (!photo || source !== "library" || !canChooseBarcodeLabelPhoto())) return;
    if (!ownerId || !uploadFocused.current || submitLock.current || pendingPickerAttempt.current !== null || nativePickerOpen.current) return;
    const version = ++pickerAttempt.current;
    pendingPickerAttempt.current = version;
    setPickerPending(true);
    nativePickerOpen.current = Platform.OS !== "web";
    const stillCurrent = () => pickerAttempt.current === version &&
      currentOwnerId.current === ownerId && uploadFocused.current && !submitLock.current;
    const fromCamera = source === "camera";
    setPickerNotice(null);
    try {
      // Start the web file chooser in the original user gesture. No web
      // permission request is needed before the user picks a file.
      if (Platform.OS !== "web") {
        const permission = await (fromCamera ? ImagePicker.requestCameraPermissionsAsync()
          : ImagePicker.requestMediaLibraryPermissionsAsync());
        if (!stillCurrent()) return;
        if (!permission.granted) {
          setPickerNotice({ ...listingPhotoPermissionRecovery(source, permission.canAskAgain, !!photo), error: true });
          return;
        }
      }

      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ["images"], quality: 0.9, allowsEditing: !labelOnly,
        ...(labelOnly ? {} : { aspect: [4, 5] as [number, number] }),
      };
      const result = await (fromCamera ? ImagePicker.launchCameraAsync(opts) : ImagePicker.launchImageLibraryAsync(opts));
      if (!stillCurrent()) return;
      const selection = result.assets?.[0];
      if (result.canceled || !selection?.uri) {
        setPickerNotice({ text: labelOnly ? "No new barcode photo selected. Your post photo was kept."
          : photo ? "Kept your current photo." : "No photo selected. Your draft is still here." });
        return;
      }
      if (labelOnly && photo) {
        if (!getListingPhotoFormat(selection) || !supportsPickedPhotoBarcode(selection)) {
          setPickerNotice({ text: "Couldn’t use that barcode photo. Your post photo was kept.", error: true });
        } else {
          // Reference media is held only in this draft. It can never replace
          // the selected post photo or become the Storage upload body.
          setBarcodeLabel({ postPhoto: photo, labelPhoto: selection });
          setPickerNotice({ text: "Barcode photo selected. Your post photo was kept." });
        }
        return;
      }
      if (!getListingPhotoFormat(selection)) {
        setPickerNotice({
          text: photo ? supportedPhotoMessage + " Your current photo was kept." : supportedPhotoMessage,
          error: true,
        });
        return;
      }
      uploadedPhoto.current = null;
      setBarcodeLabel(null);
      setPreparedCopy(null);
      setSizeCopyCandidate(null);
      setPhoto(selection);
      setSubmitSuccess(null);
      if (photoFailed) {
        if (recoveryFocusFrom) pickerExitFocus.current = recoveryFocusFrom;
        setPhotoFailed(false);
        setPhotoFailureHint(null);
        setSubmitError(null);
      }
      clearError("image");
    } catch {
      if (stillCurrent()) setPickerNotice({
        text: fromCamera ? "Couldn’t take a photo. Try again or pick one from your library."
          : "Couldn’t open a photo. Try again or choose a different image.",
        error: true,
      });
    } finally {
      nativePickerOpen.current = false;
      if (pendingPickerAttempt.current === version) {
        pendingPickerAttempt.current = null;
        setPickerPending(false);
      }
    }
  };

  const openPickerSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
      if (ownerId && currentOwnerId.current === ownerId) {
        setPickerNotice({ text: "Couldn’t open Settings. Open your device’s Settings and find PENCHANT.", error: true });
      }
    }
  };

  const handleRemoveImage = () => {
    invalidatePicker();
    setPickerNotice(null);
    uploadedPhoto.current = null;
    setBarcodeLabel(null);
    setPreparedCopy(null);
    setSizeCopyCandidate(null);
    setPhoto(null);
  };

  const uploadToSupabaseStorage = async (selected: PickedPhoto, ownerId: string): Promise<string> => {
    const prior = uploadedPhoto.current;
    if (prior?.photo === selected && prior.ownerId === ownerId) return prior.url;

    const stored = await storeListingPhoto(selected, ownerId, () => currentOwnerId.current === ownerId, undefined,
      (phase) => {
        if (currentOwnerId.current === ownerId) {
          setSubmitStatus(phase === "preparing" ? "Preparing your photo…" : "Uploading your photo…");
        }
      }, true);
    uploadedPhoto.current = { photo: selected, ownerId, url: stored.locator };
    return stored.locator;
  };

  const resetListingDraft = () => {
    invalidatePicker();
    setPickerNotice(null);
    setConfirmDraftDiscard(false);
    setPhotoFailed(false);
    setPhotoFailureHint(null);
    uploadedPhoto.current = null;
    setBarcodeLabel(null);
    setPreparedCopy(null);
    setSizeCopyCandidate(null);
    setPhoto(null);
    setTitle("");
    setCaption("");
    setBrand("");
    setTaggedBrand(null);
    setTaggedProduct(null);
    setStarterUpgrade(null);
    setUnavailableTag(null);
    setPhotoCaptionOffer(null);
    setSelectedCategory(DEFAULT_CATEGORY);
    setCustomCategory("");
    setPrice("");
    setUrl("");
    setDetailsExpanded(false);
    setRequestCatalogMatch(false);
    setFormErrors({});
  };

  const checkEarlierPost = async () => {
    const attempt = uncertainPhoto.current;
    if (!ownerId || !attempt || attempt.ownerId !== ownerId || activeReceiptRead.current) return;
    setConfirmPublishRetry(false);
    const request = Symbol();
    activeReceiptRead.current = request;
    const control: unknown = receiptFindControl.current;
    receiptFocusSource.current = Platform.OS === "web" && control instanceof HTMLElement &&
      document.activeElement === control ? control : null;
    const current = () => activeReceiptRead.current === request && currentOwnerId.current === attempt.ownerId &&
      uncertainPhoto.current === attempt;
    setReceiptReview({ state: "checking" });
    try {
      const { data, error } = await boundedEarlierPostLookup(async () => await supabase.from("products")
        .select("id,user_id,image_url").eq("user_id", attempt.ownerId).eq("image_url", attempt.url).limit(2));
      if (!current()) return;
      if (error || !Array.isArray(data)) throw error ?? new Error("Photo confirmation unavailable");
      if (data.length === 0) {
        setReceiptReview({ state: "missing" });
        return;
      }
      const item = data[0];
      if (data.length !== 1 || item.user_id !== attempt.ownerId || item.image_url !== attempt.url ||
          typeof item.id !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(item.id)) {
        setReceiptReview({ state: "failed" });
        return;
      }
      setReceiptReview({ state: "found", id: item.id, privateStagingPhoto: isPrivateStagingListingPhoto(item.image_url) });
      setSubmitError(null);
    } catch {
      if (current()) setReceiptReview({ state: "failed" });
    } finally {
      if (activeReceiptRead.current === request) activeReceiptRead.current = null;
    }
  };

  const onSubmit = async (event: GestureResponderEvent) => {
    // A queued old preview is not approval to publish it while a replacement is being chosen.
    if (submitLock.current || activePreview || pendingPickerAttempt.current !== null || restoringPublishReview ||
        (ownerId && uncertainOwnerRef.current === ownerId)) return;
    if (!session) {
      Alert.alert(
        "Authentication Required",
        "Sign in to share a photo on PENCHANT.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Sign In", onPress: () => router.push(uploadSignInHref) },
        ]
      );
      return;
    }

    const { errors, listing } = prepareListingDraft({
      hasPhoto: !!photo, title, brand,
      selectedCategory: TAGGED_PHOTO_COMPOSER
        ? (taggedProduct?.category || selectedCategory || UNASSIGNED_PHOTO_CATEGORY)
        : selectedCategory,
      customCategory, price: TAGGED_PHOTO_COMPOSER ? "" : price, url,
      // In the tagged composer the single displayed caption uses the existing
      // primary post-text column. Do not duplicate it in the optional story.
      ...(PHOTO_POST_CAPTION_ENABLED && !TAGGED_PHOTO_COMPOSER ? { caption } : {}),
    });
    if (TAGGED_PHOTO_COMPOSER && errors.title) {
      errors.title = title.trim() ? "Use at least 2 characters for your caption." : "Add a caption for your photo.";
    }
    setFormErrors(errors);
    setSubmitError(null);
    setUnavailableTag(null);
    setPhotoFailed(false);
    setPhotoFailureHint(null);
    setStorageDetails(null);
    setSizeCopyCandidate(null);
    setSubmitSuccess(null);
    if (!listing || !photo) {
      if (errors.brand || errors.price || errors.url) setDetailsExpanded(true);
      fields.requestErrorFocus();
      setSubmitError(TAGGED_PHOTO_COMPOSER && Object.keys(errors).length === 1 && errors.url
        ? SOURCE_LINK_VALIDATION_SUMMARY : "Check the highlighted fields before publishing.");
      return;
    }
    if (!getListingPhotoFormat(photo)) {
      fields.requestErrorFocus();
      setFormErrors({ image: supportedPhotoMessage });
      setSubmitError("Choose a supported photo before publishing.");
      return;
    }

    const target = event.target;
    const submitButton = Platform.OS === "web" && target instanceof HTMLElement
      ? target.closest<HTMLElement>('[role="button"]') : null;
    reviewFocusSource.current = submitButton && submitButton === document.activeElement ? submitButton : null;
    pickerAttempt.current++;
    setPickerNotice(null);
    submitLock.current = true;
    let step: "prepare" | "photo" | "insert" | "saved" = "prepare";
    let confirmedListingId: string | null = null;
    let attemptImageUrl: string | null = null;
    let pendingDeviceAttempt: string | undefined;
    const clearPendingDeviceAttempt = () => {
      const deviceAttempt = pendingDeviceAttempt;
      if (!deviceAttempt || !PUBLISH_REVIEW_STORE) return;
      pendingDeviceAttempt = undefined;
      const author = session.user.id;
      void PUBLISH_REVIEW_STORE.clearAttempt(author, deviceAttempt).catch(() => {
        if (currentOwnerId.current === author) setPublishReviewStoreFailed(true);
      });
    };
    try {
      setSubmitting(true);
      setSubmitStatus("Preparing your post…");

      const matchInput = { title: listing.title, brand: listing.brand, category: listing.category };
      let catalogProductId: string | null = TAGGED_PHOTO_COMPOSER ? taggedProduct?.id ?? null : null;
      let catalogVariantId: string | null = null;
      // A personal photo does not need a catalog search. Run the existing
      // matcher only when the creator deliberately requests help identifying it.
      if (!TAGGED_PHOTO_COMPOSER && requestCatalogMatch) {
        let catalogMatch: ResolvedCatalogMatch | null = null;

        trackEvent({
          eventType: "catalog_match_attempt",
          category: matchInput.category,
          metadata: { confidence: null, match_method: "bounded_catalog_lookup" },
        });

        setSubmitStatus("Checking for a catalog match…");
        try {
          catalogMatch = await findCatalogMatch(matchInput);
        } catch (catalogError) {
          if (__DEV__) console.warn("Catalog matching failed; continuing upload", photoPublishDiagnostic("catalog", catalogError));
          trackEvent({
            eventType: "catalog_match_none",
            category: matchInput.category,
            metadata: { confidence: 0, match_method: "lookup_error" },
          });
        }

        if (catalogMatch && catalogMatch.match.confidence >= 0.9) {
          catalogProductId = catalogMatch.match.productId;
          catalogVariantId = catalogMatch.variantId;
          trackEvent({
            eventType: "catalog_match_high_confidence",
            category: matchInput.category,
            metadata: {
              confidence: catalogMatch.match.confidence,
              match_method: catalogMatch.match.reason,
              canonical_product_id: catalogProductId,
              variant_matched: Boolean(catalogVariantId),
            },
          });
          if (catalogVariantId) {
            trackEvent({
              eventType: "catalog_variant_matched",
              category: matchInput.category,
              metadata: {
                confidence: catalogMatch.match.confidence,
                match_method: catalogMatch.match.reason,
                canonical_product_id: catalogProductId,
                canonical_variant_id: catalogVariantId,
              },
            });
          }
        } else if (catalogMatch && catalogMatch.match.confidence >= 0.7) {
          trackEvent({
            eventType: "catalog_match_suggested",
            category: matchInput.category,
            metadata: {
              confidence: catalogMatch.match.confidence,
              match_method: catalogMatch.match.reason,
              canonical_product_id: catalogMatch.match.productId,
              variant_matched: Boolean(catalogMatch.variantId),
            },
          });
          if (!uploadFocused.current || currentOwnerId.current !== session.user.id) return;
          Keyboard.dismiss();
          setSubmitStatus("Review the catalog suggestion");
          setCatalogSuggestion(catalogMatch);
          const choice = await new Promise<CatalogReviewChoice>((resolve) => {
            catalogReviewReply.current = resolve;
          });
          setCatalogSuggestion(null);
          if (choice === "edit" || currentOwnerId.current !== session.user.id) return;

          if (choice === "accept") {
            catalogProductId = catalogMatch.match.productId;
            catalogVariantId = catalogMatch.variantId;
            trackEvent({
              eventType: "catalog_match_accepted",
              category: matchInput.category,
              metadata: {
                confidence: catalogMatch.match.confidence,
                match_method: catalogMatch.match.reason,
                canonical_product_id: catalogProductId,
                variant_matched: Boolean(catalogVariantId),
              },
            });
          } else {
            trackEvent({
              eventType: "catalog_match_rejected",
              category: matchInput.category,
              metadata: {
                confidence: catalogMatch.match.confidence,
                match_method: catalogMatch.match.reason,
                canonical_product_id: catalogMatch.match.productId,
              },
            });
          }
        } else {
          trackEvent({
            eventType: "catalog_match_none",
            category: matchInput.category,
            metadata: {
              confidence: catalogMatch?.match.confidence ?? 0,
              match_method: catalogMatch?.match.reason ?? "no_candidate",
            },
          });
        }
      }

      if (currentOwnerId.current !== session.user.id) {
        setSubmitError("Your sign-in changed. Sign in again before publishing this draft.");
        return;
      }
      step = "photo";
      setSubmitStatus("Uploading your photo…");
      const publicUrl = await uploadToSupabaseStorage(photo, session.user.id);
      attemptImageUrl = publicUrl;

      if (currentOwnerId.current !== session.user.id) {
        setSubmitError("Your sign-in changed. Sign in again before publishing this draft.");
        return;
      }
      setSubmitStatus("Photo uploaded. Saving your post…");
      // Mark this attempt before the write so closing Studio while
      // waiting does not discard the warning. Never block publishing
      // indefinitely if temporary local storage is unavailable.
      if (PUBLISH_REVIEW_STORE) {
        const reminder = PUBLISH_REVIEW_STORE.begin(session.user.id);
        pendingDeviceAttempt = reminder.attempt;
        try {
          await catalogReadWithDeadline(() => reminder.saved, PUBLISH_REMINDER_WRITE_LIMIT_MS);
        } catch {
          if (currentOwnerId.current === session.user.id) setPublishReviewStoreFailed(true);
        }
        if (currentOwnerId.current !== session.user.id || !uploadFocused.current) {
          clearPendingDeviceAttempt();
          return;
        }
      }
      step = "insert";
      const payload = {
        ...listing,
        image_url: publicUrl,
        user_id: session.user.id,
        catalog_product_id: catalogProductId,
        catalog_variant_id: catalogVariantId,
      };

      // The uploaded photo alone is not proof the post saved. A lost or
      // stalled insert response goes through the existing exact-owner
      // receipt check, not a second upload or insert.
      const { data: product, error: insertErr } = await catalogReadWithDeadline((signal) => supabase
        .from("products")
        .insert(payload)
        .select("id, catalog_product_id, catalog_variant_id")
        .abortSignal(signal)
        .single(), LISTING_INSERT_DEADLINE_MS);

      if (insertErr) throw insertErr;
      if (!product?.id) throw new Error("Listing result could not be confirmed");
      step = "saved";
      clearPendingDeviceAttempt();
      confirmedListingId = typeof product.id === "string" ? product.id : null;
      const isCurrentOwner = () => currentOwnerId.current === session.user.id;
      if (!isCurrentOwner()) return;

      let savedMessage = "Post saved.";
      if (catalogProductId) {
        savedMessage = product.catalog_product_id !== catalogProductId
          ? TAGGED_PHOTO_COMPOSER ? "Photo posted without the product tag." : "Post saved without the catalog match."
          : catalogVariantId && product.catalog_variant_id !== catalogVariantId
            ? "Post saved with the catalog product, but the variant wasn’t matched."
            : TAGGED_PHOTO_COMPOSER ? "Photo posted with the product tag." : "Post saved with the catalog match.";
      }
      if (CAPTION_BACKUP_STORE) {
        void CAPTION_BACKUP_STORE.clearIfPublished(session.user.id, title).catch(() => {
          if (__DEV__) console.warn("Could not clear device caption backup after confirmed publish");
        });
      }
      resetListingDraft();
      const receipt = Symbol("publish receipt");
      setSubmitSuccess({ message: savedMessage, listingId: confirmedListingId, receipt,
        privateStagingPhoto: isPrivateStagingListingPhoto(publicUrl) });

      // A confirmed insert is success even if later services fail.
      // Do not prompt a duplicate publish because refresh or moderation failed.
      void runAuthorPhotoReview({
        isCurrentOwner,
        queue: () => createPendingModeration(product.id),
        request: async () => {
          const result = await moderateProductImage({ productId: product.id, imageUrl: publicUrl });
          if (__DEV__ && !result.ok) console.warn("Moderation request unavailable", result.diagnostic);
          return result.ok;
        },
        queueFailed: (error) => {
          if (__DEV__) console.warn("Pending moderation row unavailable", photoPublishDiagnostic("moderation-row", error));
        },
        requestFailed: (error) => {
          if (__DEV__) console.warn("Moderation request unavailable", photoPublishDiagnostic("review", error));
        },
      }).then((outcome) => {
        if (outcome && isCurrentOwner()) setSubmitSuccess((current) => applyAuthorReviewOutcome(current, receipt, outcome));
      });
      void refresh().catch((error: unknown) => {
        if (__DEV__) console.warn("Listings refresh unavailable after publishing", photoPublishDiagnostic("refresh", error));
      });
    } catch (error: unknown) {
      if (__DEV__) console.warn("Listing publish interrupted", photoPublishDiagnostic(step, error));
      if (step === "saved") {
        if (currentOwnerId.current === session.user.id) {
          setSubmitSuccess({ message: "Post saved.", listingId: confirmedListingId, review: "unconfirmed",
            privateStagingPhoto: isPrivateStagingListingPhoto(attemptImageUrl) });
        }
      } else if (step === "insert" && !listingInsertWasRejected(error)) {
        if (currentOwnerId.current !== session.user.id) return;
        uncertainOwnerRef.current = session.user.id;
        uncertainPhoto.current = attemptImageUrl ? { ownerId: session.user.id, url: attemptImageUrl } : null;
        setReceiptReview(null);
        setPublishReview({ ownerId: session.user.id, canFind: !!attemptImageUrl });
        setSubmitError("Couldn’t confirm whether your post was published. Check your profile before posting again.");
      } else if (step === "insert") {
        clearPendingDeviceAttempt();
        if (currentOwnerId.current !== session.user.id) return;
        if (TAGGED_PHOTO_COMPOSER && taggedProduct?.id && listingInsertLostCatalogTag(error)) {
          setUnavailableTag({ photo, productId: taggedProduct.id });
          setSubmitError("The selected product tag is no longer available. Your photo and draft are still here.");
        } else {
          setSubmitError("The post wasn’t saved. Your draft and uploaded photo are still here. You can try publishing again.");
        }
      } else if (step === "photo") {
        if (currentOwnerId.current !== session.user.id) return;
        setPhotoFailed(true);
        if (isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL) &&
            error instanceof PhotoUploadTransferError && error.phase === "storage" && !error.confirmationUnknown &&
            typeof error.status === "number" && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599) {
          setStorageDetails({ ownerId: session.user.id, photo, status: error.status,
            utcMinute: new Date().toISOString().slice(0, 16).replace("T", " "), expanded: false });
        }
        const refusedSize = (error instanceof PhotoUploadTransferError && error.status === 413) ||
          (error instanceof StagingHeicUploadError &&
            (error.reason === "bucket-size-limit" || error.reason === "input-too-large"));
        setSizeCopyCandidate(refusedSize ? photo : null);
        setPhotoFailureHint(photoUploadNextStep(error, {
          staging: isStagingPhotoUpload(process.env.EXPO_PUBLIC_SUPABASE_URL),
          jpeg: getListingPhotoFormat(photo)?.extension === "jpg",
        }));
        if (error instanceof StagingHeicUploadError) {
          setFormErrors({ image: error.message });
          setSubmitError(`The photo wasn’t uploaded. ${error.message} Your draft is still here.`);
        } else if (error instanceof PhotoUploadTransferError && error.confirmationUnknown) {
          setSubmitError("Couldn’t confirm the photo upload. No post was attempted. Your draft is still here.");
        } else if (error instanceof PhotoUploadTransferError && error.phase === "read") {
          setSubmitError("Couldn’t read the selected photo on this device. Your draft is still here. Choose the photo again or try a JPEG copy.");
        } else if (error instanceof PhotoUploadTransferError && (error.status === 401 || error.status === 403)) {
          setSubmitError(`Photo storage refused this upload (${error.status}). No post was saved. Your draft is still here.`);
        } else if (error instanceof PhotoUploadTransferError && error.status === 413) {
          setSubmitError("This post photo is too large to upload. No post was saved. Your draft is still here.");
        } else if (error instanceof PhotoUploadTransferError && error.status) {
          setSubmitError(`Photo storage rejected the upload (${error.status}). No post was saved. Your draft is still here.`);
        } else {
          setSubmitError("Couldn’t upload the photo. Your draft is still here. Try again or choose another photo.");
        }
      } else {
        setSubmitError("Couldn’t get the post ready. Your draft is still here. Please try again.");
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
      setSubmitStatus(null);
    }
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      {activePreview && <PostDraftPreview photoUri={activePreview.photo.uri}
        caption={activePreview.caption} onClose={closeDraftPreview} />}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.contentContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header Title & Status */}
          <View style={styles.header}>
            <Text style={styles.eyebrow}>PENCHANT STUDIO</Text>
            <Text accessibilityRole="header" style={styles.title}>Post a Photo</Text>
            <StagingEnvironmentNotice />
            <Text style={styles.subtitle}>
              Show something you own. Add an optional link so others can find it.
            </Text>

            {signedInEmail ? (
              <View style={styles.authBadge}>
                <Ionicons name="checkmark-circle" size={14} color="#10b981" />
                <Text style={styles.authBadgeText} numberOfLines={1}>
                  Signed in as {signedInEmail}
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.signInBanner}
                onPress={() => router.push(uploadSignInHref)}
              >
                <Ionicons name="log-in-outline" size={18} color="#b00020" />
                <Text style={styles.signInBannerText}>
                  You are not signed in. Tap here to sign in first.
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* 1. Image Picker & Preview Section */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>YOUR PHOTO</Text>
              <Text style={styles.requiredTag}>* Required</Text>
            </View>

            {imageUri ? (
              <View style={styles.previewContainer}>
                <Image
                  source={{ uri: imageUri }}
                  style={styles.previewImage}
                  resizeMode="cover"
                />

                <View style={styles.previewOverlay}>
                  <TouchableOpacity
                    style={styles.overlayButton}
                    ref={changePhotoButton}
                    nativeID={fields.controlId("image")} accessibilityRole="button" accessibilityLabel="Change photo" {...fields.describe("image")}
                    onPress={() => void pickListingPhoto("library")}
                    disabled={submitting || pickerPending}
                  >
                    <Ionicons name="image-outline" size={16} color="#fff" />
                    <Text style={styles.overlayButtonText}>Change</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.overlayButton, styles.overlayButtonDanger]}
                    accessibilityRole="button" accessibilityLabel="Remove photo"
                    onPress={handleRemoveImage}
                    disabled={submitting}
                  >
                    <Ionicons name="trash-outline" size={16} color="#fff" />
                    <Text style={styles.overlayButtonText}>Remove</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.readyBadge}>
                  <Ionicons name="checkmark-circle" size={14} color="#10b981" />
                  <Text style={styles.readyBadgeText}>{pickerPending ? "Current photo" : needsWebHeicHint ? "Photo selected" : "Photo Ready"}</Text>
                </View>
              </View>
            ) : (
              <View
                style={[
                  styles.emptyImageContainer,
                  !!formErrors.image && styles.containerError,
                ]}
              >
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="cloud-upload-outline" size={32} color="#555" />
                </View>
                <Text style={styles.emptyTitle}>Choose a Photo</Text>
                <Text style={styles.emptySubtitle}>
                  High quality 4:5 portrait photo works best
                </Text>

                <View style={styles.pickerActionsRow}>
                  <TouchableOpacity
                    style={styles.pickerActionBtn}
                    ref={photoLibraryButton}
                    nativeID={fields.controlId("image")} accessibilityRole="button" accessibilityLabel="Photo Library" {...fields.describe("image")}
                    onPress={() => void pickListingPhoto("library")}
                    disabled={submitting || pickerPending}
                  >
                    <Ionicons name="images-outline" size={18} color="#111" />
                    <Text style={styles.pickerActionBtnText}>Photo Library</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.pickerActionBtn, styles.pickerActionBtnOutline]}
                    accessibilityRole="button" accessibilityLabel="Camera" {...fields.describe("image")}
                    onPress={() => void pickListingPhoto("camera")}
                    disabled={submitting || pickerPending}
                  >
                    <Ionicons name="camera-outline" size={18} color="#111" />
                    <Text style={styles.pickerActionBtnText}>Camera</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {TAGGED_PHOTO_COMPOSER && photo && (
              <Text style={styles.captionHint}>
                This is the photo people can see when you publish. Check it for personal details.
              </Text>
            )}
            {pickerPending && (
              <View>
                <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.emptySubtitle}>
                  Finish choosing a photo before publishing, or keep this draft as it is.
                </Text>
                <TouchableOpacity ref={keepCurrentPickerButton} accessibilityRole="button" style={styles.photoSettingsButton}
                  onPress={() => {
                    if (Platform.OS === "web") {
                      const control: unknown = keepCurrentPickerButton.current;
                      if (control instanceof HTMLElement && document.activeElement === control) pickerExitFocus.current = control;
                    }
                    invalidatePicker();
                    setPickerNotice({ text: photo ? "Kept your current photo." : "No photo selected. Your draft is still here." });
                  }}>
                  <Text style={styles.pickerActionBtnText}>Keep current draft</Text>
                </TouchableOpacity>
              </View>
            )}
            {needsWebHeicHint && (
              <Text accessibilityLiveRegion="polite" aria-live="polite" style={styles.emptySubtitle}>
                If this browser can’t open your photo, choose a JPEG or PNG copy or use the iPhone app.
              </Text>
            )}
            {pickerNotice && (
              <View>
                <Text accessibilityRole={pickerNotice.error ? "alert" : undefined}
                  accessibilityLiveRegion="polite"
                  {...(Platform.OS === "web" && !pickerNotice.error ? { "aria-live": "polite" as const } : {})}
                  style={pickerNotice.error ? styles.errorText : styles.emptySubtitle}>{pickerNotice.text}</Text>
                {Platform.OS !== "web" && pickerNotice.offerSettings && (
                  <TouchableOpacity accessibilityRole="button" style={styles.photoSettingsButton}
                    onPress={() => void openPickerSettings()}>
                    <Text style={styles.pickerActionBtnText}>Open app settings</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {!!formErrors.image && (
              <Text nativeID={fields.errorId("image")} style={styles.errorText}>
                <Ionicons name="alert-circle" size={12} color="#ef4444" />{" "}
                {formErrors.image}
              </Text>
            )}
          </View>

          {/* 2. Product Details */}
          <View style={styles.section}>
            {/* Title */}
            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.fieldLabel}>{TAGGED_PHOTO_COMPOSER ? "CAPTION" : "TITLE"}</Text>
                <Text style={styles.requiredTag}>*</Text>
              </View>
              <TextInput
                {...fields.input("title", TAGGED_PHOTO_COMPOSER ? "Caption" : "Post title", true,
                  TAGGED_PHOTO_COMPOSER ? PHOTO_POST_CAPTION_VISIBILITY : undefined)}
                value={title}
                {...(TAGGED_PHOTO_COMPOSER ? { multiline: true, maxLength: PHOTO_POST_CAPTION_MAX_LENGTH } : {})}
                onChangeText={(text) => {
                  setTitle(text);
                  clearError("title");
                }}
                placeholder="e.g. The lamp over my workbench"
                placeholderTextColor="#999"
                style={[
                  styles.input,
                  TAGGED_PHOTO_COMPOSER && styles.captionInput,
                  !!formErrors.title && styles.inputError,
                ]}
                editable={!submitting}
              />
              {!!formErrors.title && (
                <Text nativeID={fields.errorId("title")} style={styles.errorText}>{formErrors.title}</Text>
              )}
              {TAGGED_PHOTO_COMPOSER && (
                <Text nativeID={fields.hintId("title")} style={styles.captionHint}>{PHOTO_POST_CAPTION_VISIBILITY}</Text>
              )}
              {TAGGED_PHOTO_COMPOSER && !submitting && !needsPublishReview && suggestedPhotoCaption && !title && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Use matched product as caption"
                  style={styles.reviewButton} onPress={() => {
                    if (submitLock.current || pendingPickerAttempt.current !== null) return;
                    setTitleDraft((current) => applyPhotoCaptionLabel(current, suggestedPhotoCaption));
                    clearError("title");
                  }}>
                  <Text style={styles.reviewLink}>Use matched product as caption: {suggestedPhotoCaption}</Text>
                </TouchableOpacity>
              )}
              {TAGGED_PHOTO_COMPOSER && !submitting && !needsPublishReview && usedPhotoCaption && title === usedPhotoCaption && (
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                  if (submitLock.current || pendingPickerAttempt.current !== null) return;
                  setTitleDraft((current) => undoPhotoCaptionLabel(current, usedPhotoCaption));
                }}>
                  <Text style={styles.reviewLink}>Undo suggested caption</Text>
                </TouchableOpacity>
              )}
              {CAPTION_BACKUP_STORE && ownerId && (
                <DeviceCaptionBackup key={captionBackupRevision} owner={ownerId} caption={title} publishedId={publishedListingId} store={CAPTION_BACKUP_STORE}
                  disabled={submitting || needsPublishReview}
                  onRestore={(restored) => {
                    if (currentOwnerId.current === ownerId && !submitLock.current && !uncertainOwnerRef.current) {
                      setTitle((current) => current.trim() ? current : restored);
                      clearError("title");
                    }
                  }} />
              )}
            </View>

            {PHOTO_POST_CAPTION_ENABLED && !TAGGED_PHOTO_COMPOSER && (
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.fieldLabel}>ABOUT THIS PHOTO</Text>
                  <Text style={styles.optionalTag}>Optional</Text>
                </View>
                <Text style={styles.captionHint}>Tell people how you use it or what you like about it.</Text>
                <Text nativeID={fields.hintId("caption")} style={styles.captionHint}>{PHOTO_POST_CAPTION_VISIBILITY}</Text>
                <TextInput {...fields.input("caption", "Photo caption", false, PHOTO_POST_CAPTION_VISIBILITY)} value={caption}
                  placeholder="What’s the story behind this photo?" multiline maxLength={PHOTO_POST_CAPTION_MAX_LENGTH}
                  onChangeText={(value) => { setCaption(value); clearError("caption"); }}
                  editable={!submitting} style={[styles.input, styles.captionInput, formErrors.caption && styles.inputError]} />
                {formErrors.caption ? <Text nativeID={fields.errorId("caption")} style={styles.errorText}>{formErrors.caption}</Text> : null}
              </View>
            )}
            {TAGGED_PHOTO_COMPOSER && (
              <>
                <Text style={styles.postDivider}>Your post is the photo and caption above.</Text>
                {photo && ownerId && !needsPublishReview && (
                  <TouchableOpacity ref={previewLaunch} style={styles.reviewButton} accessibilityRole="button"
                    accessibilityHint="Shows only the photo and caption. Does not publish."
                    disabled={submitting || pickerPending}
                    onPress={() => {
                      if (submitLock.current || pendingPickerAttempt.current !== null || currentOwnerId.current !== ownerId) return;
                      Keyboard.dismiss();
                      setDraftPreview({ photo, ownerId, caption: title.trim() });
                    }}>
                    <Text style={styles.reviewLink}>Preview post</Text>
                  </TouchableOpacity>
                )}
                {photo && canChooseBarcodeLabelPhoto() && !taggedProduct && !needsPublishReview && (
                  <View>
                    <TouchableOpacity style={styles.reviewButton} accessibilityRole="button"
                      accessibilityHint="Uses a separate image only to read a barcode. It won’t be posted."
                      disabled={submitting || pickerPending}
                      onPress={() => void pickListingPhoto("library", { mode: "barcode-label" })}>
                      <Text style={styles.reviewLink}>{currentBarcodeLabel ? "Change barcode photo" : "Choose a separate barcode photo"}</Text>
                    </TouchableOpacity>
                    {currentBarcodeLabel && (
                      <>
                        <Text accessibilityLiveRegion="polite" style={styles.captionHint}>
                          Use the suggestion control below to check the barcode. This separate photo won’t be shared.
                        </Text>
                        <TouchableOpacity style={styles.reviewButton} accessibilityRole="button"
                          disabled={submitting || pickerPending} onPress={() => setBarcodeLabel(null)}>
                          <Text style={styles.reviewLink}>Use post photo for barcode</Text>
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                )}
                {LOCAL_WEB_LABEL_PILOT && photo && !needsPublishReview && !brand.trim() && !taggedBrand && !taggedProduct &&
                  (!selectedCategory || selectedCategory === FOOD_DRINK_DEPARTMENT || selectedCategory === "electronics") && (
                    <LocalWebLabelReview postPhoto={photo} disabled={submitting || pickerPending} selectedCategory={selectedCategory}
                      onApply={({ brand: nextBrand, product: nextProduct }) => {
                        if (submitLock.current || !uploadFocused.current || pendingPickerAttempt.current !== null ||
                            currentOwnerId.current !== ownerId || brand.trim() || taggedBrand || taggedProduct ||
                            (selectedCategory && selectedCategory !== nextProduct.category)) return;
                        setBrand(nextBrand.name);
                        setTaggedBrand(nextBrand);
                        setTaggedProduct(nextProduct);
                        setStarterUpgrade(null);
                        offerCatalogCaption("", null);
                        clearError("category");
                      }} />
                  )}
                <TaggedUploadFields brand={brand} selectedBrand={taggedBrand} selectedProduct={taggedProduct}
                  barcodePhoto={pickerPending ? null : currentBarcodeLabel ?? photo} captionForTag={title} offerStarterCatalogReview disabled={submitting}
                  onBrandText={(value) => {
                    setBrand(value);
                    setTaggedBrand(null);
                    setTaggedProduct(null);
                    setStarterUpgrade(null);
                    offerCatalogCaption("", null);
                  }}
                  onBrand={(choice) => {
                    setBrand(choice.name);
                    setTaggedBrand(choice);
                    setTaggedProduct(null);
                    setStarterUpgrade(null);
                    offerCatalogCaption("", null);
                  }}
                  onMatchedCatalogPick={(nextBrand, nextProduct) => {
                    setBrand(nextBrand.name);
                    setTaggedBrand(nextBrand);
                    setTaggedProduct(nextProduct);
                    setStarterUpgrade(null);
                    offerCatalogCaption(nextBrand.name, nextProduct);
                    clearError("category");
                  }}
                  onProduct={(choice, photoDerived, previousStarter) => {
                    // A catalog department controls the linked product, but
                    // does not overwrite the creator's manual fallback choice.
                    setTaggedProduct(choice);
                    setStarterUpgrade(choice?.id && previousStarter && !previousStarter.id
                      ? { productId: choice.id, starter: previousStarter } : null);
                    offerCatalogCaption(taggedBrand?.name ?? "", photoDerived ? choice : null);
                    clearError("category");
                  }} />
              </>
            )}
            {/* Category */}
            {TAGGED_PHOTO_COMPOSER && taggedProduct?.category ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>CATEGORY</Text>
                <Text accessibilityLiveRegion="polite" style={styles.captionHint}>
                  {CATEGORIES.find((item) => item.id === taggedProduct.category)?.name} · Filled from the product
                </Text>
              </View>
            ) : <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.fieldLabel}>CATEGORY</Text>
                {TAGGED_PHOTO_COMPOSER ? <Text style={styles.optionalTag}>Optional</Text> : <Text style={styles.requiredTag}>* Required</Text>}
              </View>
              <Text style={styles.captionHint}>Choose where this photo fits so others can find it.</Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.categoryChips}
              >
                {CATEGORIES.map((cat, index) => {
                  const isSelected = selectedCategory === cat.id;
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Category: ${cat.name}`}
                      {...(!selectedCategory && index === 0 ? {
                        nativeID: fields.controlId("category"),
                        ...fields.describe("category"),
                      } : {})}
                      accessibilityState={{ selected: isSelected, disabled: submitting }}
                      aria-pressed={isSelected}
                      style={[
                        styles.categoryChip,
                        isSelected && styles.categoryChipSelected,
                      ]}
                      onPress={() => {
                        setSelectedCategory(cat.id);
                        clearError("category");
                      }}
                      disabled={submitting}
                    >
                      <Text
                        style={[
                          styles.categoryChipText,
                          isSelected && styles.categoryChipTextSelected,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  accessibilityRole="button" accessibilityLabel="Category: Other"
                  accessibilityState={{ selected: selectedCategory === "other", disabled: submitting }}
                  aria-pressed={selectedCategory === "other"}
                  style={[
                    styles.categoryChip,
                    selectedCategory === "other" && styles.categoryChipSelected,
                  ]}
                  onPress={() => {
                    setSelectedCategory("other");
                    clearError("category");
                  }}
                  disabled={submitting}
                >
                  <Text
                    style={[
                      styles.categoryChipText,
                      selectedCategory === "other" &&
                        styles.categoryChipTextSelected,
                    ]}
                  >
                    Other...
                  </Text>
                </TouchableOpacity>
              </ScrollView>

              {selectedCategory === "other" && (
                <View style={{ marginTop: 8 }}>
                  <TextInput
                    {...fields.input("category", "Custom category", true)}
                    value={customCategory}
                    onChangeText={(text) => {
                      setCustomCategory(text);
                      clearError("category");
                    }}
                    placeholder="Enter custom category name..."
                    placeholderTextColor="#999"
                    style={[
                      styles.input,
                      !!formErrors.category && styles.inputError,
                    ]}
                    editable={!submitting}
                  />
                </View>
              )}

              {!!formErrors.category && (
                <Text nativeID={fields.errorId("category")} style={styles.errorText}>{formErrors.category}</Text>
              )}
            </View>}

            {TAGGED_PHOTO_COMPOSER ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>OPTIONAL SOURCE LINK</Text>
                <Text nativeID={fields.hintId("url")} style={styles.captionHint}>
                  Optional. Only add a link if it helps someone find the item.
                </Text>
                <TextInput ref={sourceLinkInput}
                  {...fields.input("url", "Where to find it (optional link)", false, "You can post without this link.")} value={url}
                  placeholder="https://example.com/item" placeholderTextColor="#666"
                  onChangeText={updateOptionalSource}
                  autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!submitting}
                  style={[styles.input, !!formErrors.url && styles.inputError]} />
                {!!formErrors.url && (
                  <Text nativeID={fields.errorId("url")} accessibilityRole="alert" style={styles.errorText}>{formErrors.url}</Text>
                )}
                {!!url.trim() && (
                  <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                    disabled={submitting} accessibilityState={{ disabled: submitting }}
                    accessibilityHint="Keeps your photo, caption, and product details. Does not publish."
                    onPress={(event) => {
                      if (submitLock.current) return;
                      const target = event.target;
                      if (Platform.OS === "web" && target instanceof HTMLElement &&
                          target.closest('[role="button"]') === document.activeElement) {
                        sourceLinkInput.current?.focus();
                      }
                      updateOptionalSource("");
                    }}>
                    <Text style={styles.reviewLink}>Remove source link</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : <>
            <View style={styles.fieldGroup}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="More details (optional)"
                accessibilityState={{ expanded: detailsExpanded, disabled: submitting }}
                {...(Platform.OS === "web" ? { "aria-controls": detailsId, "aria-expanded": detailsExpanded } : {})}
                style={styles.detailsToggle}
                onPress={() => setDetailsExpanded((expanded) => !expanded)}
                disabled={submitting}
              >
                <Text style={styles.fieldLabel}>More details (optional)</Text>
                <Ionicons name={detailsExpanded ? "chevron-up" : "chevron-down"} size={16} color="#555" />
              </TouchableOpacity>
              {!detailsExpanded && (
                <Text style={styles.captionHint}>
                  {hasOptionalDetails ? "Optional details are kept in your draft." : "Add a brand, price, or link only if useful."}
                </Text>
              )}
            </View>

            <View nativeID={detailsId}>
              {detailsExpanded && <>
                {/* Brand */}
                <View style={styles.fieldGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.fieldLabel}>BRAND</Text>
                    <Text style={styles.optionalTag}>Optional</Text>
                  </View>
                  <TextInput
                    {...fields.input("brand", "Brand")}
                    value={brand}
                    onChangeText={(text) => {
                      setBrand(text);
                      clearError("brand");
                    }}
                    placeholder="Add a brand if you know it"
                    placeholderTextColor="#999"
                    style={[
                      styles.input,
                      !!formErrors.brand && styles.inputError,
                    ]}
                    editable={!submitting}
                  />
                  {/* Brand Suggestion Chips */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.suggestionChips}
                  >
                    {POPULAR_BRANDS.map((item) => (
                      <TouchableOpacity
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={`Brand suggestion: ${item}`}
                        accessibilityState={{ selected: brand.trim().toLowerCase() === item.toLowerCase(), disabled: submitting }}
                        aria-pressed={brand.trim().toLowerCase() === item.toLowerCase()}
                        style={[
                          styles.suggestionChip,
                          brand.trim().toLowerCase() === item.toLowerCase() &&
                            styles.suggestionChipActive,
                        ]}
                        onPress={() => {
                          setBrand(item);
                          clearError("brand");
                        }}
                        disabled={submitting}
                      >
                        <Text
                          style={[
                            styles.suggestionChipText,
                            brand.trim().toLowerCase() === item.toLowerCase() &&
                              styles.suggestionChipTextActive,
                          ]}
                        >
                          {item}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  {!!formErrors.brand && (
                    <Text nativeID={fields.errorId("brand")} style={styles.errorText}>{formErrors.brand}</Text>
                  )}
                </View>

                {/* Price & Product URL Row */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>PRICE (USD)</Text>
                  <View
                    style={[
                      styles.priceInputWrapper,
                      !!formErrors.price && styles.inputError,
                    ]}
                  >
                    <View style={styles.pricePrefix}>
                      <Text style={styles.pricePrefixText}>$</Text>
                    </View>
                    <TextInput
                      {...fields.input("price", "Price (USD)")}
                      value={price}
                      onChangeText={(text) => {
                        setPrice(text);
                        clearError("price");
                      }}
                      placeholder="98"
                      placeholderTextColor="#999"
                      keyboardType="numeric"
                      style={styles.priceInput}
                      editable={!submitting}
                    />
                  </View>
                  {!!formErrors.price && (
                    <Text nativeID={fields.errorId("price")} style={styles.errorText}>{formErrors.price}</Text>
                  )}
                </View>

                {/* URL */}
                <View style={styles.fieldGroup}>
                  <View style={styles.labelRow}>
                    <Text style={styles.fieldLabel}>WHERE TO FIND IT</Text>
                    <Text style={styles.optionalTag}>Optional</Text>
                  </View>
                  <Text style={styles.captionHint}>Only add a link if it helps someone find the same thing.</Text>
                  <View
                    style={[
                      styles.urlInputWrapper,
                      !!formErrors.url && styles.inputError,
                    ]}
                  >
                    <Ionicons
                      name="link-outline"
                      size={18}
                      color="#888"
                      style={{ marginLeft: 12 }}
                    />
                    <TextInput
                      {...fields.input("url", "Where to find it (optional link)")}
                      value={url}
                      onChangeText={(text) => {
                        setUrl(text);
                        clearError("url");
                      }}
                      placeholder="https://example.com/item"
                      placeholderTextColor="#999"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
                      style={styles.urlInput}
                      editable={!submitting}
                    />
                  </View>
                  {!!formErrors.url && (
                    <Text nativeID={fields.errorId("url")} style={styles.errorText}>{formErrors.url}</Text>
                  )}
                </View>
                <View style={styles.fieldGroup}>
                  <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel="Look for a catalog match"
                    accessibilityState={{ checked: requestCatalogMatch, disabled: submitting }}
                    aria-checked={requestCatalogMatch} disabled={submitting} style={styles.catalogChoice}
                    onPress={() => setRequestCatalogMatch((value) => !value)}>
                    <Ionicons accessible={false} name={requestCatalogMatch ? "checkbox-outline" : "square-outline"}
                      size={20} color="#111" />
                    <Text style={styles.fieldLabel}>Look for a catalog match</Text>
                  </TouchableOpacity>
                  <Text style={styles.captionHint}>Optional. A photo can be shared without matching anything.</Text>
                </View>
              </>}
            </View>
            </>}
          </View>

          {preparedCopy?.copy === photo && !submitting && !needsPublishReview && !pickerPending ? (
            <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={restoreOriginalPhoto}>
              <Text style={styles.reviewLink}>Use original photo</Text>
            </TouchableOpacity>
          ) : null}
          {submitError ? (
            <View>
              <Text accessibilityRole="alert" style={styles.publishError}>{submitError}</Text>
              {photoFailureHint ? <Text accessibilityLiveRegion="polite" style={styles.captionHint}>{photoFailureHint}</Text> : null}
              {shownStorageDetails && (
                <View>
                  <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                    accessibilityState={{ expanded: shownStorageDetails.expanded }}
                    onPress={() => setStorageDetails((current) => current === shownStorageDetails
                      ? { ...current, expanded: !current.expanded, copyState: undefined } : current)}>
                    <Text style={styles.reviewLink}>{shownStorageDetails.expanded
                      ? "Hide upload details" : "Show upload details"}</Text>
                  </TouchableOpacity>
                  {uploadDetailsText && (
                    <>
                      <Text selectable testID="staging-storage-diagnostic" style={styles.captionHint}>{uploadDetailsText}</Text>
                      {Platform.OS === "web" && (
                        <>
                          <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                            accessibilityHint="Copies only the Staging upload status and time, not your draft."
                            disabled={shownStorageDetails.copyState === "copying"} onPress={() => void copyStorageDetails()}>
                            <Text style={styles.reviewLink}>Copy upload details</Text>
                          </TouchableOpacity>
                          {shownStorageDetails.copyState && shownStorageDetails.copyState !== "copying" && (
                            <Text accessibilityLiveRegion="polite" style={styles.captionHint}>
                              {shownStorageDetails.copyState === "copied" ? "Upload details copied. Nothing was sent."
                                : "Couldn’t copy automatically. Select the upload details above to copy them."}
                            </Text>
                          )}
                        </>
                      )}
                    </>
                  )}
                </View>
              )}
              {canRemoveUnavailableTag && !submitting && !needsPublishReview && !pickerPending && (
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  accessibilityHint="Keeps the photo, caption and source link. Does not publish."
                  onPress={() => {
                    if (!canRemoveUnavailableTag || submitLock.current) return;
                    setTaggedProduct(recoverStarter ?? null);
                    setStarterUpgrade(null);
                    setUnavailableTag(null);
                    setPhotoCaptionOffer(null);
                    setSubmitError(null);
                    setPickerNotice({ text: recoverStarter
                      ? "Starter category kept. Nothing was posted."
                      : "Tag removed from the draft. Nothing was posted." });
                  }}>
                  <Text style={styles.reviewLink}>{recoverStarter ? "Keep starter category without the tag" : "Remove unavailable product tag"}</Text>
                </TouchableOpacity>
              )}

              {canPrepareSizeCopy && !needsPublishReview && !submitting ? (
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  disabled={pickerPending} accessibilityState={{ disabled: pickerPending }}
                  accessibilityHint="Makes a local copy without uploading or changing your caption"
                  onPress={() => void prepareSizeCopy()}>
                  <Text style={styles.reviewLink}>Make a smaller JPEG copy</Text>
                </TouchableOpacity>
              ) : null}
              {photoFailed && ownerId && !needsPublishReview && !submitting ? (
                <TouchableOpacity ref={errorRepickButton} accessibilityRole="button" style={styles.reviewButton}
                  accessibilityHint="Opens your photo library. Keeps your caption and does not publish."
                  disabled={pickerPending} accessibilityState={{ disabled: pickerPending }}
                  onPress={() => {
                    const control: unknown = errorRepickButton.current;
                    const from = Platform.OS === "web" && control instanceof HTMLElement &&
                      document.activeElement === control ? control : undefined;
                    void pickListingPhoto("library", { recoveryFocusFrom: from });
                  }}>
                  <Text style={styles.reviewLink}>Choose a different photo</Text>
                </TouchableOpacity>
              ) : null}
              {photoFailed && ledgerEntry && !submitting ? (
                <TouchableOpacity ref={feedbackButton} accessibilityRole="button" style={styles.reviewButton}
                  accessibilityHint="Opens a blank private feedback form. Your draft is not included."
                  onPress={() => ledgerEntry.open(feedbackButton.current)}>
                  <Text style={styles.reviewLink}>Report upload problem privately</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          {!submitting && (hasListingDraft || needsPublishReview || confirmDraftDiscard) && (
            <View style={styles.reviewBox}>
              {needsPublishReview && ownerId && (<>
                {publishReview?.restored && <Text accessibilityRole="alert" style={styles.reviewHint}>
                  {RESTORED_PUBLISH_NOTICE}
                </Text>}
                <TouchableOpacity ref={reviewButton} accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                  router.push(`/seller/${encodeURIComponent(ownerId)}`);
                }}>
                  <Text style={styles.reviewLink}>Check my posts</Text>
                </TouchableOpacity>
                {receiptReview?.state !== "found" && (
                  <>
                    <Text style={styles.reviewHint}>
                      If the post is there, don’t publish it again. If it’s missing, the first attempt still might go through.
                    </Text>
                    {publishReview?.canFind && (
                      <TouchableOpacity ref={receiptFindControl} accessibilityRole="button" accessibilityLabel="Find this post"
                        disabled={receiptReview?.state === "checking"}
                        accessibilityState={{ busy: receiptReview?.state === "checking", disabled: receiptReview?.state === "checking" }}
                        style={styles.reviewButton} onPress={() => void checkEarlierPost()}>
                        <Text style={styles.reviewLink}>
                          {receiptReview?.state === "checking" ? "Checking…" : "Find this post"}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {receiptReview?.state === "missing" && (
                      <Text accessibilityLiveRegion="polite" style={styles.reviewHint}>
                        Still unconfirmed. Not finding it does not mean it wasn’t published.
                      </Text>
                    )}
                    {receiptReview?.state === "failed" && (
                      <Text accessibilityRole="alert" style={styles.reviewHint}>Couldn’t check this post. Your draft is still here.</Text>
                    )}
                    {confirmPublishRetry ? (
                      <View style={styles.discardReview}>
                        <Text accessibilityRole="header" style={styles.reviewTitle}>Allow publishing again?</Text>
                        <Text style={styles.reviewHint}>
                          {UNLOCK_PUBLISH_NOTICE}
                        </Text>
                        <TouchableOpacity ref={keepPublishLockedControl} accessibilityRole="button" style={styles.reviewButton}
                          onPress={() => {
                            retryFocusTarget.current = "prompt";
                            setConfirmPublishRetry(false);
                          }}>
                          <Text style={styles.reviewLink}>Keep publishing locked</Text>
                        </TouchableOpacity>
                        <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                          if (!uploadFocused.current || activeReceiptRead.current || !needsPublishReview) return;
                          retryFocusTarget.current = "publish";
                          clearPublishReview();
                          setSubmitError(null);
                          setConfirmDraftDiscard(false);
                        }}>
                          <Text style={styles.reviewLink}>Unlock Publish</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity ref={retryPromptControl} accessibilityRole="button" style={styles.reviewButton}
                        disabled={receiptReview?.state === "checking"} onPress={() => {
                          if (!uploadFocused.current || activeReceiptRead.current) return;
                          setConfirmDraftDiscard(false);
                          retryFocusTarget.current = "keep";
                          setConfirmPublishRetry(true);
                        }}>
                        <Text style={styles.reviewLink}>Allow another publish attempt</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
                {receiptReview?.state === "found" && (
                  <>
                    <Text accessibilityLiveRegion="polite" style={styles.reviewHint}>
                      Found your earlier post. Nothing was posted again.
                    </Text>
                    <Text style={styles.reviewHint}>
                      {receiptReview.privateStagingPhoto ? PRIVATE_STAGING_RECEIPT : "This doesn’t confirm who can see the photo."}
                    </Text>
                    <TouchableOpacity ref={receiptViewControl} accessibilityRole="button" style={styles.reviewButton} onPress={async () => {
                      const attempt = uncertainPhoto.current;
                      if (!attempt || openingRecoveredPost.current) return;
                      openingRecoveredPost.current = true;
                      try {
                        await refresh().catch(() => {});
                        if (uncertainPhoto.current === attempt && currentOwnerId.current === attempt.ownerId &&
                            uploadFocused.current) router.push(`/${encodeURIComponent(receiptReview.id)}`);
                      } finally {
                        openingRecoveredPost.current = false;
                      }
                    }}>
                      <Text style={styles.reviewLink}>View earlier post</Text>
                    </TouchableOpacity>
                  </>
                )}
              </>)}
              {confirmDraftDiscard ? (
                <View style={needsPublishReview ? styles.discardReview : styles.discardConfirmation}>
                  <Text accessibilityRole="header" style={styles.reviewTitle}>
                    {recoveredEarlierPost ? "Start a new photo draft?" : "Discard the draft on this device?"}
                  </Text>
                  <Text accessibilityLiveRegion="polite" style={styles.reviewHint}>
                    {recoveredEarlierPost
                      ? "This clears the draft on this device. Your earlier post stays as it is."
                      : needsPublishReview
                        ? "This clears the draft and selected photo. It won’t delete a post that was already published."
                        : "This clears the text and any selected photo without publishing anything."}
                  </Text>
                  <TouchableOpacity ref={keepDraftButton} accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                    nextDraftFocus.current = "discard";
                    setConfirmDraftDiscard(false);
                  }}>
                    <Text style={styles.reviewLink}>Keep this draft</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                    clearPublishReview();
                    setSubmitError(null);
                    nextDraftFocus.current = "photo";
                    resetListingDraft();
                    if (recoveredEarlierPost) {
                      if (CAPTION_BACKUP_STORE && ownerId && currentOwnerId.current === ownerId) {
                        // The store serializes this comparison with its next read.
                        // Preserve a different local caption saved by this owner.
                        void CAPTION_BACKUP_STORE.clearIfPublished(ownerId, title).catch(() => {});
                        setCaptionBackupRevision((revision) => revision + 1);
                      }
                      // The write may have committed before confirmation arrived.
                      // Refresh the existing catalog without delaying this draft.
                      void refresh().catch(() => {});
                    }
                  }}>
                    <Text style={styles.discardLink}>{recoveredEarlierPost ? "Start new draft" : "Discard draft"}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity ref={discardButton} accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                  setConfirmPublishRetry(false);
                  nextDraftFocus.current = "keep";
                  setConfirmDraftDiscard(true);
                }}>
                  <Text style={styles.reviewLink}>{recoveredEarlierPost ? "Start another post" : "Discard this local draft"}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {submitSuccess ? (
            <View style={styles.publishSuccess}>
              <Text accessibilityLiveRegion="polite" style={styles.publishSuccessText}>{submitSuccess.message}</Text>
              <Text accessibilityLiveRegion="polite" style={styles.reviewHint}>
                {submitSuccess.review === "unconfirmed"
                  ? "Couldn’t confirm photo review. Your post is saved. You don’t need to publish again."
                  : submitSuccess.receipt && !submitSuccess.review
                    ? "Checking photo review…"
                    : "Photo visibility can change after review."}
              </Text>
              {submitSuccess.privateStagingPhoto && (
                <Text style={styles.reviewHint}>
                  {PRIVATE_STAGING_RECEIPT}
                </Text>
              )}
              {publishedListingId && (
                <TouchableOpacity nativeID={receiptActionId} accessibilityRole="button" style={styles.reviewButton}
                  onPress={(event) => {
                    rememberReceiptFocus(event.target, receiptActionId);
                    router.push(`/${encodeURIComponent(publishedListingId)}`);
                  }}>
                  <Text style={styles.publishSuccessText}>View your post</Text>
                </TouchableOpacity>
              )}
              {!!ownerId && (
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  onPress={() => router.push(`/seller/${encodeURIComponent(ownerId)}`)}>
                  <Text style={styles.publishSuccessText}>View my posts</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={() => router.navigate("/(tabs)")}>
                <Text style={styles.publishSuccessText}>View feed</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Submit Button */}
          <View style={styles.submitSection}>
            {catalogSuggestion && (
              <View style={styles.reviewBox}>
                <Text ref={catalogReviewHeading} accessibilityRole="header"
                  {...(Platform.OS === "web" ? { tabIndex: -1 as const } : {})}
                  style={styles.reviewTitle}>Possible catalog match</Text>
                <Text style={styles.submitHelperNote}>{catalogSuggestion.productName}
                  {catalogSuggestion.variantName ? " · " + catalogSuggestion.variantName : ""}</Text>
                <Text style={styles.submitHelperNote}>Use this match if it describes your item, or publish without linking it.</Text>
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  onPress={() => closeCatalogReview("accept")}>
                  <Text style={styles.reviewLink}>Publish with this match</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  onPress={() => closeCatalogReview("skip")}>
                  <Text style={styles.reviewLink}>Publish without a match</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton} onPress={() => {
                  restorePublishFocus.current = true;
                  closeCatalogReview("edit");
                }}>
                  <Text style={styles.reviewLink}>Back to draft</Text>
                </TouchableOpacity>
              </View>
            )}
            <View style={submitting ? styles.submitProgressGroup : undefined}>
              <View testID="studio-publish-progress" accessibilityLiveRegion="polite"
                {...(Platform.OS === "web" ? { "aria-live": "polite" as const } : {})}>
                {submitting && submitStatus ? <Text style={styles.submitProgressText}>{submitStatus}</Text> : null}
                {restoringPublishReview ? <Text style={styles.submitProgressText}>Checking for an earlier publish…</Text> : null}
                {publishReviewStoreFailed && <Text style={styles.reviewHint}>
                  Couldn’t check or save the publish reminder on this device. If you tried recently, check your posts before trying again.
                </Text>}
              </View>
              {publishReviewStoreFailed && ownerId && !needsPublishReview && (
                <TouchableOpacity accessibilityRole="button" style={styles.reviewButton}
                  onPress={() => router.push(`/seller/${encodeURIComponent(ownerId)}`)}>
                  <Text style={styles.reviewLink}>Check my posts</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Publish to Feed"
                ref={publishControl}
                accessibilityState={{ busy: submitting, disabled: submitting || !session || needsPublishReview || pickerPending || restoringPublishReview }}
                onPress={onSubmit}
                disabled={submitting || !session || needsPublishReview || pickerPending || restoringPublishReview}
                style={[
                  styles.submitButton,
                  (!session || submitting || needsPublishReview || pickerPending || restoringPublishReview) && styles.submitButtonDisabled,
                ]}
                activeOpacity={0.85}
              >
                {submitting ? (
                  <View style={styles.submitLoadingRow}>
                    <ActivityIndicator size="small" color="#fff" />
                    <Text style={styles.submitButtonText}>
                      Posting…
                    </Text>
                  </View>
                ) : (
                  <View style={styles.submitContentRow}>
                    <Ionicons name="sparkles-outline" size={18} color="#fff" />
                    <Text style={styles.submitButtonText}>Publish to Feed</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {!session && (
              <Text style={styles.submitHelperNote}>
                Sign in to share your photo.
              </Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  postDivider: {
    borderTopWidth: 1,
    borderTopColor: "#939F95",
    paddingTop: 12,
    marginBottom: 16,
    color: "#394B3D",
    fontSize: 14,
    fontWeight: "600",
  },
  captionHint: { fontSize: 13, lineHeight: 19, color: "#52525b" },
  captionInput: { minHeight: 88, textAlignVertical: "top" },
  reviewBox: { borderRadius: 8, padding: 12, gap: 10, backgroundColor: "#f7f7f7" },
  reviewButton: { minHeight: 44, justifyContent: "center", alignSelf: "stretch", paddingVertical: 6 },
  reviewLink: { color: "#0b4ea2", fontWeight: "700" },
  reviewTitle: { color: "#111827", fontSize: 16, fontWeight: "700" },
  discardConfirmation: { gap: 6 },
  discardReview: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#d1d5db", paddingTop: 10, gap: 6 },
  discardLink: { color: "#b00020", fontWeight: "700" },
  reviewHint: { color: "#4b5563", lineHeight: 20 },
  publishError: { color: "#b00020", marginVertical: 8, lineHeight: 21 },
  publishSuccess: { backgroundColor: "#eaf7ee", borderRadius: 8, padding: 12, gap: 6, marginVertical: 8 },
  publishSuccessText: { color: "#07552a", fontWeight: "600" },
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff",
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 48,
    gap: 22,
  },
  header: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.5,
    color: "#666666",
    textTransform: "uppercase",
  },
  title: {
    fontSize: 26,
    fontWeight: "900",
    color: "#111111",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    color: "#666666",
    marginBottom: 8,
  },
  authBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#f0fdf4",
    borderColor: "#bbf7d0",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  authBadgeText: {
    fontSize: 12,
    color: "#166534",
    fontWeight: "600",
  },
  signInBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  signInBannerText: {
    fontSize: 13,
    color: "#991b1b",
    fontWeight: "600",
  },
  section: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1,
    color: "#333333",
  },
  requiredTag: {
    fontSize: 11,
    color: "#ef4444",
    fontWeight: "600",
  },
  optionalTag: {
    fontSize: 11,
    color: "#888888",
    fontWeight: "500",
  },
  previewContainer: {
    position: "relative",
    width: "100%",
    aspectRatio: 4 / 5,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#f5f5f5",
    borderWidth: 1,
    borderColor: "#e5e5e5",
  },
  previewImage: {
    width: "100%",
    height: "100%",
  },
  previewOverlay: {
    position: "absolute",
    bottom: 14,
    left: 14,
    right: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  overlayButton: {
    minHeight: 44,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "rgba(0,0,0,0.75)",
    paddingVertical: 10,
    borderRadius: 10,
  },
  overlayButtonDanger: {
    backgroundColor: "rgba(185, 28, 28, 0.85)",
  },
  overlayButtonText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 13,
  },
  readyBadge: {
    position: "absolute",
    top: 14,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 20,
  },
  readyBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#166534",
  },
  emptyImageContainer: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fafafa",
    gap: 8,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  emptySubtitle: {
    fontSize: 13,
    color: "#6b7280",
    textAlign: "center",
    marginBottom: 8,
  },
  photoSettingsButton: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center", paddingHorizontal: 8 },
  pickerActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  pickerActionBtn: {
    minHeight: 44,
    justifyContent: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#111827",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  pickerActionBtnOutline: {
    backgroundColor: "#f9fafb",
    borderColor: "#d1d5db",
  },
  pickerActionBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
  },
  containerError: {
    borderColor: "#ef4444",
    backgroundColor: "#fef2f2",
  },
  detailsToggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e4e4e7",
  },
  catalogChoice: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, alignSelf: "flex-start" },
  fieldGroup: {
    gap: 6,
  },
  labelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    color: "#4b5563",
  },
  input: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#111827",
  },
  inputError: {
    borderColor: "#ef4444",
    backgroundColor: "#fef2f2",
  },
  errorText: {
    fontSize: 12,
    color: "#ef4444",
    fontWeight: "600",
    marginTop: 2,
  },
  suggestionChips: {
    gap: 6,
    paddingVertical: 4,
  },
  suggestionChip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  suggestionChipActive: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  suggestionChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#4b5563",
  },
  suggestionChipTextActive: {
    color: "#ffffff",
  },
  categoryChips: {
    gap: 8,
    paddingVertical: 4,
  },
  categoryChip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  categoryChipSelected: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
  },
  categoryChipTextSelected: {
    color: "#ffffff",
    fontWeight: "700",
  },
  priceInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#f9fafb",
    borderRadius: 12,
    overflow: "hidden",
  },
  pricePrefix: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#f3f4f6",
    borderRightWidth: 1,
    borderRightColor: "#e5e7eb",
  },
  pricePrefixText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#374151",
  },
  priceInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#111827",
  },
  urlInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#f9fafb",
    borderRadius: 12,
  },
  urlInput: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 12,
    fontSize: 15,
    color: "#111827",
  },
  submitSection: {
    marginTop: 6,
    gap: 8,
  },
  submitProgressGroup: { gap: 6 },
  submitProgressText: { color: "#374151", fontSize: 14, lineHeight: 20, textAlign: "center" },
  submitButton: {
    backgroundColor: "#111827",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  submitButtonDisabled: {
    backgroundColor: "#9ca3af",
    shadowOpacity: 0,
    elevation: 0,
  },
  submitContentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  submitLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  submitButtonText: {
    color: "#ffffff",
    fontWeight: "800",
    fontSize: 16,
    letterSpacing: 0.2,
  },
  submitHelperNote: {
    fontSize: 12,
    color: "#6b7280",
    textAlign: "center",
  },
});
