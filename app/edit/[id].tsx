import { PHOTO_POST_CAPTION_ENABLED, PHOTO_POST_CAPTION_MAX_LENGTH, PHOTO_POST_CAPTION_VISIBILITY } from "../../lib/photoPostCaption";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from "expo-router";
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  type GestureResponderEvent,
  BackHandler,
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
import { StagingListingPhotoReplacement } from "../../components/StagingListingPhotoReplacement";
import { useAuth } from "../../hooks/AuthContext";
import { useListingFieldErrors } from "../../hooks/useListingFieldErrors";
import { useProducts, type Product } from "../../hooks/ProductsContext";
import { listingInsertLostCatalogTag, ownsListing, prepareListingEdit, UNASSIGNED_PHOTO_CATEGORY } from "../../lib/listingDraft";
import { TAGGED_PHOTO_COMPOSER } from "../../lib/uploadCatalog";
import { draftExitDecision } from "../../lib/draftExit";
import { changedTagBrand, listingCatalogTagKey, listingTagAttachment, listingTagRemoval, type CatalogTagChoice } from "../../lib/listingCatalogTag";
import { EditPostTagPicker } from "../../components/EditPostTagPicker";

type EditValues = { title: string; caption: string; brand: string; price: string; category: string; url: string };
const allFields = [
  { name: "title", placeholder: TAGGED_PHOTO_COMPOSER ? "Caption" : "Title" },
  { name: "caption", placeholder: TAGGED_PHOTO_COMPOSER ? "Photo story (optional)" : "Photo caption (optional)" },
  { name: "brand", placeholder: "Brand (optional)" },
  { name: "price", placeholder: "Price (optional)" },
  { name: "category", placeholder: TAGGED_PHOTO_COMPOSER ? "Category (optional)" : "Category" },
  { name: "url", placeholder: "Where to find it (optional link)" },
] as const;
const fields = allFields.filter(({ name }) => (name !== "caption" || PHOTO_POST_CAPTION_ENABLED) &&
  (name !== "price" || !TAGGED_PHOTO_COMPOSER));

const optionalKeys = TAGGED_PHOTO_COMPOSER ? ["brand", "url"] as const : ["brand", "price", "url"] as const;
const optionalFields = new Set<string>(optionalKeys);
type OptionalDetails = Pick<EditValues, typeof optionalKeys[number]>;
const mainFields = fields.filter(({ name }) => !optionalFields.has(name));
const detailFields = fields.filter(({ name }) => optionalFields.has(name));

const SOURCE_LINK_HINT = "Leave this blank if there’s no useful link to the same thing.";

type ListingCheck = "verified" | "loading" | "error";

function EditOwnedListing({ product, onFinish, onRefresh, listingCheck }: {
  product: Product;
  onFinish: () => void;
  onRefresh: () => Promise<void>;
  listingCheck: ListingCheck;
}) {
  const { updateProduct } = useProducts();
  const navigation = useNavigation();
  // Remount on a listing or owner change, not on a feed refresh for this row.
  const [edits, setEdits] = useState<Partial<EditValues>>({});
  const current: EditValues = {
    title: product.title ?? "",
    caption: product.caption ?? "",
    brand: product.brand ?? "",
    price: product.price == null ? "" : String(product.price),
    category: TAGGED_PHOTO_COMPOSER && product.category === UNASSIGNED_PHOTO_CATEGORY
      ? "" : product.category ?? "",
    url: product.url ?? "",
  };
  const [pickingTag, setPickingTag] = useState(false);
  const [tagChoice, setTagChoice] = useState<CatalogTagChoice | null>(null);
  const tagAttachment = listingTagAttachment(product, TAGGED_PHOTO_COMPOSER ? tagChoice : null);
  const choicePending = tagChoice && tagAttachment.state === "attach" ? tagChoice : null;
  const draft = {
    ...current, ...edits,
    ...(choicePending ? { brand: choicePending.brand, ...(choicePending.category ? { category: choicePending.category } : {}) } : {}),
  };
  const hasOptionalDetails = optionalKeys.some((key) => !!draft[key].trim());
  const [detailsExpanded, setDetailsExpanded] = useState(hasOptionalDetails);
  const [clearedDetails, setClearedDetails] = useState<OptionalDetails | null>(null);
  const [removeTagFrom, setRemoveTagFrom] = useState<string | null>(null);
  const attachmentKey = TAGGED_PHOTO_COMPOSER ? listingCatalogTagKey(product) : null;
  const tagRemoval = listingTagRemoval(product, TAGGED_PHOTO_COMPOSER ? removeTagFrom : null);
  const mustRemoveTagForBrand = !!attachmentKey && tagRemoval.state !== "remove" && changedTagBrand(current.brand, draft.brand);


  const detailsId = useId();
  // Leaving and saving use the same normalization. Formatting-only
  // edits do not change the listing, but invalid edits are still drafts.
  const checkedDraft = fields.some(({ name }) => draft[name] !== current[name])
    ? prepareListingEdit(current, draft, { photoCaptionPrimary: TAGGED_PHOTO_COMPOSER, photoCategoryOptional: TAGGED_PHOTO_COMPOSER }) : null;
  // A pending tag-only removal is a post edit too. After a lost save
  // receipt don't say the post already matches unless its tag does.
  const hasPostDraft = tagAttachment.state !== "unchanged" || tagRemoval.state !== "unchanged" || (checkedDraft !== null &&
    (checkedDraft.patch === null || Object.keys(checkedDraft.patch).length > 0));
  const [photoDraft, setPhotoDraft] = useState(false);
  const hasDraft = hasPostDraft || photoDraft;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fieldErrors = useListingFieldErrors(errors);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveReview, setSaveReview] = useState<{
    snapshot: EditValues; outcome: "changed" | "unconfirmed";
  } | null>(null);
  const conflictSnapshot = saveReview?.snapshot ?? null;
  const [saving, setSaving] = useState(false);
  const [awaitingWrite, setAwaitingWrite] = useState(false);
  const [slowWrite, setSlowWrite] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [approvedWebExit, setApprovedWebExit] = useState(false);
  const discardHeadingId = useId();
  const discardBodyId = useId();
  const backControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const keepEditingControl = useRef<React.ComponentRef<typeof Pressable>>(null);
  const beforeDiscardFocus = useRef<HTMLElement | null>(null);
  const restoreDiscardFocus = useRef(false);
  const pendingWebExit = useRef<(() => void) | null>(null);
  const conflicts = conflictSnapshot ? fields.filter(({ name }) =>
    edits[name] !== undefined && conflictSnapshot[name] !== current[name] && edits[name] !== current[name]) : [];
  const savingRef = useRef(false);
  const refreshingRef = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!awaitingWrite) return;
    const timer = setTimeout(() => setSlowWrite(true), 6_000);
    return () => clearTimeout(timer);
  }, [awaitingWrite]);

  const handleSave = async () => {
    if (savingRef.current || refreshingRef.current || photoSaving || pickingTag || conflictSnapshot || listingCheck !== "verified") return;
    const checked = checkedDraft ?? { errors: {}, patch: {} };
    setErrors(checked.errors);
    setSaveError(null);
    setSaveNotice(null);
    if (!checked.patch) {
      if (Object.keys(checked.errors).some((key) => optionalFields.has(key))) setDetailsExpanded(true);
      fieldErrors.requestErrorFocus();
      return;
    }
    if (tagRemoval.state === "tag-changed" || mustRemoveTagForBrand) {
      setSaveError(tagRemoval.state === "tag-changed"
        ? "The linked product changed. Review the current tag before removing it."
        : "Remove the tagged product before saving a different brand. The photo and source link will stay.");
      return;
    }
    if (tagAttachment.state === "tag-changed") {
      setSaveError("A product tag was added to this post. Discard your proposed tag before saving other edits.");
      return;
    }
    const patch = {
      ...checked.patch,
      ...(tagRemoval.state === "remove" ? tagRemoval.patch : {}),
      // Include the brand/category we're applying even if they happen to
      // have identical values. A concurrent change must not be overwritten.
      ...(tagAttachment.state === "attach" && choicePending ? {
        ...tagAttachment.patch, brand: choicePending.brand,
        ...(choicePending.category ? { category: choicePending.category } : {}),
      } : {}),
    };
    if (!Object.keys(patch).length) {
      setEdits({});
      setSaveNotice("No changes to save.");
      return;
    }

    savingRef.current = true;
    setSlowWrite(false);
    setAwaitingWrite(true);
    setSaving(true);
    try {
      const result = await updateProduct(product.id, patch, {
        title: product.title,
        caption: product.caption ?? null,
        brand: product.brand,
        category: product.category,
        price: product.price,
        url: product.url,
        ...(TAGGED_PHOTO_COMPOSER ? {
          catalog_product_id: product.catalog_product_id,
          catalog_variant_id: product.catalog_variant_id,
        } : {}),
      });
      if (mounted.current) setAwaitingWrite(false);
      if (result !== "saved") {
        if (mounted.current) {
          if (Object.keys(checked.patch).some((key) => optionalFields.has(key))) setDetailsExpanded(true);
          setSaveReview({ snapshot: current, outcome: result });
          await onRefresh();
        }
        return;
      }
    } catch (error) {
      if (mounted.current) {
        setSaveError(tagAttachment.state === "attach" && listingInsertLostCatalogTag(error)
          ? "This product tag is no longer available. Discard the proposed tag to save your other edits."
          : "Couldn’t save those changes. Your edits are still here. Try again.");
      }
      return;
    } finally {
      savingRef.current = false;
      if (mounted.current) {
        setAwaitingWrite(false);
        setSaving(false);
      }
    }
    if (mounted.current) finishTextChanges();
  };

  const requestRefresh = async () => {
    if (savingRef.current || refreshingRef.current || photoSaving) return;
    refreshingRef.current = true;
    try {
      await onRefresh();
    } finally {
      refreshingRef.current = false;
    }
  };

  const resolveConflict = (useLatest: boolean) => {
    if (listingCheck !== "verified") return;
    setClearedDetails(null);
    if (Platform.OS === "web" && conflicts.length > 0) {
      document.getElementById(fieldErrors.controlId(conflicts[0].name))?.focus();
    }
    if (useLatest) {
      setEdits((previous) => {
        const next = { ...previous };
        for (const { name } of conflicts) delete next[name];
        return next;
      });
    }
    setSaveNotice(useLatest ? "Latest values applied. Other edits were kept."
      : "Your edits were kept. Review them, then choose Save changes.");
    setSaveReview(null);
  };

  const promptToDiscard = useCallback(() => {
    if (Platform.OS === "web") {
      const active = document.activeElement;
      beforeDiscardFocus.current = active instanceof HTMLElement && active !== document.body ? active : null;
    }
    Keyboard.dismiss();
    setConfirmLeave(true);
  }, []);

  const requestBack = () => {
    const change = draftExitDecision(hasDraft, savingRef.current || photoSaving);
    if (change === "confirm") promptToDiscard();
    if (change === "leave") onFinish();
  };

  useFocusEffect(useCallback(() => {
    if (Platform.OS !== "android") return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      const change = draftExitDecision(hasDraft, savingRef.current || photoSaving);
      if (change === "confirm") promptToDiscard();
      return change !== "leave";
    });
    return () => listener.remove();
  }, [hasDraft, photoSaving, promptToDiscard]));

  // A disabled swipe still leaves programmatic navigation available after a
  // save, discard, or account change. Clean editors keep the normal gesture.
  const canLeaveWithoutPrompt = draftExitDecision(hasDraft, saving || photoSaving) === "leave";
  useLayoutEffect(() => {
    if (Platform.OS !== "ios") return;
    navigation.setOptions({ gestureEnabled: canLeaveWithoutPrompt });
    return () => navigation.setOptions({ gestureEnabled: true });
  }, [canLeaveWithoutPrompt, navigation]);

  // Use the browser route guard for both Back and full-page unload. Android
  // system Back and iOS gestures keep the native behavior above.
  const disableWebPrevention = usePreventRemove(
    Platform.OS === "web" && !approvedWebExit && !canLeaveWithoutPrompt,
    ({ repeat }) => {
      if (draftExitDecision(hasDraft, savingRef.current || photoSaving) === "confirm") {
        pendingWebExit.current = repeat;
        promptToDiscard();
      }
    },
  );

  const keepEditing = () => {
    pendingWebExit.current = null;
    restoreDiscardFocus.current = true;
    setConfirmLeave(false);
  };

  const afterDiscardPrompt = () => {
    if (!restoreDiscardFocus.current) return;
    restoreDiscardFocus.current = false;
    const previous = beforeDiscardFocus.current;
    beforeDiscardFocus.current = null;
    if (Platform.OS !== "web") return;
    // Wait until the web modal's own focus trap is removed.
    requestAnimationFrame(() => {
      if (!mounted.current || (document.activeElement !== document.body &&
          document.activeElement?.closest('[role="dialog"]') === null)) return;
      const target: unknown = previous?.isConnected ? previous : backControl.current;
      if (target instanceof HTMLElement) target.focus({ preventScroll: true });
    });
  };

  const leaveAfterApproval = () => {
    if (Platform.OS === "web") {
      const repeat = pendingWebExit.current;
      pendingWebExit.current = null;
      setApprovedWebExit(true);
      if (repeat) {
        repeat();
        return;
      }
      disableWebPrevention();
    }
    onFinish();
  };

  const finishTextChanges = () => {
    if (!photoDraft) {
      leaveAfterApproval();
      return;
    }
    setEdits({});
    setClearedDetails(null);
    setRemoveTagFrom(null);
    setTagChoice(null);
    setPickingTag(false);
    setSaveReview(null);
    setSaveNotice("Post text saved. Your replacement photo is still selected and hasn’t been saved.");
  };

  const optionalDraftBusy = saving || photoSaving || !!conflictSnapshot || listingCheck !== "verified";
  const tagPickingBusy = optionalDraftBusy || !!attachmentKey;
  const changeOptionalDraft = () => {
    if (optionalDraftBusy || savingRef.current || refreshingRef.current) return;
    if (!clearedDetails && !hasOptionalDetails) return;
    const replacement = clearedDetails ?? { brand: "", price: "", url: "" };
    setEdits((previous) => {
      const next = { ...previous };
      for (const key of optionalKeys) {
        if (replacement[key] === current[key]) delete next[key];
        else next[key] = replacement[key];
      }
      return next;
    });
    setErrors((previous) => {
      const next = { ...previous };
      for (const key of optionalKeys) delete next[key];
      return next;
    });
    setSaveError(null);
    setClearedDetails(clearedDetails ? null : { brand: draft.brand, price: draft.price, url: draft.url });
    setSaveNotice(clearedDetails ? "Optional details restored in this draft."
      : TAGGED_PHOTO_COMPOSER ? "Brand and link cleared in this draft. Save changes to update your post."
        : "Brand, price, and link cleared in this draft. Save changes to update your post.");
  };

  const changeSourceDraft = (restore: boolean, event: GestureResponderEvent) => {
    if (optionalDraftBusy || savingRef.current || refreshingRef.current) return;
    const value = restore ? current.url : "";
    setEdits((previous) => {
      const next = { ...previous };
      if (value === current.url) delete next.url;
      else next.url = value;
      return next;
    });
    setClearedDetails(null);
    setErrors((previous) => ({ ...previous, url: "" }));
    setSaveError(null);
    setSaveNotice(restore ? "The current post link is kept. Other edits are still in your draft."
      : "Link cleared in this draft. Save changes to update your post.");
    const target = event.target;
    if (Platform.OS === "web" && target instanceof HTMLElement &&
        target.closest('[role="button"]') === document.activeElement) {
      document.getElementById(fieldErrors.controlId("url"))?.focus();
    }
  };

  const renderField = ({ name, placeholder }: typeof fields[number]) => (
    <View key={name} style={styles.field}>
      {name === "caption" && <Text nativeID={fieldErrors.hintId(name)} style={styles.note}>{PHOTO_POST_CAPTION_VISIBILITY}</Text>}
      {name === "url" && <Text nativeID={fieldErrors.hintId(name)} style={styles.note}>{SOURCE_LINK_HINT}</Text>}
      <TextInput
        style={[styles.input, (name === "caption" || (name === "title" && TAGGED_PHOTO_COMPOSER)) && styles.captionInput, errors[name] && styles.inputError]}
        value={draft[name]}
        onChangeText={(value) => {
          setEdits((previous) => {
            const next = { ...previous, [name]: value };
            if (value === current[name]) delete next[name];
            return next;
          });
          if (optionalFields.has(name)) setClearedDetails(null);
          setSaveNotice(null);
          setErrors((previous) => ({ ...previous, [name]: "" }));
        }}
        {...fieldErrors.input(name, placeholder, name === "title" || name === "category",
          (name === "caption" || (name === "title" && TAGGED_PHOTO_COMPOSER)) ? PHOTO_POST_CAPTION_VISIBILITY
            : name === "url" ? SOURCE_LINK_HINT : undefined)}
        placeholder={placeholder}
        multiline={name === "caption" || (name === "title" && TAGGED_PHOTO_COMPOSER)}
        maxLength={(name === "caption" || (name === "title" && TAGGED_PHOTO_COMPOSER)) ? PHOTO_POST_CAPTION_MAX_LENGTH : undefined}
        editable={!saving && !(choicePending && (name === "brand" || (name === "category" && choicePending.category)))}
        keyboardType={name === "price" ? "decimal-pad" : name === "url" ? "url" : "default"}
        autoCapitalize={name === "url" ? "none" : "sentences"}
      />
      {errors[name] ? (
        <Text nativeID={fieldErrors.errorId(name)} accessibilityRole="alert" style={styles.error}>{errors[name]}</Text>
      ) : null}
      {name === "url" && TAGGED_PHOTO_COMPOSER && (
        <>
          {!!draft.url.trim() && (
            <Pressable accessibilityRole="button" style={styles.refreshAction}
              accessibilityState={{ disabled: optionalDraftBusy }} disabled={optionalDraftBusy}
              accessibilityHint="Changes only the link in this draft, not the live post."
              onPress={(event) => changeSourceDraft(false, event)}>
              <Text style={styles.refreshText}>Remove source link</Text>
            </Pressable>
          )}
          {!!current.url.trim() && draft.url !== current.url && (
            <Pressable accessibilityRole="button" style={styles.refreshAction}
              accessibilityState={{ disabled: optionalDraftBusy }} disabled={optionalDraftBusy}
              onPress={(event) => changeSourceDraft(true, event)}>
              <Text style={styles.refreshText}>Keep current link</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );


  return (
    <SafeAreaView style={styles.container}>
      <Pressable ref={backControl} accessibilityRole="button" onPress={requestBack} disabled={saving || photoSaving} style={styles.topBack}>
        <Text style={styles.topBackText}>← Back</Text>
      </Pressable>
      <Modal visible={confirmLeave} transparent onRequestClose={keepEditing} onDismiss={afterDiscardPrompt}
        onShow={() => {
          if (Platform.OS === "web") requestAnimationFrame(() => {
            const target: unknown = keepEditingControl.current;
            if (target instanceof HTMLElement) target.focus({ preventScroll: true });
          });
        }}
        {...(Platform.OS === "web" ? { "aria-labelledby": discardHeadingId, "aria-describedby": discardBodyId } : {})}>
        <View style={styles.leaveOverlay}>
          <View accessibilityViewIsModal style={styles.leaveCard}>
            <Text nativeID={discardHeadingId} accessibilityRole="header" style={styles.leaveTitle}>Discard unsaved changes?</Text>
            <Text nativeID={discardBodyId} style={styles.leaveBody}>{photoDraft
              ? "Leaving now won’t change the post. The selected replacement photo and any unsaved text edits will be lost."
              : "Leaving now won’t change the post. Your unsaved edits will be lost."}</Text>
            <View style={styles.leaveActions}>
              <Pressable ref={keepEditingControl} accessibilityRole="button" style={styles.keepEditing}
                onPress={keepEditing}>
                <Text style={styles.keepEditingText}>Keep editing</Text>
              </Pressable>
              <Pressable accessibilityRole="button" style={styles.discardEdits} onPress={leaveAfterApproval}>
                <Text style={styles.discardEditsText}>Discard changes</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text accessibilityRole="header" style={styles.title}>Edit post</Text>
          {listingCheck === "error" && (
            <Text accessibilityRole="alert" style={styles.error}>Couldn’t refresh this post. Your unsaved changes are still here.</Text>
          )}
          {listingCheck === "loading" && (
            <Text accessibilityLiveRegion="polite" style={styles.note}>Checking the latest post…</Text>
          )}
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: listingCheck === "loading" || saving || photoSaving }}
            disabled={listingCheck === "loading" || saving || photoSaving} style={styles.refreshAction} onPress={() => void requestRefresh()}>
            <Text style={styles.refreshText}>{listingCheck === "loading" ? "Checking post…" : listingCheck === "error" ? "Retry post refresh" : "Refresh post"}</Text>
          </Pressable>
          {mainFields.map(renderField)}
          {TAGGED_PHOTO_COMPOSER && !attachmentKey && !pickingTag && !tagChoice && (
            <Pressable accessibilityRole="button" style={styles.refreshAction}
              accessibilityState={{ disabled: tagPickingBusy }} disabled={tagPickingBusy}
              onPress={() => {
                if (tagPickingBusy || savingRef.current || refreshingRef.current) return;
                setPickingTag(true);
                setSaveError(null);
              }}>
              <Text style={styles.refreshText}>Add product tag</Text>
            </Pressable>
          )}
          {TAGGED_PHOTO_COMPOSER && pickingTag && (
            <EditPostTagPicker initialBrand={draft.brand} disabled={tagPickingBusy}
              onCancel={() => setPickingTag(false)} onChoose={(choice) => {
                if (tagPickingBusy || savingRef.current || refreshingRef.current) return;
                setRemoveTagFrom(null);
                setTagChoice(choice);
                setPickingTag(false);
                setSaveError(null);
                setSaveNotice(null);
              }} />
          )}
          {(choicePending || tagAttachment.state === "tag-changed") && (
            <View style={styles.field}>
              <Text accessibilityLiveRegion="polite" style={styles.note}>
                {choicePending ? `Tag in this draft: ${choicePending.brand} · ${choicePending.name}. Save changes to update your post.`
                  : "This post already has a different tag. Your proposed tag was not applied."}
              </Text>
              <Pressable accessibilityRole="button" style={styles.refreshAction}
                accessibilityState={{ disabled: optionalDraftBusy }} disabled={optionalDraftBusy}
                onPress={() => { setTagChoice(null); setSaveError(null); }}>
                <Text style={styles.refreshText}>Discard proposed product tag</Text>
              </Pressable>
            </View>
          )}
          {!!attachmentKey && tagAttachment.state !== "tag-changed" && (
            <View style={styles.field}>
              <Text accessibilityRole="header" style={styles.refreshText}>Tagged product</Text>
              {tagRemoval.state === "tag-changed" && (
                <Text accessibilityRole="alert" style={styles.error}>
                  The current product tag is different. Choose again if you want to remove it.
                </Text>
              )}
              <Text accessibilityLiveRegion="polite" style={styles.note}>
                {tagRemoval.state === "remove"
                  ? "Tag removed in this draft. Save changes to update your post."
                  : "Remove the tag if this is a different product. Your photo, caption, category and source link stay."}
              </Text>
              <Pressable accessibilityRole="button" style={styles.refreshAction}
                accessibilityState={{ disabled: optionalDraftBusy }} disabled={optionalDraftBusy}
                onPress={() => {
                  if (optionalDraftBusy || savingRef.current || refreshingRef.current) return;
                  setRemoveTagFrom(tagRemoval.state === "remove" ? null : attachmentKey);
                  setSaveError(null);
                }}>
                <Text style={styles.refreshText}>{tagRemoval.state === "remove" ? "Undo product tag removal" : "Remove product tag"}</Text>
              </Pressable>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More details (optional)"
            accessibilityState={{ expanded: detailsExpanded, disabled: saving || photoSaving }}
            {...(Platform.OS === "web" ? { "aria-controls": detailsId, "aria-expanded": detailsExpanded } : {})}
            style={styles.detailsToggle}
            disabled={saving || photoSaving}
            onPress={() => setDetailsExpanded((expanded) => !expanded)}
          >
            <Text style={styles.refreshText}>More details (optional)</Text>
          </Pressable>
          {!detailsExpanded && <Text style={styles.note}>{hasOptionalDetails
            ? "Optional details are kept here."
            : TAGGED_PHOTO_COMPOSER ? "Add a brand or link only if useful." : "Add a brand, price, or link only if useful."}</Text>}
          <View nativeID={detailsId}>
            {detailsExpanded && detailFields.map(renderField)}
            {detailsExpanded && !choicePending && (hasOptionalDetails || clearedDetails) && (
              <Pressable accessibilityRole="button" style={styles.refreshAction}
                accessibilityState={{ disabled: optionalDraftBusy }} disabled={optionalDraftBusy} onPress={changeOptionalDraft}>
                <Text style={styles.refreshText}>{clearedDetails ? "Restore optional details" : TAGGED_PHOTO_COMPOSER ? "Clear brand and link" : "Clear brand, price and link"}</Text>
              </Pressable>
            )}
          </View>
          {conflictSnapshot && (
            <View style={styles.conflict}>
              <Text accessibilityRole="alert" style={styles.error}>
                {saveReview?.outcome === "unconfirmed"
                  ? "We couldn’t confirm the post save. Your edits are still here."
                  : "This post changed before your save. Your edits are still here."}
              </Text>
              {listingCheck === "verified" && saveReview?.outcome === "unconfirmed" && !hasPostDraft && (
                <>
                  <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.note}>
                    The latest post matches your edits. No need to submit again.
                  </Text>
                  <Pressable accessibilityRole="button" style={styles.refreshAction} onPress={finishTextChanges}>
                    <Text style={styles.refreshText}>Done reviewing</Text>
                  </Pressable>
                </>
              )}
              {listingCheck === "verified" && (saveReview?.outcome !== "unconfirmed" || hasDraft) && (
                <>
                  {saveReview?.outcome === "unconfirmed" && (
                    <Text accessibilityLiveRegion="polite" style={styles.note}>
                      The latest post doesn’t match your draft. Review it before choosing whether to save again.
                    </Text>
                  )}
                  {conflicts.map(({ name, placeholder }) => (
                    <View key={name}>
                      <Text style={styles.note}>{`Latest ${placeholder}: ${current[name] || "blank"}`}</Text>
                      <Text style={styles.note}>{`Your ${placeholder}: ${draft[name] || "blank"}`}</Text>
                    </View>
                  ))}
                  {conflicts.length > 0 && <>
                    <Text style={styles.note}>Using the latest values only replaces the fields shown here.</Text>
                    <Pressable accessibilityRole="button" style={styles.refreshAction}
                      onPress={() => resolveConflict(true)}>
                      <Text style={styles.refreshText}>Use latest values</Text>
                    </Pressable>
                  </>}
                  <Pressable accessibilityRole="button" style={styles.refreshAction} onPress={() => resolveConflict(false)}>
                    <Text style={styles.refreshText}>Keep my edits</Text>
                  </Pressable>
                </>
              )}
            </View>
          )}
          {saveError ? <Text accessibilityRole="alert" style={styles.error}>{saveError}</Text> : null}
          {saveNotice && <Text accessibilityLiveRegion="polite" {...(Platform.OS === "web" ? { "aria-live": "polite" as const } : {})}
            style={styles.refreshText}>{saveNotice}</Text>}
          {awaitingWrite && (
            <Text accessibilityRole="status" accessibilityLiveRegion="polite" style={styles.note}>
              {slowWrite ? "Still waiting for post save confirmation. No need to tap again." : "Saving your post changes…"}
            </Text>
          )}
          <StagingListingPhotoReplacement product={product} disabled={saving || listingCheck !== "verified"} onBusy={setPhotoSaving} onDraft={setPhotoDraft} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save changes"
            accessibilityState={{ disabled: saving || photoSaving || pickingTag || !!conflictSnapshot || listingCheck !== "verified", busy: saving }}
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            onPress={handleSave}
            disabled={saving || photoSaving || pickingTag || !!conflictSnapshot || listingCheck !== "verified"}
          >
            {saving ? <ActivityIndicator /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, loading: authLoading } = useAuth();
  const listingId = typeof id === "string" ? id : "";
  return <EditListingRoute key={JSON.stringify([user?.id, listingId])}
    listingId={listingId} viewerId={user?.id} authLoading={authLoading} />;
}

function EditListingRoute({ listingId, viewerId, authLoading }: {
  listingId: string; viewerId?: string; authLoading: boolean;
}) {
  const router = useRouter();
  const { products, loading: productsLoading, error: catalogError, refresh } = useProducts();
  const product = products.find((row) => row.id === listingId);
  const verified = product && ownsListing(product.user_id, viewerId) ? product : null;
  const [lastVerified, setLastVerified] = useState<Product | null>(verified);
  // Retain the form only across a failed/in-flight refresh on this same
  // account and listing. An authoritative removal or owner change clears it.
  const editable = verified ?? (!product && (productsLoading || catalogError) ? lastVerified : null);
  if (editable !== lastVerified) setLastVerified(editable);
  const listingCheck: ListingCheck = productsLoading ? "loading" : catalogError ? "error" : "verified";
  const onFinish = () => {
    if (router.canGoBack()) router.back();
    else if (product) router.replace(`/${encodeURIComponent(product.id)}`);
    else router.replace("/(tabs)");
  };

  if (!authLoading && editable) {
    return <EditOwnedListing product={editable} onFinish={onFinish} onRefresh={refresh} listingCheck={listingCheck} />;
  }

  if (authLoading || (!product && productsLoading)) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.header}>Loading post…</Text>
      </SafeAreaView>
    );
  }

  if (!product && catalogError) {
    return (
      <SafeAreaView style={styles.container}>
        <Text accessibilityRole="alert" style={styles.header}>Couldn’t load this post to edit.</Text>
        <Text style={styles.note}>Try loading the post again.</Text>
        <Pressable accessibilityRole="button" style={styles.btn} onPress={() => void refresh()}>
          <Text style={styles.btnText}>Retry post</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.topBack} onPress={onFinish}>
          <Text style={styles.topBackText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
      <SafeAreaView style={styles.container}>
        <Text accessibilityRole="header" style={styles.header}>{product ? "Not allowed" : "Product not found"}</Text>
        {product ? <Text style={styles.note}>Only the person who posted this item can edit it.</Text> : null}
        <Pressable accessibilityRole="button" style={styles.btn} onPress={onFinish}>
          <Text style={styles.btnText}>Back</Text>
        </Pressable>
      </SafeAreaView>
    );
}

const styles = StyleSheet.create({
  captionInput: { minHeight: 88, textAlignVertical: "top" },
  container: { flex: 1, backgroundColor: "#fff" },
  topBack: { minHeight: 44, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 8 },
  topBackText: { fontSize: 16, fontWeight: "600" },

  leaveOverlay: {
    flex: 1, padding: 20, alignItems: "center", justifyContent: "center", backgroundColor: "#0008",
  },
  leaveCard: {
    width: "100%", maxWidth: 410, padding: 20, backgroundColor: "#fff", borderRadius: 16, gap: 12,
  },
  leaveTitle: { fontSize: 19, fontWeight: "800", color: "#111" },
  leaveBody: { fontSize: 15, lineHeight: 22, color: "#333" },
  leaveActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  keepEditing: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", backgroundColor: "#111", borderRadius: 10 },
  keepEditingText: { color: "#fff", fontWeight: "700" },
  discardEdits: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center" },
  discardEditsText: { color: "#a32323", fontWeight: "700" },
  field: { gap: 4 },
  error: { color: "#b00020", lineHeight: 20 },
  inputError: { borderColor: "#b00020" },
  conflict: { gap: 6, borderLeftWidth: 2, borderColor: "#a32323", paddingLeft: 12 },
  detailsToggle: { minHeight: 44, justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "#e4e4e7", paddingHorizontal: 12, marginBottom: 6 },
  refreshAction: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  refreshText: { color: "#07599b", fontWeight: "700" },

  content: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 40,
    gap: 12,
  },

  title: { fontSize: 24, fontWeight: "800", marginBottom: 6 },
  header: { fontSize: 20, fontWeight: "800", padding: 16 },
  note: { paddingHorizontal: 16, color: "#666", marginBottom: 12 },

  input: {
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    backgroundColor: "#fff",
  },

  saveBtn: {
    marginTop: 8,
    backgroundColor: "#111",
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "800", fontSize: 16 },

  btn: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: "#111",
    paddingVertical: 12,
    borderRadius: 999,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontWeight: "700" },
});
