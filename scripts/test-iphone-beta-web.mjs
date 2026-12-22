import { exercisePostEditLostReceipt } from "./fixtures/iphone-beta-post-edit-receipt.mjs";
import { exerciseClearOptionalDetails } from "./fixtures/iphone-beta-clear-optional-details.mjs";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn, spawnSync } from "node:child_process";
import { auditPack } from "./check-pilot-catalog.mjs";
import { once } from "node:events";
import { readFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright-core";
import { offlineFixtureParentEnvironment } from "./fixtures/offline-environment.mjs";
import { FIXTURE_WEB_CASE_LIMIT_MS, FIXTURE_WEB_EXPORT_LIMIT_MS, verifyWebExportReceipt } from "./fixtures/web-export-receipt.mjs";
import { replacementJpeg } from "./fixtures/staging-photo-replacement-jpeg.mjs";
import { asLedgerViewer, openFeedbackLedgerFixture, readOperatorLedger } from "./fixtures/feedback-ledger-db.mjs";
import { summarizeLedger } from "./summarize-feedback-ledger.mjs";
import { verifyDisposableViewerComparison } from "./fixtures/private-viewer-window-proof.mjs";
import { exerciseCatalogReview, exerciseSellerListing, publishedSellerListingId } from "./fixtures/iphone-beta-seller-listing.mjs";
import { reportBookmarkConfirmationProblem, reportPhotoPageReadProblem, reportPhotoImageProblem, reportFollowingReadProblem, reportForYouReadProblem, reportCreatorPageReadProblem, reportInvitedPhotoSearchProblem, reportProfileEditorReadProblem, reportProfileSaveConfirmationProblem } from "./fixtures/invite-ledger-recovery.mjs";
import { publishReturningCreatorPhoto } from "./fixtures/iphone-beta-creator-return.mjs";
import { collectCategoryPhotos, openCategoryCollection } from "./fixtures/category-wall-private-collection.mjs";
import { exerciseStudioLocalPhotoReadDeadline, exerciseStudioPhotoReplacementAfterFailure, exerciseStudioPhotoStorageDeadline, exerciseStudioPublishReceiptDeadline, studioKeyboardReceiptFixtureId } from "./fixtures/studio-publish-receipt-deadline.mjs";
import { exerciseTaggedComposer, taggedPhotoDiscoveryFixtureId, taggedBrowseProductFixtureId, taggedBrowseSiblingFixtureId, taggedBrowseNextFixtureId } from "./fixtures/iphone-beta-tagged-upload.mjs";
import { exerciseCaptionEditConflict, exerciseSellerEdit, exerciseTaggedCaptionEdit, ownedEditListingId } from "./fixtures/iphone-beta-seller-edit.mjs";
import {
  commerceBuyerEmail, commerceBuyerId, commerceCreatorId,
  fixtureReportDetails, returnOtherCreatorEmail,
  fixtureAvatarPng,
  fixtureTitle,
  literalBrandFixtures,
  otherFixtureTitle,
  otherProductId,
  productId,
  sellerId,
  sellerName,
  makeBetaBackend,
  storePath,
  testerEmail,
  testerPassword,
} from "./fixtures/iphone-beta-backend.mjs";

const phoneTabSymbols = process.env.PENCHANT_SMOKE_PHONE_TAB_SYMBOLS === "1";
const discoveryPhotoRecovery = process.env.PENCHANT_SMOKE_DISCOVERY_PHOTO_RECOVERY === "1";
const categoryCoverFallback = discoveryPhotoRecovery || process.env.PENCHANT_SMOKE_CATEGORY_COVER_FALLBACK === "1";
const creatorDisplayNameChoice = process.env.PENCHANT_SMOKE_CREATOR_DISPLAY_NAME_CHOICE === "1";

const stage = "https://vmyxehlsuxkgfebbbzmv.supabase.co";
const owner = "d7915650-ffbf-4c8c-a7a7-1585f0f5f364";
const otherOwner = "dce1f651-5498-47e9-8fae-f6c342ba3ec2";
const photoName = "1797623000000-a1.png";
const stagingPath = (uid) => `${stage}/storage/v1/object/public/product-images/${uid}/${photoName}`;
const stageBrowserHeicDraft = process.env.PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT === "1";
const stageUploadDetailsLedger = stageBrowserHeicDraft && process.env.PENCHANT_SMOKE_STAGE_UPLOAD_DETAILS_LEDGER === "1";
const stagedWebJpegDerivative = stageBrowserHeicDraft && process.env.PENCHANT_SMOKE_STAGED_WEB_JPEG_DERIVATIVE === "1";
const stageAuthorPendingText = stageBrowserHeicDraft && process.env.PENCHANT_SMOKE_STAGE_AUTHOR_PENDING_TEXT === "1";
const privatePhotoSmoke = process.env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS === "1";
const sellerIndexTrialSmoke = process.env.PENCHANT_SMOKE_SELLER_INDEX_TRIAL === "1";
const sellerAccentSmoke = sellerIndexTrialSmoke || process.env.PENCHANT_SMOKE_ACCENT_SELLERS === "1";
const sellerMissingActionSmoke = process.env.PENCHANT_SMOKE_SELLER_MISSING_ACTION === "1";
const searchMissingActionSmoke = process.env.PENCHANT_SMOKE_SEARCH_MISSING_ACTION === "1";
const searchMissingReturnSmoke = searchMissingActionSmoke || process.env.PENCHANT_SMOKE_SEARCH_MISSING_RETURN === "1";
const searchBrowseReturnSmoke = process.env.PENCHANT_SMOKE_SEARCH_BROWSE_RETURN === "1";
const searchBrowseSmoke = sellerAccentSmoke || process.env.PENCHANT_SMOKE_SEARCH_BROWSE === "1";
const savedActionsSmoke = process.env.PENCHANT_SMOKE_SAVED_ACTIONS === "1";
const savedPrivateListsSmoke = process.env.PENCHANT_SMOKE_SAVED_PRIVATE_LISTS === "1";
const detailPrivateListsSmoke = process.env.PENCHANT_SMOKE_DETAIL_PRIVATE_LISTS === "1";
const createPrivateListFromDetailSmoke = process.env.PENCHANT_SMOKE_DETAIL_PRIVATE_LIST_CREATE === "1";
const savedPrivateListRename = process.env.PENCHANT_SMOKE_SAVED_PRIVATE_LIST_RENAME === "1";
const savedUnavailableSmoke = process.env.PENCHANT_SMOKE_SAVED_UNAVAILABLE === "1";
const savedPhotoRetrySmoke = process.env.PENCHANT_SMOKE_SAVED_PHOTO_RETRY === "1";
const savedCaptionSchemaFallback = process.env.PENCHANT_SMOKE_SAVED_CAPTION_SCHEMA_FALLBACK === "1";
const savedCollectionSmoke = savedCaptionSchemaFallback || savedPhotoRetrySmoke || savedActionsSmoke || savedUnavailableSmoke || process.env.PENCHANT_SMOKE_SAVED_COLLECTION === "1";
const shareNewCreatorPhoto = process.env.PENCHANT_SMOKE_SHARE_NEW_CREATOR_PHOTO === "1";
const accountSharedPost = process.env.PENCHANT_SMOKE_ACCOUNT_SHARED_POST;
const withdrawnShareLedger = accountSharedPost === "withdrawn" && process.env.PENCHANT_SMOKE_WITHDRAWN_SHARE_LEDGER === "1";
const shareAccountPostSmoke = accountSharedPost === "1" || accountSharedPost === "withdrawn";
const sharePublicPostSmoke = shareAccountPostSmoke || process.env.PENCHANT_SMOKE_SHARE_PUBLIC_POST === "1";
const olderDirectPhoto = process.env.PENCHANT_SMOKE_OLDER_DIRECT_PHOTO;
const sharePublicPostImageProbe = sharePublicPostSmoke && process.env.PENCHANT_SMOKE_SHARE_PUBLIC_POST_IMAGE_PROBE === "1";
const sharePublicPostDeadline = sharePublicPostSmoke && process.env.PENCHANT_SMOKE_SHARE_PUBLIC_POST_DEADLINE === "1";
const sharePublicCaptionSmoke = sharePublicPostSmoke && process.env.PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION === "1";
const sharedPostGuestSave = sharePublicCaptionSmoke && process.env.PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE === "1";
const sharedPostDelayedAuth = sharedPostGuestSave && process.env.PENCHANT_SMOKE_INVITE_DELAYED_AUTH === "1";
const sharedPostGuestWithoutTerms = sharedPostGuestSave && process.env.PENCHANT_SMOKE_INVITE_WITHOUT_OPTIONAL_TERMS === "1";
const sharedPostRevokedDuringSignIn = sharedPostGuestSave && process.env.PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED === "1";
const sharedPostFocusColdSearch = sharedPostRevokedDuringSignIn && process.env.PENCHANT_SMOKE_INVITE_FOCUS_COLD_SEARCH === "1";
const sharedPostPointerColdSearch = sharedPostRevokedDuringSignIn && process.env.PENCHANT_SMOKE_INVITE_POINTER_COLD_SEARCH === "1";
const sharedPostFindAnother = sharedPostRevokedDuringSignIn && process.env.PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE === "1";
const studioPrivateFeedback = process.env.PENCHANT_SMOKE_STUDIO_PRIVATE_FEEDBACK === "1";
const studioFeedbackAfterPhotoRejection = studioPrivateFeedback &&
  process.env.PENCHANT_SMOKE_STUDIO_FEEDBACK_AFTER_UPLOAD_REJECTION === "1";
const sharedPostCaptionAlternative = sharedPostFindAnother && process.env.PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE === "1";
const sharedPostAuthoredAlternative = sharedPostCaptionAlternative && process.env.PENCHANT_SMOKE_INVITE_AUTHORED_ALTERNATIVE === "1";
const sharedPostHeldCoreCatalog = sharedPostAuthoredAlternative && process.env.PENCHANT_SMOKE_INVITE_AUTHORED_HELD_CATALOG === "1";
const sharedPostHeldCatalogLedger = sharedPostHeldCoreCatalog && process.env.PENCHANT_SMOKE_INVITE_PRIVATE_LEDGER === "1";
const sharedPostEmptyDiscovery = sharedPostFindAnother && process.env.PENCHANT_SMOKE_GUEST_EMPTY_DISCOVERY === "1";
const ledgerSmoke = process.env.PENCHANT_SMOKE_LEDGER === "1";
const ledgerGuestSearchReturn = ledgerSmoke && process.env.PENCHANT_SMOKE_LEDGER_GUEST_SEARCH_RETURN === "1";
const ledgerGuestProfileReturn = ledgerGuestSearchReturn && process.env.PENCHANT_SMOKE_LEDGER_GUEST_PROFILE_RETURN === "1";
const ledgerGuestPhotoDefaultReturn = ledgerGuestSearchReturn && process.env.PENCHANT_SMOKE_LEDGER_GUEST_PHOTO_DEFAULT === "1";
const ledgerDraftChoice = ledgerSmoke && process.env.PENCHANT_SMOKE_LEDGER_DRAFT_CHOICE === "1";
const ledgerNetworkDeadline = ledgerDraftChoice && process.env.PENCHANT_SMOKE_LEDGER_NETWORK_DEADLINE === "1";
const ledgerSessionBoundary = ledgerSmoke && process.env.PENCHANT_SMOKE_LEDGER_SESSION_BOUNDARY === "1";
const communitySafetyPilot = process.env.PENCHANT_SMOKE_COMMUNITY_SAFETY_PILOT === "1";
const creatorPublishReturnSmoke = process.env.PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN === "1";
const creatorPublishRefreshSmoke = creatorPublishReturnSmoke && process.env.PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH === "1";
const creatorViewingHistory = process.env.PENCHANT_SMOKE_CREATOR_VIEWING_HISTORY === "1";
const historyCaptionSearch = creatorViewingHistory && process.env.PENCHANT_SMOKE_HISTORY_CAPTION_SEARCH === "1";
const creatorFreshSearchSmoke = process.env.PENCHANT_SMOKE_CREATOR_FRESH_SEARCH === "1";
const creatorSavedReturnSmoke = creatorPublishReturnSmoke && process.env.PENCHANT_SMOKE_CREATOR_SAVED_RETURN === "1";
const creatorReturnFeedCaption = creatorPublishReturnSmoke && process.env.PENCHANT_SMOKE_CREATOR_RETURN_CAPTION === "1";
const creatorReturnSmoke = creatorPublishReturnSmoke || process.env.PENCHANT_SMOKE_CREATOR_RETURN === "1";
const creatorSearchCommunityPilot = creatorReturnSmoke || process.env.PENCHANT_SMOKE_CREATOR_SEARCH_COMMUNITY === "1";
const socialCommunityPilot = studioPrivateFeedback || shareNewCreatorPhoto || creatorSearchCommunityPilot || communitySafetyPilot || process.env.PENCHANT_SMOKE_SOCIAL_COMMUNITY_PILOT === "1";
const captionEditContinuity = process.env.PENCHANT_SMOKE_CAPTION_EDIT_CONTINUITY === "1";
const captionEditCollection = captionEditContinuity && process.env.PENCHANT_SMOKE_CAPTION_EDIT_COLLECTION === "1";
const captionEditSavedRefresh = captionEditContinuity && process.env.PENCHANT_SMOKE_CAPTION_EDIT_SAVED_REFRESH === "1";
const coldStartPilot = captionEditContinuity || socialCommunityPilot || process.env.PENCHANT_SMOKE_COLD_START_PILOT === "1";
const captionSearchSmoke = process.env.PENCHANT_SMOKE_SEARCH_PHOTO_CAPTION === "1";
const feedCaptionSmoke = captionSearchSmoke || process.env.PENCHANT_SMOKE_FEED_PHOTO_CAPTION === "1";
const captionFallbackSmoke = savedCaptionSchemaFallback || process.env.PENCHANT_SMOKE_PHOTO_CAPTION_FALLBACK === "1";
const captionPilot = coldStartPilot || process.env.PENCHANT_SMOKE_PHOTO_CAPTION_PILOT === "1";
const photoLedPilot = captionPilot || process.env.PENCHANT_SMOKE_PHOTO_LED_PILOT === "1";
const commerceJourney = photoLedPilot || process.env.PENCHANT_SMOKE_COMMERCE_JOURNEY === "1";
const sellerFirstListing = commerceJourney || process.env.PENCHANT_SMOKE_SELLER_FIRST_LISTING === "1";
const studioReceiptReturningViewer = process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_RETURNING_VIEWER === "1";
const studioReceiptRestartReview = process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_RESTART_REVIEW === "1";
const studioReceiptFreshReview = process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_FRESH_REVIEW === "1";
const studioReminderLedger = process.env.PENCHANT_SMOKE_STUDIO_REMINDER_LEDGER === "1";
const studioRestartDuringWrite = process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_RESTART_DURING_WRITE === "1";
const studioPartialTagReturningViewer = process.env.PENCHANT_SMOKE_STUDIO_PARTIAL_TAG_RETURNING_VIEWER === "1";
const sellerReceiptRecoverySmoke = process.env.PENCHANT_SMOKE_SELLER_RECEIPT_RECOVERY === "1";
const sellerReceiptAccountSwitchSmoke = process.env.PENCHANT_SMOKE_SELLER_RECEIPT_ACCOUNT_SWITCH === "1";
const studioReviewAccountSwitch = process.env.PENCHANT_SMOKE_STUDIO_REVIEW_ACCOUNT_SWITCH === "1";
const draftAccountBoundary = process.env.PENCHANT_SMOKE_DRAFT_ACCOUNT_BOUNDARY === "1";
const studioPublishProgress = process.env.PENCHANT_SMOKE_STUDIO_PUBLISH_PROGRESS === "1";
const pendingPhotoPublishSmoke = process.env.PENCHANT_SMOKE_PENDING_PHOTO_PUBLISH === "1";
const pickerNavigationBoundary = pendingPhotoPublishSmoke && process.env.PENCHANT_SMOKE_PICKER_NAVIGATION_BOUNDARY === "1";
const sellerPublishSmoke = process.env.PENCHANT_SMOKE_SELLER_PUBLISH === "1";
const taggedComposer = process.env.PENCHANT_SMOKE_TAGGED_COMPOSER;
const feedGesturesCombined = process.env.PENCHANT_SMOKE_FEED_GESTURES_COMBINED === "1";
const feedDoubleTap = process.env.PENCHANT_SMOKE_FEED_DOUBLE_TAP_LIKE === "1";
const discoverWebDoubleTap = process.env.PENCHANT_SMOKE_DISCOVER_WEB_DOUBLE_TAP_LIKE === "1";
const categoryPhotoWall = process.env.PENCHANT_SMOKE_CATEGORY_PHOTO_WALL === "1";
const collectFilteredCategory = process.env.PENCHANT_SMOKE_CENTERED_CATEGORY_COLLECTION === "1";
const centeredCategorySelection = process.env.PENCHANT_SMOKE_CENTERED_CATEGORY_SELECTION === "1";
const photoKeyboardSurfaces = process.env.PENCHANT_SMOKE_PHOTO_KEYBOARD_SURFACES === "1";
const feedCollectionWebDrag = process.env.PENCHANT_SMOKE_FEED_COLLECTION_WEB_DRAG === "1";
const collectionWebDrag = feedCollectionWebDrag || process.env.PENCHANT_SMOKE_DISCOVER_COLLECTION_WEB_DRAG === "1";
const independentCollections = collectionWebDrag || process.env.PENCHANT_SMOKE_INDEPENDENT_COLLECTIONS === "1";
const profileCollections = independentCollections || process.env.PENCHANT_SMOKE_PROFILE_COLLECTIONS === "1";
const categoryPhotoGestures = process.env.PENCHANT_SMOKE_CATEGORY_PHOTO_GESTURES === "1";
const categoryCollectionHold = process.env.PENCHANT_SMOKE_CATEGORY_COLLECTION_HOLD === "1";
const discoverCollectionHold = discoverWebDoubleTap || profileCollections || process.env.PENCHANT_SMOKE_DISCOVER_COLLECTION_HOLD === "1";
const feedCollectionHold = categoryCollectionHold || discoverCollectionHold || process.env.PENCHANT_SMOKE_FEED_COLLECTION_HOLD === "1";
const feedCollectionOwnerSwitch = feedCollectionHold && process.env.PENCHANT_SMOKE_FEED_COLLECTION_OWNER_SWITCH === "1";
const localWebLabelReview = taggedComposer === "food-drink-pilot" &&
  process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL === "1";
const localWebLabelPublish = localWebLabelReview && process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_PUBLISH === "1";
const localWebLabelNoMatchViewer = localWebLabelReview && process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_NO_MATCH_VIEWER === "1";
const localWebLabelMissingAssets = localWebLabelReview && process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_MISSING_ASSETS === "1";
const localWebLabelCropMode = localWebLabelReview && process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_CROP === "1";
const localWebLabelElectronics = localWebLabelReview && process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_ELECTRONICS === "1";
const captionAfterUnreadableBarcode = taggedComposer === "food-drink-pilot" &&
  process.env.PENCHANT_SMOKE_CAPTION_AFTER_UNREADABLE_BARCODE === "1";
const unreadableBarcodeLedger = captionAfterUnreadableBarcode &&
  process.env.PENCHANT_SMOKE_UNREADABLE_BARCODE_LEDGER === "1";
const unreadablePhotoOnlyViewer = captionAfterUnreadableBarcode &&
  process.env.PENCHANT_SMOKE_UNREADABLE_PHOTO_ONLY_VIEWER === "1";
const foodDrinkPublish = taggedComposer === "food-drink-pilot" && process.env.PENCHANT_SMOKE_FOOD_DRINK_PUBLISH === "1";
const foodDrinkPostId = "9e000000-0000-4000-8000-000000000001";
const returningFoodViewer = foodDrinkPublish && process.env.PENCHANT_SMOKE_FOOD_DRINK_RETURNING_VIEWER === "1";
const foodDrinkDirectReview = returningFoodViewer && process.env.PENCHANT_SMOKE_FOOD_DRINK_DIRECT_REVIEW === "1";
const foodDrinkPendingId = "9e000000-0000-4000-8000-000000000002";
const starterCappedViewerSmoke = process.env.PENCHANT_SMOKE_STUDIO_STARTER_CAPPED_VIEWER === "1";
const starterLedgerSessionSmoke = process.env.PENCHANT_SMOKE_STUDIO_STARTER_LEDGER_SESSION === "1";
const withdrawCappedSourceSmoke = process.env.PENCHANT_SMOKE_STUDIO_STARTER_WITHDRAW_SOURCE === "1";
const uploadValidationSmoke = process.env.PENCHANT_SMOKE_UPLOAD_VALIDATION === "1";
const savedOrderSmoke = process.env.PENCHANT_SMOKE_SAVED_ORDER === "1";
const sellerReturnSmoke = process.env.PENCHANT_SMOKE_SELLER_RETURN === "1";
const stagingGuestCreator = process.env.PENCHANT_SMOKE_STAGE_GUEST_CREATOR === "1";
const onboardingRecoverySmoke = process.env.PENCHANT_SMOKE_ONBOARDING_RECOVERY === "1";
const stagingSetupDiagnosticSmoke = process.env.PENCHANT_SMOKE_STAGING_SETUP_DIAGNOSTIC === "1";
const onboardingStateRetrySmoke = stagingSetupDiagnosticSmoke || process.env.PENCHANT_SMOKE_ONBOARDING_STATE_RETRY === "1";
const onboardingResumeSmoke = process.env.PENCHANT_SMOKE_ONBOARDING_RESUME === "1";
const skipTasteSetupSmoke = process.env.PENCHANT_SMOKE_SKIP_TASTE_SETUP === "1";
const taggedGallerySetupSmoke = process.env.PENCHANT_SMOKE_GUEST_TAG_ONBOARDING === "1";
const studioStorageAccountSwitch = process.env.PENCHANT_SMOKE_STUDIO_STORAGE_ACCOUNT_SWITCH;
const sparseOnboardingSmoke = process.env.PENCHANT_SMOKE_SPARSE_ONBOARDING === "1";
const stagingSparseGateSmoke = process.env.PENCHANT_SMOKE_STAGE_SPARSE_RECOVERY === "1";
const stagingReviewedGateSmoke = process.env.PENCHANT_SMOKE_STAGE_REVIEWED_RECOVERY === "1";
const stagingSparePhotoHeld = process.env.PENCHANT_SMOKE_STAGE_SPARE_PHOTO_HELD === "1";
const stagingPhotoReviewRace = process.env.PENCHANT_SMOKE_STAGE_PHOTO_REVIEW_RACE === "1";
const stagingCurrentPicksSmoke = process.env.PENCHANT_SMOKE_STAGE_CURRENT_PICKS === "1";
const stagingSetupAccountBoundary = process.env.PENCHANT_SMOKE_STAGE_SETUP_ACCOUNT_BOUNDARY === "1";
const stagingSetupMediaAccountBoundary = stagingSetupAccountBoundary && process.env.PENCHANT_SMOKE_STAGE_SETUP_MEDIA_ACCOUNT === "1";
const stageCollectionSignIn = process.env.PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN === "1";
const stageReturningPhotoSource = stageCollectionSignIn && process.env.PENCHANT_SMOKE_STAGE_RETURNING_PHOTO_SOURCE === "1";
const stageReturningPhotoHistory = stageReturningPhotoSource ||
  (stageCollectionSignIn && process.env.PENCHANT_SMOKE_STAGE_RETURNING_PHOTO_HISTORY === "1");
const stageCancelSignIn = stageCollectionSignIn && process.env.PENCHANT_SMOKE_STAGE_CANCEL_SIGNIN === "1";
const stageCollectionOnboarding = stageCollectionSignIn && process.env.PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING === "1";
const stageSetupPhotoLedger = stageCollectionOnboarding && process.env.PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER === "1";
const stageSetupPhotoRetryBudget = stageSetupPhotoLedger && process.env.PENCHANT_SMOKE_STAGE_SETUP_PHOTO_RETRY_BUDGET === "1";
const stageCategoryPhotoLedger = stageSetupPhotoLedger ||
  (stageCollectionOnboarding && process.env.PENCHANT_SMOKE_STAGE_CATEGORY_PHOTO_LEDGER === "1");
const stageBrandSetupBack = stageCollectionOnboarding && process.env.PENCHANT_SMOKE_STAGE_BRAND_SETUP_BACK === "1";
const stageCategoryReturn = stageReturningPhotoHistory || (stageCollectionOnboarding && !stageBrandSetupBack) ||
  (stageCollectionSignIn && process.env.PENCHANT_SMOKE_STAGE_CATEGORY_RETURN === "1");
const stagingFirstViewSmoke = process.env.PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER === "1";
const stagePhotoOnlySetup = stagingFirstViewSmoke && process.env.PENCHANT_SMOKE_STAGE_PHOTO_ONLY_SETUP === "1";
const stagingLedgerGuestSetup = stagePhotoOnlySetup && process.env.PENCHANT_SMOKE_LEDGER_GUEST_FIRST_SETUP === "1";
const stagingLedgerNarrowSetup = stagingLedgerGuestSetup && process.env.PENCHANT_SMOKE_LEDGER_GUEST_NARROW_SETUP === "1";
const guestOnboardingReturnSmoke = stageCollectionOnboarding || stagingFirstViewSmoke || skipTasteSetupSmoke || sparseOnboardingSmoke || onboardingResumeSmoke || onboardingStateRetrySmoke || onboardingRecoverySmoke || process.env.PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN === "1";
const guestListingReturnSmoke = guestOnboardingReturnSmoke || process.env.PENCHANT_SMOKE_GUEST_LISTING_RETURN === "1";
const replacedGridPhotoRace = process.env.PENCHANT_SMOKE_REPLACED_GRID_PHOTO_RACE === "1";
const searchFreshAccountBoundary = process.env.PENCHANT_SMOKE_SEARCH_FRESH_ACCOUNT_BOUNDARY === "1";
const searchFreshPhotosSmoke = process.env.PENCHANT_SMOKE_SEARCH_FRESH_PHOTOS === "1";
const searchRecoverySmoke = process.env.PENCHANT_SMOKE_SEARCH_RECOVERY === "1";
const historyRecoverySmoke = process.env.PENCHANT_SMOKE_HISTORY_RECOVERY === "1";
const historyAccountSwitchSmoke = process.env.PENCHANT_SMOKE_HISTORY_ACCOUNT_SWITCH === "1";
const historyBlockReturn = process.env.PENCHANT_SMOKE_HISTORY_BLOCK_RETURN === "1";
const historyLoadedPhoto = process.env.PENCHANT_SMOKE_HISTORY_LOADED_PHOTO === "1";
const historyUnavailableSmoke = process.env.PENCHANT_SMOKE_HISTORY_UNAVAILABLE === "1";
const historyTabClearSmoke = process.env.PENCHANT_SMOKE_HISTORY_TAB_CLEAR === "1";
const recentlyViewedSmoke = historyTabClearSmoke || historyAccountSwitchSmoke || historyUnavailableSmoke || historyRecoverySmoke || process.env.PENCHANT_SMOKE_RECENTLY_VIEWED === "1";
const savedEmptySmoke = process.env.PENCHANT_SMOKE_SAVED_EMPTY === "1";
const searchPrivacySmoke = process.env.PENCHANT_SMOKE_SEARCH_PRIVACY === "1";
const listingPriceSmoke = process.env.PENCHANT_SMOKE_LISTING_PRICE === "1";
const searchMetadataSmoke = process.env.PENCHANT_SMOKE_SEARCH_METADATA === "1";
const searchMetadataStall = searchMetadataSmoke && process.env.PENCHANT_SMOKE_SEARCH_METADATA_STALL === "1";
const searchPriceOrderSmoke = process.env.PENCHANT_SMOKE_SEARCH_PRICE_ORDER === "1";
const departmentReturnSmoke = process.env.PENCHANT_SMOKE_DEPARTMENT_RETURN === "1";
const browsePriceOrderSmoke = process.env.PENCHANT_SMOKE_BROWSE_PRICE_ORDER === "1";
const followStatusGuardSmoke = process.env.PENCHANT_SMOKE_FOLLOW_STATUS_GUARD === "1";
const sellerSearchRetrySmoke = process.env.PENCHANT_SMOKE_SELLER_SEARCH_RETRY === "1";
const reactionOwnershipSmoke = process.env.PENCHANT_SMOKE_REACTION_OWNERSHIP === "1";
const reportOwnershipSmoke = process.env.PENCHANT_SMOKE_REPORT_OWNERSHIP === "1";
const dwellViewerSmoke = process.env.PENCHANT_SMOKE_DWELL_VIEWER === "1";
const listingOwnershipSmoke = process.env.PENCHANT_SMOKE_LISTING_OWNERSHIP === "1";
const sellerFollowSessionSmoke = process.env.PENCHANT_SMOKE_SELLER_FOLLOW_SESSION === "1";
const sellerFollowRetryFocusSmoke = process.env.PENCHANT_SMOKE_SELLER_FOLLOW_RETRY_FOCUS === "1";
const sellerFollowersReturnSmoke = process.env.PENCHANT_SMOKE_SELLER_FOLLOWERS_RETURN === "1";
const sellerScrollReturnSmoke = process.env.PENCHANT_SMOKE_SELLER_SCROLL_RETURN === "1";
const creatorProfileDeadlineSmoke = process.env.PENCHANT_SMOKE_CREATOR_PROFILE_DEADLINE === "1";
const creatorPrivateReadFeedback = creatorProfileDeadlineSmoke && process.env.PENCHANT_SMOKE_CREATOR_PRIVATE_READ_FEEDBACK === "1";
const creatorCountDeadlineSmoke = process.env.PENCHANT_SMOKE_CREATOR_COUNT_DEADLINE === "1";
const sellerLoadRecoverySmoke = process.env.PENCHANT_SMOKE_SELLER_LOAD_RECOVERY === "1";
const sellerImpressionSmoke = process.env.PENCHANT_SMOKE_SELLER_IMPRESSIONS === "1";
const sellerPriceOrderSmoke = process.env.PENCHANT_SMOKE_SELLER_PRICE_ORDER === "1";
const creatorCaptionBrowse = process.env.PENCHANT_SMOKE_CREATOR_CAPTION_BROWSE === "1";
const creatorCaptionReturn = creatorCaptionBrowse && process.env.PENCHANT_SMOKE_CREATOR_CAPTION_RETURN === "1";
const creatorPhotoRefresh = creatorCaptionBrowse && process.env.PENCHANT_SMOKE_CREATOR_PHOTO_REFRESH === "1";
const creatorIdentitySeparation = process.env.PENCHANT_SMOKE_CREATOR_IDENTITY_SEPARATION === "1";
const creatorPhotoCredit = creatorIdentitySeparation && process.env.PENCHANT_SMOKE_CREATOR_PHOTO_CREDIT === "1";
const pendingBookmarkProbe = process.env.PENCHANT_SMOKE_BOOKMARK_PENDING_PROBE;
const bookmarkNavigation = process.env.PENCHANT_SMOKE_BOOKMARK_NAVIGATION === "1";
const bookmarkLostReceipt = process.env.PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT;
const bookmarkReceiptPrivateLedger = bookmarkLostReceipt === "ledger";
const postEditLostReceipt = process.env.PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT;
const captionEditConflict = process.env.PENCHANT_SMOKE_CAPTION_EDIT_CONFLICT === "1";
const pendingPostEdit = captionEditConflict && process.env.PENCHANT_SMOKE_PENDING_POST_EDIT;
const sellerEditSessionSmoke = process.env.PENCHANT_SMOKE_SELLER_EDIT_SESSION === "1";
const storeShareSmoke = process.env.PENCHANT_SMOKE_STORE_SHARE === "1";
const discoveryPresentation = process.env.PENCHANT_SMOKE_DISCOVERY_PRESENTATION === "1";
const photoLedNoLegacyPrice = process.env.PENCHANT_SMOKE_PHOTO_DISCOVERY_PRICE_FREE === "1";
const outboundIntentSmoke = process.env.PENCHANT_SMOKE_OUTBOUND_INTENT === "1";
const sourceSessionSmoke = process.env.PENCHANT_SMOKE_SOURCE_SESSION === "1";
const storeRetrySmoke = outboundIntentSmoke || process.env.PENCHANT_SMOKE_STORE_RETRY === "1";
const savedRecoverySmoke = process.env.PENCHANT_SMOKE_SAVED_RECOVERY === "1";
const reactionReadGuardSmoke = process.env.PENCHANT_SMOKE_REACTION_READ_GUARD === "1";
const savedReadDeadlineSmoke = process.env.PENCHANT_SMOKE_SAVED_READ_DEADLINE === "1";
const savedReadRetrySmoke = process.env.PENCHANT_SMOKE_SAVED_READ_RETRY === "1";
const searchFilterEscape = process.env.PENCHANT_SMOKE_SEARCH_FILTER_ESCAPE === "1";
const sparseBrandJourney = process.env.PENCHANT_SMOKE_SPARSE_BRAND_JOURNEY === "1";
const retiredBrandPath = "/brand/" + encodeURIComponent("Fixture Retired Brand");
const browseRecoverySmoke = process.env.PENCHANT_SMOKE_BROWSE_RECOVERY === "1";
const clearOptionalDetailsSmoke = process.env.PENCHANT_SMOKE_CLEAR_OPTIONAL_DETAILS === "1";
const sourceRecheckSmoke = clearOptionalDetailsSmoke && process.env.PENCHANT_SMOKE_SOURCE_RECHECK === "1";
const savedCaptionWorkshop = process.env.PENCHANT_SMOKE_SAVED_CAPTION_WORKSHOP === "1";
const creatorPhotoFeedback = process.env.PENCHANT_SMOKE_CREATOR_PHOTO_FEEDBACK === "1";
const creatorPhotoPath = creatorPhotoFeedback || process.env.PENCHANT_SMOKE_CREATOR_PHOTO_PATH === "1";
const workshopCategoryHandoff = creatorPhotoPath || savedCaptionWorkshop || process.env.PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF === "1";
const workshopFirstCategoryPhoto = workshopCategoryHandoff && process.env.PENCHANT_SMOKE_WORKSHOP_EMPTY_CATEGORY === "1";
const workshopRestoreUnavailableSave = workshopFirstCategoryPhoto && process.env.PENCHANT_SMOKE_WORKSHOP_RESTORE_SAVE === "1";
const workshopRestorePhotoLibraries = workshopRestoreUnavailableSave && process.env.PENCHANT_SMOKE_WORKSHOP_RESTORE_HISTORY === "1";
const collectionCaptionSearch = process.env.PENCHANT_SMOKE_COLLECTION_CAPTION_SEARCH === "1";
const populatedCollectionRefresh = collectionCaptionSearch && process.env.PENCHANT_SMOKE_POPULATED_COLLECTION_REFRESH === "1";
const sparseRelatedEscape = process.env.PENCHANT_SMOKE_SPARSE_RELATED_ESCAPE === "1";
const collectionFreshPhotos = process.env.PENCHANT_SMOKE_COLLECTION_FRESH_PHOTOS === "1";
const discoveryRankingSmoke = process.env.PENCHANT_SMOKE_DISCOVERY_RANKING === "1";
const catalogDeadlineSmoke = process.env.PENCHANT_SMOKE_CATALOG_READ_DEADLINE === "1";
const sellerBlockWriteReceipt = process.env.PENCHANT_SMOKE_SELLER_BLOCK_WRITE_RECEIPT === "1";
const sellerBlockReadDeadline = process.env.PENCHANT_SMOKE_SELLER_BLOCK_READ_DEADLINE === "1";
const feedRecoverySmoke = process.env.PENCHANT_SMOKE_FEED_RECOVERY === "1";
const buyerFeedSafeRecovery = process.env.PENCHANT_SMOKE_BUYER_FEED_SAFE_RECOVERY === "1";
const feedRecoveryPrivateLedger = feedRecoverySmoke && process.env.PENCHANT_SMOKE_FEED_RECOVERY_PRIVATE_LEDGER === "1";
const emptyFeedFreshPhotosSmoke = process.env.PENCHANT_SMOKE_EMPTY_FEED_FRESH_PHOTOS === "1";
const emptyFeedSmoke = process.env.PENCHANT_SMOKE_EMPTY_FEED === "1";
const followingRefreshSmoke = process.env.PENCHANT_SMOKE_FOLLOWING_REFRESH === "1";
const followingReadDeadline = process.env.PENCHANT_SMOKE_FOLLOWING_READ_DEADLINE === "1";
const followingPrivateLedger = followingReadDeadline && process.env.PENCHANT_SMOKE_FOLLOWING_PRIVATE_LEDGER === "1";
const followingTouchLedger = followingPrivateLedger && process.env.PENCHANT_SMOKE_FOLLOWING_TOUCH_LEDGER === "1";
const followingRecoverySmoke = process.env.PENCHANT_SMOKE_FOLLOWING_RECOVERY === "1";
const followingDiscoverySmoke = process.env.PENCHANT_SMOKE_FOLLOWING_DISCOVERY === "1";
const catalogRaceSmoke = process.env.PENCHANT_SMOKE_CATALOG_RACE === "1";
const profileReturnSmoke = process.env.PENCHANT_SMOKE_PROFILE_RETURN === "1";
const profileControlsSmoke = process.env.PENCHANT_SMOKE_PROFILE_CONTROLS === "1";
const profileReadDeadline = process.env.PENCHANT_SMOKE_PROFILE_READ_DEADLINE === "1";
const pendingAuthProbe = process.env.PENCHANT_SMOKE_PENDING_AUTH_PROBE;
const editProfileReadDeadline = process.env.PENCHANT_SMOKE_EDIT_PROFILE_READ_DEADLINE === "1";
const editProfilePrivateLedger = editProfileReadDeadline && process.env.PENCHANT_SMOKE_EDIT_PROFILE_PRIVATE_LEDGER === "1";
const editProfileAccountBoundary = process.env.PENCHANT_SMOKE_EDIT_PROFILE_ACCOUNT_BOUNDARY === "1";
const editProfilePendingSave = process.env.PENCHANT_SMOKE_EDIT_PROFILE_PENDING_SAVE;
const editProfilePendingRejection = editProfilePendingSave === "reject";
const editProfilePendingLedger = editProfilePendingSave === "ledger";
const profileRetrySmoke = process.env.PENCHANT_SMOKE_PROFILE_RETRY === "1";
const reportKeyboardSmoke = process.env.PENCHANT_SMOKE_REPORT_KEYBOARD === "1";
const feedOptionsSmoke = process.env.PENCHANT_SMOKE_FEED_OPTIONS === "1";
const feedImpressionSmoke = process.env.PENCHANT_SMOKE_FEED_IMPRESSIONS === "1";
const gridImpressionSmoke = process.env.PENCHANT_SMOKE_GRID_IMPRESSIONS === "1";
const authorReviewAccountBoundary = process.env.PENCHANT_SMOKE_AUTHOR_REVIEW_ACCOUNT_BOUNDARY === "1";
const authorReviewRefreshSmoke = process.env.PENCHANT_SMOKE_AUTHOR_REVIEW_REFRESH === "1";
const authorPhotoReviewSmoke = authorReviewAccountBoundary || authorReviewRefreshSmoke || process.env.PENCHANT_SMOKE_AUTHOR_PHOTO_REVIEW === "1";
const moderatedPhotoSmoke = process.env.PENCHANT_SMOKE_MODERATED_PHOTO === "1";
const listingPhotoRetrySmoke = process.env.PENCHANT_SMOKE_LISTING_PHOTO_RETRY === "1";
const photoImagePrivateFeedback = listingPhotoRetrySmoke && process.env.PENCHANT_SMOKE_PHOTO_IMAGE_PRIVATE_FEEDBACK === "1";
const listingPhotoRetryFocus = listingPhotoRetrySmoke && process.env.PENCHANT_SMOKE_LISTING_PHOTO_RETRY_FOCUS === "1";
const listingPhotoDeadline = listingPhotoRetrySmoke && process.env.PENCHANT_SMOKE_LISTING_PHOTO_DEADLINE === "1";
const photoRetrySmoke = process.env.PENCHANT_SMOKE_FEED_PHOTO_RETRY === "1";
const listingRetryKeyboardFocus = process.env.PENCHANT_SMOKE_LISTING_RETRY_KEYBOARD_FOCUS === "1";
const listingRecoverySmoke = process.env.PENCHANT_SMOKE_LISTING_RECOVERY === "1";
const photoPrivateReadFeedback = listingRecoverySmoke ? process.env.PENCHANT_SMOKE_PHOTO_PRIVATE_READ_FEEDBACK : undefined;
const privateViewerDigest = process.env.PENCHANT_SMOKE_PRIVATE_VIEWER_DIGEST === "1";
const browseBackSmoke = process.env.PENCHANT_SMOKE_BROWSE_BACK === "1";
const listingMobileSmoke = process.env.PENCHANT_SMOKE_LISTING_MOBILE === "1";
const relatedCaptionPreview = listingMobileSmoke && process.env.PENCHANT_SMOKE_RELATED_CAPTION_PREVIEW === "1";
const relatedThumbRecovery = listingMobileSmoke && process.env.PENCHANT_SMOKE_RELATED_THUMB_RECOVERY === "1";
const photoRecoveryJourney = relatedThumbRecovery && process.env.PENCHANT_SMOKE_PHOTO_RECOVERY_JOURNEY === "1";
const heldRelatedThumbJourney = photoRecoveryJourney && process.env.PENCHANT_SMOKE_HELD_RELATED_THUMB === "1";
const missingListingId = "00000000-0000-4000-8000-000000000099";
const photoReplacementSmoke = process.env.PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT === "1";
const combinedPhotoSmoke = photoReplacementSmoke && privatePhotoSmoke;
const replacementHeldReceipt = photoReplacementSmoke && process.env.PENCHANT_SMOKE_STAGING_REPLACEMENT_HELD_RECEIPT === "1";
const replacementLostAck = replacementHeldReceipt || (photoReplacementSmoke && process.env.PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK === "1");
const taggedReplacement = photoReplacementSmoke && process.env.PENCHANT_SMOKE_TAGGED_REPLACEMENT === "1";
const stagingIndicatorSmoke = process.env.PENCHANT_SMOKE_STAGING_INDICATOR === "1";
const stagingGuestSearchSmoke = stagingFirstViewSmoke || process.env.PENCHANT_SMOKE_STAGING_GUEST_SEARCH === "1";
const stagingGuestFollowingReturn = process.env.PENCHANT_SMOKE_STAGING_GUEST_FOLLOWING_RETURN === "1";
const stagingGuestFeedSmoke = process.env.PENCHANT_SMOKE_STAGING_GUEST_FEED === "1";
const stagingGuestListingSmoke = process.env.PENCHANT_SMOKE_STAGING_GUEST_LISTING === "1";
const mockStagingHost = stagingGuestCreator || stageCollectionSignIn || stageBrowserHeicDraft || stagingGuestSearchSmoke || stagingSetupDiagnosticSmoke || stagingGuestFeedSmoke || stagingGuestListingSmoke || stagingIndicatorSmoke || privatePhotoSmoke || sellerAccentSmoke || photoReplacementSmoke;
const brandEncodingSmoke = process.env.PENCHANT_SMOKE_BRAND_ENCODING === "1";
const searchFollowSmoke = process.env.PENCHANT_SMOKE_SEARCH_FOLLOW === "1";
const authShortViewportSmoke = process.env.PENCHANT_SMOKE_AUTH_SHORT_VIEWPORT === "1";
const signupConfirmationSmoke = process.env.PENCHANT_SMOKE_SIGNUP_CONFIRMATION === "1";
const authAttemptFeedbackSmoke = process.env.PENCHANT_SMOKE_AUTH_ATTEMPT_FEEDBACK === "1";
const requiredAccountSetupSmoke = process.env.PENCHANT_SMOKE_REQUIRED_ACCOUNT_SETUP === "1";
const signInRequiredSmoke = process.env.PENCHANT_SMOKE_SIGN_IN_REQUIRED === "1";
const feedWordmarkScroll = process.env.PENCHANT_SMOKE_FEED_WORDMARK_SCROLL === "1";
const appAccountHistory = process.env.PENCHANT_SMOKE_ACCOUNT_GATE === "history";
const appAccountGateSmoke = process.env.PENCHANT_SMOKE_ACCOUNT_GATE === "1" || appAccountHistory;
const signOutRetrySmoke = process.env.PENCHANT_SMOKE_SIGN_OUT_RETRY === "1";
const passwordSmoke = process.env.PENCHANT_SMOKE_PASSWORD_VISIBILITY === "1";
const repo = fileURLToPath(new URL("..", import.meta.url));
const missingSellerId = "00000000-0000-4000-8000-000000000099";
const returnNextPhotoId = "00000000-0000-4000-8000-000000000098";
const returnOtherPhotoId = "00000000-0000-4000-8000-000000000099";
const returnNextPhotoCaption = "The clamps finally have their own spot.";
const returnOtherPhotoCaption = "My new worktable fits beside the window.";
const returnNextPhotoTitle = "Fixture Workshop Clamp Rack";
const returnOtherPhotoTitle = "Fixture Another Creator’s Worktable";
const routes = new Set(["/" + returnNextPhotoId, "/" + returnOtherPhotoId, `/seller/${commerceCreatorId}`, `/${publishedSellerListingId}`, `/edit/${publishedSellerListingId}`, retiredBrandPath, "/", "/profile", "/recently-viewed", "/edit-profile", "/seller-follows", "/seller-followers", "/seller-following", "/shoe-brands", "/category/shoes", "/sign-in", "/search", "/categories", "/category/accessories", `/brand/${encodeURIComponent(sellerName)}`, "/category/all", "/category/automotive", "/category/home", "/category/electronics", "/upload", "/delete-account", "/onboarding", `/${productId}`, `/${otherProductId}`, `/${missingListingId}`, `/seller/${sellerId}`, `/seller/${missingSellerId}`, `/${ownedEditListingId}`, `/edit/${productId}`, `/edit/${otherProductId}`, `/edit/${ownedEditListingId}`]);
if (process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_FOCUS === "1" || studioReceiptReturningViewer || studioPartialTagReturningViewer) {
  routes.add(`/${studioKeyboardReceiptFixtureId}`);
  routes.add(`/edit/${studioKeyboardReceiptFixtureId}`);
}
if (taggedComposer === "food-drink-pilot") routes.add("/category/food-drink");
if (foodDrinkPublish) routes.add("/" + foodDrinkPostId);
if (foodDrinkDirectReview) routes.add("/" + foodDrinkPendingId);
if (starterCappedViewerSmoke || ["photo-barcode-viewer", "photo-barcode-label-retry-viewer", "photo-barcode-label-retry-source", "photo-barcode-label-retry-size-viewer", "photo-barcode-label-retry-size-touch", "unlisted-photo-only-viewer", "unlisted-photo-category-viewer"].includes(taggedComposer)) routes.add(`/${taggedPhotoDiscoveryFixtureId}`);
if (withdrawCappedSourceSmoke || ["photo-barcode-label-retry-source", "unlisted-photo-category-viewer"].includes(taggedComposer)) routes.add(`/edit/${taggedPhotoDiscoveryFixtureId}`);
if (process.env.PENCHANT_SMOKE_TAGGED_PRODUCT_BROWSE === "1") {
  routes.add(`/tagged/${taggedBrowseProductFixtureId}`);
  routes.add(`/${taggedBrowseSiblingFixtureId}`);
  if (process.env.PENCHANT_SMOKE_ADJACENT_TAG_PHOTOS === "1") routes.add(`/${taggedBrowseNextFixtureId}`);
}
if (brandEncodingSmoke) {
  for (const b of literalBrandFixtures) {
    const encoded = encodeURIComponent(b.brand);
    routes.add(`/brand/${encoded}`);
    routes.add(`/brand/${encoded.replaceAll("%26", "&")}`);
  }
}
const exerciseAccountDeletion = process.env.PENCHANT_SMOKE_ACCOUNT_DELETION !== "off";
const mimeTypes = {
  ".css": "text/css",
  ".html": "text/html",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

function exportWeb(dir, origin, tempRoot) {
  const child = spawn(process.execPath, [
    join(repo, "node_modules/expo/bin/cli"), "export", "--platform", "web",
    "--output-dir", dir, "--max-workers", process.env.PENCHANT_METRO_WORKERS === "1" ? "1" : "2", "--clear",
  ], {
    cwd: repo,
    env: {
      ...offlineFixtureParentEnvironment(process.env, { isolateTemp: true }),
      TMPDIR: tempRoot,
      TEMP: tempRoot,
      TMP: tempRoot,
      CI: "1",
      EXPO_OFFLINE: "1",
      EXPO_NO_TELEMETRY: "1",
      EXPO_NO_DOTENV: "1",
      EXPO_PUBLIC_SUPABASE_URL: origin,
      EXPO_PUBLIC_SUPABASE_ANON_KEY: "offline-test-only",
      ...(feedWordmarkScroll ? { EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY: "1" } : {}),
      ...((appAccountGateSmoke || shareAccountPostSmoke) ? { EXPO_PUBLIC_PENCHANT_REQUIRE_APP_ACCOUNT: "1" } : {}),
      ...(feedCollectionHold ? {
        EXPO_PUBLIC_PENCHANT_FEED_COLLECTION_HOLD: "1", EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1",
      } : {}),
      ...(categoryCollectionHold ? { EXPO_PUBLIC_PENCHANT_CATEGORY_COLLECTION_HOLD: "1" } : {}),
      ...(discoverWebDoubleTap ? { EXPO_PUBLIC_PENCHANT_DISCOVER_WEB_DOUBLE_TAP_LIKE: "1" } : {}),
      ...(feedDoubleTap ? { EXPO_PUBLIC_PENCHANT_FEED_DOUBLE_TAP_LIKE: "1" } : {}),
      ...(process.env.PENCHANT_SMOKE_TYPED_WALL_GESTURES === "1" ? {
        EXPO_PUBLIC_PENCHANT_DISCOVER_WEB_DOUBLE_TAP_LIKE: "1", EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1",
        EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_HOLD: "1", EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS: "1",
        EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS: "1",
      } : {}),
      ...(categoryPhotoWall || categoryPhotoGestures ? { EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_WALL: "1" } : {}),
      ...(categoryPhotoGestures ? { EXPO_PUBLIC_PENCHANT_CATEGORY_PHOTO_GESTURES: "1" } : {}),
      ...(centeredCategorySelection ? { EXPO_PUBLIC_PENCHANT_CENTERED_CATEGORY_SELECTION: "1" } : {}),
      ...(feedCollectionWebDrag ? { EXPO_PUBLIC_PENCHANT_FEED_COLLECTION_WEB_DRAG: "1" } : {}),
      ...(collectionWebDrag || process.env.PENCHANT_SMOKE_TYPED_WALL_DRAG === "1" ? { EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_WEB_DRAG: "1" } : {}),
      ...(independentCollections ? { EXPO_PUBLIC_PENCHANT_INDEPENDENT_PRIVATE_COLLECTIONS: "1" } : {}),
      ...(profileCollections ? { EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS: "1" } : {}),
      ...(discoverCollectionHold ? {
        EXPO_PUBLIC_PENCHANT_DISCOVER_COLLECTION_HOLD: "1", EXPO_PUBLIC_PENCHANT_PAGED_DISCOVER: "1",
        EXPO_PUBLIC_PENCHANT_PAGED_PHOTO_WALL: "1",
      } : {}),
      ...(taggedComposer === "food-drink-pilot" ? { EXPO_PUBLIC_PENCHANT_FOOD_DRINK_DISCOVERY: "1" } : {}),
      ...(localWebLabelReview ? { EXPO_PUBLIC_PENCHANT_LOCAL_WEB_LABEL: "1" } : {}),
      ...(process.env.PENCHANT_SMOKE_PAGED_DISCOVER === "1" ? { EXPO_PUBLIC_PENCHANT_PAGED_DISCOVER: "1" } : {}),
      ...(process.env.PENCHANT_SMOKE_PAGED_DISCOVER_WALL === "1" ? { EXPO_PUBLIC_PENCHANT_PAGED_PHOTO_WALL: "1" } : {}),
      ...(taggedComposer || taggedReplacement || photoLedNoLegacyPrice || detailPrivateListsSmoke ? { EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1" } : {}),
      ...(captionAfterUnreadableBarcode || ["photo-barcode", "photo-barcode-brand", "photo-barcode-label", "photo-barcode-label-retry", "photo-barcode-label-retry-viewer", "photo-barcode-label-retry-source", "photo-barcode-label-retry-size-viewer", "photo-barcode-label-retry-size-touch", "photo-barcode-viewer", "photo-scan-boundary", "separate-label-session-boundary"].includes(taggedComposer) ? { EXPO_PUBLIC_PENCHANT_RETAIL_BARCODE_FIXTURE: "1" } : {}),
      ...(taggedComposer === "caption-backup" || ["matching", "different"].includes(process.env.PENCHANT_SMOKE_STUDIO_RECOVERED_CAPTION_BACKUP) ? { EXPO_PUBLIC_PENCHANT_CAPTION_BACKUP_FIXTURE: "1" } : {}),
      ...(studioReceiptRestartReview || studioReceiptFreshReview || studioRestartDuringWrite || process.env.PENCHANT_SMOKE_PROBE_DEFINITE_TAG_MARKER === "1" ? { EXPO_PUBLIC_PENCHANT_PUBLISH_REVIEW_FIXTURE: "1" } : {}),
      ...(stagingIndicatorSmoke ? { EXPO_PUBLIC_PENCHANT_PILOT_LAUNCH_SOURCE: "clean:0123456789ab" } : {}),
      ...(stagedWebJpegDerivative ? { EXPO_PUBLIC_PENCHANT_STAGING_WEB_JPEG_DERIVATIVE: "1" } : {}),
      ...(skipTasteSetupSmoke || coldStartPilot || taggedGallerySetupSmoke ? { EXPO_PUBLIC_OPTIONAL_TASTE_SETUP: "1" } : {}),
      ...(taggedComposer === "caption-edit" || draftAccountBoundary || creatorCaptionBrowse || clearOptionalDetailsSmoke || collectionCaptionSearch || workshopCategoryHandoff || relatedCaptionPreview || stageBrowserHeicDraft || captionPilot || captionFallbackSmoke || sharePublicCaptionSmoke || feedCaptionSmoke || captionEditConflict || postEditLostReceipt ? { EXPO_PUBLIC_PHOTO_POST_CAPTIONS: "1" } : {}),
      ...(stageUploadDetailsLedger || unreadableBarcodeLedger || withdrawnShareLedger || taggedComposer === "discovery-retry-ledger" || process.env.PENCHANT_SMOKE_STUDIO_CATALOG_GAP_LEDGER === "1" || Boolean(process.env.PENCHANT_SMOKE_GALLERY_SOURCE_LEDGER) || studioReminderLedger || process.env.PENCHANT_SMOKE_STUDIO_STARTER_REVIEW_FEEDBACK === "1" || process.env.PENCHANT_SMOKE_STUDIO_RETIRED_TAG_LEDGER === "1" || stageCategoryPhotoLedger || creatorPhotoFeedback || ledgerSmoke || photoLedPilot || sharedPostHeldCatalogLedger || followingPrivateLedger || feedRecoveryPrivateLedger || buyerFeedSafeRecovery || creatorPrivateReadFeedback || photoPrivateReadFeedback === "on" || privateViewerDigest || photoImagePrivateFeedback || ["retry-ledger", "retry-ledger-history"].includes(olderDirectPhoto ?? "") || stagingLedgerGuestSetup || editProfilePrivateLedger || editProfilePendingLedger || pendingPostEdit === "ledger" || bookmarkReceiptPrivateLedger ? { EXPO_PUBLIC_ENABLE_LEDGER: "1" } : {}),
      ...(sharePublicPostSmoke || shareNewCreatorPhoto || olderDirectPhoto ||
        process.env.PENCHANT_SMOKE_CATEGORY_WALL_COLLECTION_CONTINUITY === "1" || process.env.PENCHANT_SMOKE_COLLECTION_PHOTO_RETRY === "1"
        ? { EXPO_PUBLIC_POST_SHARE_ORIGIN: "https://penchant-share-test.example.invalid" } : {}),
      ...(privatePhotoSmoke ? { EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1" } : {}),
      ...(photoReplacementSmoke || stageAuthorPendingText ? { EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1" } : {}),
      ...(sellerAccentSmoke ? { EXPO_PUBLIC_ENABLE_ACCENT_SELLER_SEARCH: "1" } : {}),
      ...(sellerIndexTrialSmoke ? {
        EXPO_PUBLIC_ENABLE_STAGING_SELLER_INDEX_TRIAL: "1",
        EXPO_PUBLIC_STAGING_SELLER_INDEX_TRIAL_VIEWER_ID: "00000000-0000-4000-8000-000000000001",
      } : {}),
      ...(exerciseAccountDeletion ? { EXPO_PUBLIC_ENABLE_ACCOUNT_DELETION: "1" } : {}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
  }
  let expired = false;
  const timer = setTimeout(() => {
    expired = true;
    child.kill();
  }, FIXTURE_WEB_EXPORT_LIMIT_MS);
  return once(child, "close").then(([exitCode, signal]) =>
    verifyWebExportReceipt({ directory: dir, exitCode, signal, expired, output })
  ).finally(() => clearTimeout(timer));
}

test(discoveryPhotoRecovery
  ? "a decorative category outage and a Feed photo failure recover without taking any account action"
  : creatorDisplayNameChoice
  ? "a new creator chooses a public name rather than publishing private account details"
  : phoneTabSymbols
  ? "all five phone-shaped tabs show distinct icons while preserving labeled navigation"
  : categoryCoverFallback
  ? "a missing category cover leaves a readable, keyboard-accessible route into photo discovery"
  : pendingAuthProbe
  ? "a delayed sign-in keeps the exact return path and only retries on a deliberate second submit"
  : stagingLedgerNarrowSetup
  ? "a narrow phone-shaped guest Ledger entry can complete photo-only setup without clipped primary controls"
  : stagingLedgerGuestSetup
  ? "a guest Ledger sign-in completes photo-only setup, returns to Search, and never sends feedback for the viewer"
  : sourceRecheckSmoke
  ? "a viewer can check a cleared optional source on the open photo without a reload or an accidental link attempt"
  : clearOptionalDetailsSmoke
  ? "the author can clear optional commerce details while another viewer keeps the same photo in Saved"
  : stageSetupPhotoLedger
  ? "an authenticated viewer can report a setup blocker privately before finishing, and later saves only by choice"
  : stageCategoryPhotoLedger
  ? "a first-time category viewer intentionally saves a photo and can opt into one private feedback receipt"
  : stageBrandSetupBack
  ? "one Back from a brand after first-time Staging setup returns to discovery instead of a duplicate brand"
  : stageReturningPhotoSource
  ? "a returning viewer can open a real fixture photo, keep a Save, and choose an exact optional source after re-entry"
  : stageReturningPhotoHistory
  ? "returning Staging viewers explicitly choose local photo history and saves independently across sign-out"
  : stageCancelSignIn
  ? "a viewer can leave a gated sign-in and use an internal Back path without signing in or saving"
  : stageCollectionSignIn
  ? stageCollectionOnboarding
    ? "a gated Staging category returns after required setup without carrying a guest search"
    : stageCategoryReturn ? "a returning Staging viewer gets a fresh category after sign-in"
      : "a gated Staging brand returns after sign-in without an automatic Save"
  : stageAuthorPendingText
  ? "a real fixture photo save and pending review survive an independent title edit without exposing replacement"
  : stageBrowserHeicDraft
  ? "a browser HEIC fallback preserves the photo story and publishes exactly one compatible JPEG after retry"
  : discoveryRankingSmoke
  ? "Home and Search share personalized discovery and reset to guest ranking on sign-out"
  : followingRefreshSmoke
  ? "Following reloads new posts and recovers inline without reloading the entire app or changing a follow"
  : followingTouchLedger
  ? "a narrow touch viewer can report and recover a stalled Following feed privately"
  : followingPrivateLedger
  ? "a viewer reports a stalled Following feed privately and retries without losing Saved"
  : followingReadDeadline
  ? "an unanswered Following read can retry without changing Saved or adding recommendations"
  : followingRecoverySmoke
  ? "Following can recover its read outage or switch to For You without changing follows"
  : followingDiscoverySmoke && guestOnboardingReturnSmoke
  ? "Following stays selected through sign-in and required onboarding"
  : skipTasteSetupSmoke
  ? "a sparse first-time setup can be skipped without inventing picks or losing the original action"
  : sharedPostHeldCatalogLedger
  ? "an invitee reports a real isolated Search interruption privately and returns to find and keep a new photo"
  : sharedPostHeldCoreCatalog
  ? "an invitee gets retry after a withheld core Search read while the new author’s photo remains available"
  : sharedPostAuthoredAlternative
  ? "an invitee recovers from a lost photo and interrupted Search by finding and keeping a newly authored photo"
  : sharedPostCaptionAlternative
  ? "an invited viewer can recover from an unavailable photo by finding another by its public caption"
  : sharedPostEmptyDiscovery
  ? "a cold invite leads to honest empty discovery, then an independently saved replacement"
  : sharedPostFindAnother
  ? "an invitee can find and save a different photo when the original is no longer visible"
  : sharedPostFocusColdSearch
  ? "a withdrawn cold invite hands keyboard focus to Search without carrying an old query"
  : sharedPostPointerColdSearch
  ? "pointer activation of a withdrawn cold invite does not auto-focus Search"
  : shareNewCreatorPhoto
  ? "an author can share the photo they actually published and a separate guest sees its exact story without a retailer"
  : sharedPostRevokedDuringSignIn
  ? "an invited photo hidden during sign-in has no accessible caption or Save until it is visible again"
  : sharedPostDelayedAuth
  ? sharedPostHeldCatalogLedger
    ? "a late invite sign-in hides a withdrawn photo and permits private Search recovery before an explicit Save"
    : "a delayed sign-in returns to the same photo-first invite without automatically saving or opening a store"
  : sharedPostGuestSave
  ? "an invited guest sees the original photo, then signs in and chooses to save without any retailer visit"
  : sharePublicPostSmoke
  ? "a guest-verified PENCHANT post link is distinct from the store, and denied photos are not shared"
  : studioPrivateFeedback
  ? "private Studio feedback recovers a lost receipt without exposing or publishing the photo draft"
  : ledgerSessionBoundary
  ? "a late Ledger receipt cannot restore the previous signed-in session’s feedback draft"
  : ledgerGuestPhotoDefaultReturn
  ? "Ledger sign-in from a direct photo carries no photo identifier"
  : ledgerGuestProfileReturn
  ? "guest Ledger sign-in returns to Profile with no automatic draft or write"
  : ledgerGuestSearchReturn
  ? "guest Ledger sign-in returns to Search without carrying a query or opening a draft"
  : ledgerNetworkDeadline
  ? "Ledger unlocks a stalled send while preserving draft and single private receipt"
  : ledgerSmoke
  ? "Ledger accepts private feedback only from signed-in visitors and keeps failed drafts"
  : historyCaptionSearch
  ? "opt-in history finds a previously viewed public caption without importing or removing Saves"
  : creatorViewingHistory
  ? "a new creator photo enters the viewer’s history only after consent; clearing history keeps deliberate Saves"
  : creatorFreshSearchSmoke
  ? "a returning viewer refreshes stale Search for a new published photo, then saves and revisits the same photo"
  : creatorSavedReturnSmoke
  ? "a returning viewer finds a genuinely new photo, keeps multiple Saves through a read interruption, and removes only the selected photo"
  : communitySafetyPilot && creatorPublishReturnSmoke
  ? "blocking hides all followed creator’s photos after refresh and reopening without losing earlier saves"
  : communitySafetyPilot
  ? "the first community viewer can report or block a creator without losing Saved or private feedback"
  : creatorPublishReturnSmoke
  ? "two creator sessions publish different photos and only the followed creator appears on the viewer’s return"
  : creatorReturnSmoke
  ? "a returning viewer sees the followed creator’s new photo without following another creator"
  : creatorSearchCommunityPilot
  ? "creator discovery returns to Search and accepts private feedback without source identifiers"
  : socialCommunityPilot
  ? "the first creator earns a returning follower without requiring a retailer click"
  : captionEditSavedRefresh
  ? "refreshing Saved finds the actual revised caption without losing the original bookmark"
  : captionEditCollection
  ? "a viewer refreshes Home after an actual caption edit and keeps the same photo in Saved"
  : captionEditContinuity
  ? "a viewer refreshes an actual edited caption and keeps the same photo in Saved"
  : coldStartPilot
  ? "an empty community can admit its first creator and turn the first photo into private viewer feedback"
  : captionSearchSmoke
  ? "Search matches words in approved visible photo captions without revealing pending or covered ones"
  : feedCaptionSmoke
  ? "the Feed previews approved photo stories without displaying pending, covered, or hidden captions"
  : savedCaptionSchemaFallback
  ? "Saved still searches bookmarked titles when the optional caption column is missing"
  : captionFallbackSmoke
  ? "an older database without captions still serves existing photo posts"
  : captionPilot
  ? "a creator’s photo story survives publishing, editing and another viewer’s Saved"
  : photoLedPilot
  ? "photo-led pilot: create, discover, recover a Save, and report a blocker privately"
  : commerceJourney
  ? "a viewer finds, saves and reopens an unbranded post, then optionally opens its external link"
  : sellerFirstListing
  ? "a new seller confirms sign-up, finishes setup, and opens their first confirmed listing"
  : studioReviewAccountSwitch
  ? "a saved post does not submit its delayed photo review from a different signed-in account"
  : sellerReceiptAccountSwitchSmoke
  ? "a late earlier-post read cannot reach a different account’s Studio draft"
  : sellerReceiptRecoverySmoke
  ? "the creator can find an already-published photo after losing its reply without retrying the publish"
  : draftAccountBoundary
  ? "a cancelled replacement and a delayed upload stay with the draft owner while a second creator posts independently"
  : pickerNavigationBoundary
  ? "leaving Studio retires an open chooser without losing the previous draft or using its late selection"
  : pendingPhotoPublishSmoke
  ? "Studio holds publish during a replacement and an abandoned chooser cannot displace the selected photo"
  : studioPublishProgress
  ? "Studio distinguishes image upload, pending post save, and the actual saved receipt"
  : sellerPublishSmoke
  ? "Upload preserves draft recovery and never retries or discards without the seller’s choice"
  : uploadValidationSmoke
  ? "Upload associates draft validation errors with the controls that fix them"
  : savedActionsSmoke
  ? "Saved supports a scoped remove, failed delete recovery, and explicit undo"
  : savedOrderSmoke
  ? "Saved displays products in bookmark order rather than listing order"
  : savedUnavailableSmoke
  ? "prior Saves are not called empty when photos are hidden, and do not expose unavailable content"
  : savedPhotoRetrySmoke
  ? "Saved retries a failed public photo without changing the existing bookmark"
  : savedCollectionSmoke
  ? "Saved searches only visible saved listings with accents and category filters"
  : creatorPrivateReadFeedback
  ? "a creator outage offers private feedback to signed-in viewers and aggregates only the reported symptom"
  : creatorProfileDeadlineSmoke
  ? "a stalled creator catalog can retry without showing a late or unverified photo grid"
  : creatorCountDeadlineSmoke
  ? "creator posts stay browsable while a follower count stalls and its late reply is ignored"
  : sellerFollowSessionSmoke
  ? "a seller follow list discards the old viewer’s rows and pending requests after sign-out"
  : sellerFollowRetryFocusSmoke
  ? "seller follow-list retries keep keyboard focus and restore it on recovery"
  : sellerFollowersReturnSmoke
  ? "Back restores the focused follower row without switching tabs"
  : sellerScrollReturnSmoke
  ? "seller Back retains the listing scroll position on a short screen"
  : sellerLoadRecoverySmoke
  ? "seller Back stays available while loading, and a failed seller can be retried"
  : sellerImpressionSmoke
  ? "seller listing impressions count once on return, and again on a fresh visit"
  : creatorPhotoCredit
  ? "photo detail credits the actual creator above the separate brand without waiting for a profile"
  : creatorIdentitySeparation
  ? "a brand stays separate from creator identity when the profile is missing or unnamed"
  : creatorPhotoRefresh
  ? "creator refresh preserves a caption search, drops unverifiable results, and provides keyboard recovery"
  : creatorCaptionReturn
  ? "creator Back keeps the search and restores usable focus after a caption changes or is withdrawn"
  : creatorCaptionBrowse
  ? "creator profile search finds only its own approved public photo captions and restores focus"
  : sellerPriceOrderSmoke
  ? "seller profiles sort by price without changing search or listing visibility"
  : pendingPostEdit
  ? "an uncertain caption save stays pending until one reply and cannot overwrite a newer caption"
  : pendingBookmarkProbe
  ? "bookmark controls announce an in-flight Save and Remove without blocking Likes or inventing a receipt"
  : bookmarkNavigation
  ? "a Save crosses Feed and detail while a different pending bookmark keeps its own confirmation"
  : bookmarkNavigation
  ? "Feed-to-photo bookmark navigation preserves each pending action and both confirmed bookmarks"
  : bookmarkLostReceipt
  ? "an uncertain bookmark reply checks the original operation by reading without sending it again"
  : postEditLostReceipt
  ? "a post edit with a missing receipt is checked against the original photo without automatically repeating the write"
  : captionEditConflict
  ? "the author can resolve a concurrent caption change without losing an independent edit"
  : sellerEditSessionSmoke
  ? "seller edit restores the listing after an outage and ignores replies from an old session"
  : listingOwnershipSmoke
  ? guestOnboardingReturnSmoke
    ? "a new seller returns to Upload after onboarding without publishing"
    : "a seller returns to Upload and their previous draft stays cleared"
  : stagingGuestCreator
  ? "a gated Staging creator returns after sign-in without following and distinguishes a later outage"
  : sellerReturnSmoke
  ? "a guest returns to the seller after sign-in without automatically following"
  : onboardingRecoverySmoke
  ? "required onboarding retries catalog and completion failures without losing picks"
  : onboardingStateRetrySmoke
  ? "setup status can recover from both eligibility and progress read errors"
  : onboardingResumeSmoke
  ? "required onboarding restores saved choices after reopening and returns to Upload"
  : historyBlockReturn
  ? "blocking a creator hides both their saved and recently viewed photos without clearing either library"
  : historyLoadedPhoto
  ? "local history records a public photo after a successful load, not a failed or covered image"
  : historyAccountSwitchSmoke
  ? "separate people sharing a browser see only their own separately enabled local history"
  : historyTabClearSmoke
  ? "clearing or disabling local history in another open tab updates the current history without a reload"
  : historyUnavailableSmoke
  ? "local opt-in history still lets the viewer clear it when every viewed photo becomes unavailable"
  : historyRecoverySmoke
  ? "local history cleanup can retry after failing partway without showing stale entries"
  : recentlyViewedSmoke
  ? guestOnboardingReturnSmoke
    ? "history sign-in survives onboarding and remains opt-in"
    : "history sign-in returns to the private, opt-in browsing history"
  : profileReturnSmoke
  ? "a buyer signing in from Profile returns there whether or not setup is required"
  : guestOnboardingReturnSmoke && !stagingGuestSearchSmoke
  ? "new buyer completes required onboarding and returns to the same listing"
  : guestListingReturnSmoke && !stagingGuestSearchSmoke
  ? "guest signing in from Save returns to one listing without automatically saving"
  : replacedGridPhotoRace
  ? "a refreshed grid shows a replacement image while the old photo’s retry settles"
  : searchFreshAccountBoundary
  ? "a late photo refresh leaves another account’s Search choices alone"
  : searchFreshPhotosSmoke
  ? "an empty Search can explicitly check for a fresh photo without losing its query, filter or focus"
  : searchRecoverySmoke
  ? "Search explains a catalog outage and retries without losing the query"
  : savedEmptySmoke
  ? "an empty Saved collection takes a buyer back to the Feed without writing anything"
  : brandEncodingSmoke
  ? "real brand links preserve accents, punctuation, and literal percent sequences"
  : searchFollowSmoke
  ? "Search exposes a failed seller follow and allows retry without leaving the results"
  : signOutRetrySmoke
  ? "a rejected sign-out shows explicit retry feedback while the account stays signed in"
  : authShortViewportSmoke
  ? "short sign-in view can scroll from its heading to both form actions"
  : signupConfirmationSmoke
  ? "email confirmation guidance survives mode change and returns to the intended listing"
  : signInRequiredSmoke
  ? "keyboard sign-in advances, validates and holds its mode during submission"
  : passwordSmoke
  ? "password reveal is deliberate and sign-in re-hides the field on retry and mode switches"
  : reactionOwnershipSmoke
  ? "a save finishing after sign-out never reloads the prior viewer’s reactions"
  : dwellViewerSmoke
  ? "listing dwell belongs to the signed-in viewer and never to a guest view"
  : reportOwnershipSmoke
  ? "an unfinished report does not reopen or log an event after signing out in another tab"
  : followStatusGuardSmoke
  ? "seller profile and Search confirm follow state before allowing a change"
  : listingPriceSmoke
  ? "Feed, Search and listing details use the same monetary display"
  : sellerSearchRetrySmoke
  ? "seller search can retry without discarding its query or available product results"
  : browsePriceOrderSmoke
  ? "category and brand grids sort prices without losing filters or treating an outage as a sort result"
  : sellerMissingActionSmoke
  ? "the unavailable seller shortcut keeps the original seller search"
  : searchMissingActionSmoke
  ? "the unavailable listing shortcut resumes an existing Search instead of resetting it"
  : searchMissingReturnSmoke
  ? "Search returns to its keyboard field when a blocked listing disappears and preserves the query"
  : searchPriceOrderSmoke
  ? "product Search sorts known prices and returns to relevance without changing other results"
  : searchMetadataSmoke
  ? "search analytics keep result counts and targets without recording typed terms"
  : searchPrivacySmoke
  ? "Search removes individual and all recent terms without leaking them after sign-out"
  : storeShareSmoke
  ? "a buyer can share or copy only the validated external store link"
  : discoveryPresentation
  ? "photo posts lead with context and social actions, and optional links never take over"
  : outboundIntentSmoke
  ? "the external link counts signed-in attempts without treating failed launches as visits"
  : sourceSessionSmoke
  ? "an unchanged open photo discards old external-link errors when the viewer signs out or back in"
  : storeRetrySmoke
  ? "a failed store link can be retried on Feed and listing details"
  : reactionReadGuardSmoke
  ? "Feed and listing detail do not toggle unavailable like or save state"
  : savedReadDeadlineSmoke
  ? "a held Saved read times out independently and returns the actual bookmark on explicit retry"
  : savedReadRetrySmoke
  ? "Saved retries its own read without treating a separate likes outage as empty"
  : savedRecoverySmoke
  ? "Saved does not show a false empty collection after a catalog outage"
  : searchFilterEscape
  ? "a sparse Search widens to all result types without losing keyboard focus"
  : sparseBrandJourney
  ? "a retired brand link recovers through the remaining catalog and a durable Saved listing"
  : savedCaptionWorkshop
  ? "Saved finds a newly authored public caption without exposing a covered photo or changing another bookmark"
  : creatorPhotoFeedback
  ? "a separate viewer privately reports creator discovery friction without exposing the search, photo, or comment"
  : creatorPhotoPath
  ? "the viewer finds an actual new photo by caption through the creator profile and keeps only their deliberate Save"
  : workshopRestorePhotoLibraries
  ? "one actual creator photo returns to Saved and separately opted-in history without replaying viewer actions"
  : workshopRestoreUnavailableSave
  ? "a saved first community photo can disappear and recover without deleting the bookmark"
  : workshopFirstCategoryPhoto
  ? "an empty category recovers a fresh creator’s photo after a read failure and keeps a deliberate Save"
  : workshopCategoryHandoff
  ? "author posts a photo; an independent viewer refreshes Home, saves by caption, and returns"
  : populatedCollectionRefresh
  ? "populated categories and brands can safely refresh caption matches and retain filter focus"
  : sparseRelatedEscape
  ? "sparse photo details offer other public photos ahead of the optional retailer source"
  : collectionCaptionSearch
  ? "collection search finds approved captions and preserves the selected photo and query"
  : collectionFreshPhotos
  ? "empty brand and category browse screens can find newly available photos without resetting the viewer’s search"
  : browseRecoverySmoke
  ? "category and brand pages can retry a catalog outage without falsely showing empty results"
  : emptyFeedFreshPhotosSmoke
  ? "a healthy empty For You feed can check for new photos and recover without a full restart"
  : emptyFeedSmoke
  ? "an empty or fully hidden catalog shows the real Feed empty state, not a sample listing"
  : followingDiscoverySmoke
  ? "empty Following points to creator discovery without making a follow request"
  : profileControlsSmoke
  ? "Profile actions fit a narrow viewport and support keyboard navigation"
  : profileReadDeadline
  ? "a held Profile-details read offers retry without clearing Saved or letting an old name overwrite it"
  : editProfilePrivateLedger
  ? "an editor can privately report a stalled profile read without opening a draft or writing a profile"
  : editProfilePendingSave
  ? editProfilePendingLedger
    ? "a slow pending profile save can be reported privately without creating another profile write"
    : editProfilePendingRejection
    ? "a slow profile rejection preserves the draft and permits one deliberate retry"
    : "a delayed successful profile save confirms the original request without retrying"
  : editProfileAccountBoundary
  ? "a different account in a shared browser cannot receive a late previous editor name or draft"
  : editProfileReadDeadline
  ? "an unresponsive profile editor keeps Back available and never initializes a draft from a stale read"
  : profileRetrySmoke
  ? "Profile can retry its own details without disrupting the saved collection"
  : reportKeyboardSmoke
  ? "the report form supports keyboard selection, retry, and confirmation without duplicate submissions"
  : feedOptionsSmoke
  ? "Feed listing options work from the keyboard and canceling returns focus without sending a report"
  : feedImpressionSmoke
  ? "Feed records a listing impression only after that listing is in view"
  : gridImpressionSmoke
  ? "Search records a discovery impression only in the foreground and only once"
  : listingPhotoDeadline
  ? "stalled public photo offers Retry without accepting the expired image or changing the post"
  : listingPhotoRetryFocus
  ? "keyboard photo retry restores focus to the loaded image or private next step without stealing focus"
  : listingPhotoRetrySmoke
  ? "listing details retry only the failed public photo and stop after two attempts"
  : photoRetrySmoke
  ? "a broken Feed photo can retry without leaving the listing card"
  : authorReviewAccountBoundary
  ? "the former author’s review reply cannot restore a photo after it is no longer available to the viewer"
  : authorReviewRefreshSmoke
  ? "a creator can recheck pending photo review without republishing or exposing a newly hidden photo"
  : authorPhotoReviewSmoke
  ? "only the author sees a known or unavailable photo review result; ordinary visibility does not change"
  : moderatedPhotoSmoke
  ? "sensitive photo bytes are requested only after the viewer chooses to reveal them"
  : catalogRaceSmoke
  ? "a delayed catalog error cannot replace a newer successful Feed reload"
  : catalogDeadlineSmoke
  ? "a held catalog read shows honest Feed recovery and cannot replace a fresh response"
  : feedRecoverySmoke
  ? "Feed shows an outage instead of a sample product and loads the real listings after Retry"
  : listingRetryKeyboardFocus
  ? "a direct listing retry keeps keyboard focus on the resolved photo or next action"
  : listingRecoverySmoke
  ? "a direct listing link can retry a catalog outage and still distinguishes genuinely missing listings"
  : browseBackSmoke
  ? "direct collection and seller links have a Back destination without losing in-app history"
  : stagingGuestListingSmoke
  ? "a guest can sign in from a gated Staging listing and return without saving it"
  : stagingSetupMediaAccountBoundary
  ? "a new viewer gets their own thumbnail retry budget after an earlier session’s request"
  : stagingSparePhotoHeld
  ? "first-time photo setup can finish with five loaded choices while an optional sixth thumbnail is still pending"
  : stagingSetupAccountBoundary
  ? "two real app sign-ins keep fresh setup choices separated even on one browser"
  : stagingCurrentPicksSmoke
  ? "refresh keeps unsaved photo choices after reranking and excludes a newly covered pick"
  : stagingPhotoReviewRace
  ? "setup rechecks the catalog after a lost eligible photo, and never retries completion on its own"
  : stagingReviewedGateSmoke
  ? "Staging counts a photo only after approval and keeps the viewer’s four deliberate picks"
  : stagingSparseGateSmoke
  ? "Staging explains its five-photo minimum before submit and keeps four picks until another photo arrives"
  : stagePhotoOnlySetup
  ? "a new viewer discovers and keeps a photo without brand, price, or retailer placeholders"
  : stagingFirstViewSmoke
  ? "new Staging viewer completes five-photo setup, finds a photo in Search and reopens a deliberate Save"
  : stagingGuestSearchSmoke
  ? guestOnboardingReturnSmoke
    ? "gated Search returns after required setup without carrying the guest search term"
    : "a guest can sign in from gated Search without carrying their search term"
  : stagingGuestFeedSmoke
  ? "the staging Feed offers sign-in for a real guest permission denial"
  : stagingIndicatorSmoke
  ? "Feed and Sign In label the exact staging test environment"
  : heldRelatedThumbJourney
  ? "a stalled related thumbnail can recover on demand without affecting the buyer’s post or Save"
  : photoRecoveryJourney
  ? "a buyer recovers a post, browses relevant photos, and reopens their intentional Save after reload"
  : relatedThumbRecovery
  ? "explicit photo details refresh retries only a failed public related thumbnail"
  : relatedCaptionPreview
  ? "related photo cards show only bounded public stories and communicate price separately"
  : listingMobileSmoke
  ? "listing actions remain reachable on short screens and detail links have a way home"
  : combinedPhotoSmoke
  ? "staging web rehearsal: JPEG replacement and independent private preview"
  : photoReplacementSmoke
  ? "real web app: owner-only private photo replacement, retry and stale-write guard"
  : privatePhotoSmoke
  ? "real web app: owner-only staging preview, bounded retry, and no public photo fallback"
  : sellerAccentSmoke
  ? "real web app: accent-aware seller lookup, fallback, search and categories"
  : departmentReturnSmoke
  ? "Categories keeps its filter and keyboard focus after opening a department or View All"
  : searchBrowseReturnSmoke
  ? "brand, category, and seller results return keyboard focus to Search"
  : searchBrowseSmoke
  ? "real web app: search, category discovery, combined filters, and View All"
  : "real web app: sign in, browse, save, reload, open a store, report, block or unblock a seller, follow or unfollow, publish and edit with retry, and verify the deletion gate", {
  timeout: FIXTURE_WEB_CASE_LIMIT_MS,
}, async (testContext) => {
  const tmp = await mkdtemp(join(tmpdir(), "penchant-beta-web-"));
  const dist = join(tmp, "dist");
  const commercePhotos = new Map();
  if (sharedPostAuthoredAlternative || stageCategoryPhotoLedger || commerceJourney || stagingFirstViewSmoke || clearOptionalDetailsSmoke || collectionFreshPhotos || collectionCaptionSearch || workshopCategoryHandoff || sparseRelatedEscape || listingMobileSmoke) {
    const fixtureDir = join(tmp, "approved-fixture-pack");
    testContext.after(() => rm(fixtureDir, { recursive: true, force: true }));
    const generator = fileURLToPath(new URL("./generate-pilot-fixtures.mjs", import.meta.url));
    const build = spawnSync(process.execPath, [generator, "--out", fixtureDir], { encoding: "utf8" });
    assert.equal(build.status, 0, build.stderr);
    const fixtureManifest = join(fixtureDir, "listings.json");
    const manifest = JSON.parse(await readFile(fixtureManifest, "utf8"));
    if (coldStartPilot) {
      for (const photo of manifest.listings) {
        delete photo.brand;
        delete photo.storeUrl;
      }
      await writeFile(fixtureManifest, JSON.stringify(manifest));
    }
    const report = await auditPack(fixtureDir);
    assert.deepEqual(report.ready, { returning: true, onboarding: true, external: !coldStartPilot }, JSON.stringify(report.rows));
    for (const { image } of manifest.listings) {
      commercePhotos.set(`/fixture-commerce/${image}`, await readFile(join(fixtureDir, image)));
    }
  }
  const ledgerDb = creatorPhotoFeedback || photoLedPilot ? await openFeedbackLedgerFixture() : null;
  const ledgerPuts = [];
  let ledgerMintCount = 0;
  const feedbackText = "I tapped Save and the photo wasn’t saved the first time.";
  const creatorFeedbackText = "Show me more people who post workbench photos.";
  const scopedFeedbackText = "I wasn’t sure which of these cards belonged to the person I was browsing.";
  if (ledgerDb) testContext.after(() => ledgerDb.close());
  const photoPilotLedger = ledgerDb ? async ({ isMint, body }) => {
    if (isMint) {
      ledgerMintCount++;
      const { rows } = await asLedgerViewer(ledgerDb, commerceBuyerId, "select public.new_ledger_request_id() as id");
      return { status: 200, body: rows[0].id };
    }
    assert.deepEqual(Object.keys(body).sort(), ["p_body", "p_kind", "p_request_id", "p_surface"]);
    const { p_request_id: id, p_surface: surface, p_kind: kind, p_body: text } = body;
    assert.deepEqual({ surface, kind, text }, creatorPhotoFeedback
      ? { surface: "creator", kind: "disliked", text: scopedFeedbackText }
      : creatorSearchCommunityPilot && ledgerPuts.length > 1
        ? { surface: "creator", kind: "suggestion", text: creatorFeedbackText }
        : { surface: "photo", kind: "blocked", text: feedbackText });
    ledgerPuts.push(id);
    const { rows } = await asLedgerViewer(ledgerDb, commerceBuyerId,
      "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted", [id, surface, kind, text]);
    assert.equal(rows[0].accepted, true);
    return ledgerPuts.length === 1
      ? { status: 503, body: { message: "Fixture committed; response unavailable" } }
      : { status: 200, body: true };
  } : null;
  const oldPhoto = stagingPath(owner).replace(/\.png$/, ".heic");
  const photoFixture = { owner, otherOwner, ownerUrl: photoReplacementSmoke ? oldPhoto : stagingPath(owner), otherUrl: stagingPath(otherOwner) };
  const categoryLedgerDb = stageCategoryPhotoLedger ? await openFeedbackLedgerFixture() : null;
  const categoryLedgerWrites = [];
  let categoryLedgerMints = 0;
  const categoryFeedback = stageSetupPhotoLedger ? "Setup had only four selectable photos." :
    "I had to look twice to find the photo after setup.";
  const categoryFeedbackSurface = stageSetupPhotoLedger ? "account_setup" : "category";
  const categoryFeedbackKind = stageSetupPhotoLedger ? "blocked" : "disliked";
  if (categoryLedgerDb) testContext.after(() => categoryLedgerDb.close());
  const stageCategoryLedger = categoryLedgerDb ? async ({ isMint, body }) => {
    if (isMint) {
      categoryLedgerMints++;
      const { rows } = await asLedgerViewer(categoryLedgerDb, commerceCreatorId, "select public.new_ledger_request_id() as id");
      return { status: 200, body: rows[0].id };
    }
    assert.deepEqual(Object.keys(body).sort(), ["p_body", "p_kind", "p_request_id", "p_surface"]);
    assert.equal(body.p_surface, categoryFeedbackSurface);
    assert.equal(body.p_kind, categoryFeedbackKind);
    assert.equal(body.p_body, categoryFeedback);
    categoryLedgerWrites.push(body.p_request_id);
    const { rows } = await asLedgerViewer(categoryLedgerDb, commerceCreatorId,
      "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted",
      [body.p_request_id, body.p_surface, body.p_kind, body.p_body]);
    assert.equal(rows[0].accepted, true);
    return categoryLedgerWrites.length === 1 ? { status: 503, body: { message: "Fixture receipt lost" } } :
      { status: 200, body: true };
  } : null;
  const { state, handle } = makeBetaBackend(privatePhotoSmoke || photoReplacementSmoke ? {
    privatePhoto: photoFixture,
  } : { historyPhotos: recentlyViewedSmoke || stageReturningPhotoHistory || historyBlockReturn || detailPrivateListsSmoke, searchBrowse: sellerMissingActionSmoke || searchBrowseReturnSmoke || searchBrowseSmoke || searchFollowSmoke || sellerSearchRetrySmoke || followStatusGuardSmoke || searchMetadataSmoke, sellerAccent: sellerAccentSmoke, sellerIndexTrial: sellerIndexTrialSmoke, guestOnboarding: guestOnboardingReturnSmoke || signupConfirmationSmoke || sellerFirstListing, commerceListingId: feedCollectionOwnerSwitch ? productId : studioReceiptReturningViewer || studioReceiptRestartReview || studioPartialTagReturningViewer ? studioKeyboardReceiptFixtureId : starterLedgerSessionSmoke || starterCappedViewerSmoke || ["photo-barcode-viewer", "photo-barcode-label-retry-viewer", "photo-barcode-label-retry-source", "photo-barcode-label-retry-size-viewer", "photo-barcode-label-retry-size-touch", "unlisted-photo-only-viewer", "unlisted-photo-category-viewer", "photo-scan-boundary", "separate-label-session-boundary"].includes(taggedComposer) ? taggedPhotoDiscoveryFixtureId : postEditLostReceipt === "returning-viewer" ? ownedEditListingId : commerceJourney || clearOptionalDetailsSmoke || workshopCategoryHandoff || unreadablePhotoOnlyViewer || localWebLabelNoMatchViewer || process.env.PENCHANT_SMOKE_RESIZED_WEB_JPEG_VIEWER === "1" ? publishedSellerListingId : sharedPostGuestSave ? (sharedPostFindAnother ? otherProductId : productId) : (draftAccountBoundary || historyAccountSwitchSmoke || sellerReceiptAccountSwitchSmoke || studioReviewAccountSwitch || studioStorageAccountSwitch || authorReviewAccountBoundary || searchFreshAccountBoundary || editProfileAccountBoundary || savedPrivateListsSmoke || process.env.PENCHANT_SMOKE_PAGED_DISCOVER_SWITCH === "1" || process.env.PENCHANT_SMOKE_DISCOVER_WALL_OWNER_AUTOPAGE === "1" || process.env.PENCHANT_SMOKE_PAGED_DETAIL_SWITCH === "1" || returningFoodViewer) ? otherProductId : null, commercePhotoPaths: clearOptionalDetailsSmoke || collectionFreshPhotos || collectionCaptionSearch || workshopCategoryHandoff || sparseRelatedEscape || listingMobileSmoke ? [] : [...commercePhotos.keys()], approvedSetupPhotos: mockStagingHost, photoOnlySetup: stagePhotoOnlySetup || stageCategoryPhotoLedger, photoPilotLedger, stageCategoryLedger, commerceSocialPilot: socialCommunityPilot, communitySafetyPilot, secondWorkshopCreator: creatorPublishReturnSmoke, setupAccountBoundary: stagingSetupAccountBoundary, additionalBuyerSaveId: process.env.PENCHANT_SMOKE_GUEST_TAG_COLLECT === "1" ? taggedBrowseNextFixtureId : savedCaptionWorkshop ? returnNextPhotoId : creatorSavedReturnSmoke ? returnOtherPhotoId : null, savedCollection: savedCollectionSmoke, savedActions: savedActionsSmoke, brandEncoding: brandEncodingSmoke, savedOrder: savedOrderSmoke, discoveryRanking: discoveryRankingSmoke });
  const replacementRpc = "/rest/v1/rpc/replace_staging_listing_photo";
  const replacementUpload = "/storage/v1/object/product-images/";
  const replacementCounts = { uploads: 0, requests: 0, commits: 0 };
  let replacementReadbacks = 0;
  let releaseReplacementResponse;
  let replacementResponseReleased = false;
  const heldReplacementResponse = new Promise((resolve) => {
    releaseReplacementResponse = () => { replacementResponseReleased = true; resolve(); };
  });
  const replacementBaselines = [];
  const storedReplacement = new Set();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPs0AAAAASUVORK5CYII=", "base64");
  let finishing = false;
  let privateReads = 0;
  const replacementPreviewPaths = [];
  let previewStatus = 200;
  let photoCacheControl = "private, no-store";
  const failures = [];
  let browser;
  let page;
  let origin;
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, origin);
      if (photoReplacementSmoke && url.pathname.startsWith(replacementUpload) && request.method === "POST") {
        assert.match(request.headers.authorization ?? "", /^Bearer .*local-fixture-not-a-signature$/);
        assert.equal(request.headers["content-type"], combinedPhotoSmoke ? "image/jpeg" : "image/png");
        const path = url.pathname.slice(replacementUpload.length);
        assert.match(path, new RegExp(`^${owner}/[0-9]{13}-[a-f0-9]+[.]${combinedPhotoSmoke ? "jpg" : "png"}$`));
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        assert.deepEqual(Buffer.concat(chunks), combinedPhotoSmoke ? replacementJpeg : png);
        replacementCounts.uploads++;
        if (replacementCounts.uploads === 1) {
          response.writeHead(503, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ error: "synthetic upload interruption" }));
          return;
        }
        storedReplacement.add(path);
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ Key: "product-images/" + path }));
        return;
      }
      if (photoReplacementSmoke && url.pathname === replacementRpc && request.method === "POST") {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        const args = JSON.parse(Buffer.concat(chunks).toString());
        assert.equal(args.listing_id, productId);
        assert.equal(storedReplacement.has(args.new_object_path), true);
        assert.match(request.headers.authorization ?? "", /^Bearer .*local-fixture-not-a-signature$/);
        replacementCounts.requests++;
        replacementBaselines.push(args.expected_image_url);
        if (args.expected_image_url !== photoFixture.ownerUrl) {
          response.writeHead(409, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ code: "40001", message: "synthetic concurrent replacement" }));
          return;
        }
        photoFixture.ownerUrl = stage + "/storage/v1/object/public/product-images/" + args.new_object_path;
        replacementCounts.commits++;
        if (replacementHeldReceipt && replacementCounts.commits === 1) {
          await heldReplacementResponse;
          if (response.destroyed || response.writableEnded) return;
          response.writeHead(200, { "Content-Type": "application/json" });
          response.end(JSON.stringify([{ id: productId, image_url: photoFixture.ownerUrl }]));
          return;
        }
        if (replacementLostAck && replacementCounts.commits === 1) {
          response.writeHead(503, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ message: "Synthetic replacement committed without acknowledgement" }));
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify([{ id: productId, image_url: photoFixture.ownerUrl }]));
        return;
      }
      if (replacementLostAck && request.method === "GET" && url.pathname === "/rest/v1/products" &&
          url.searchParams.get("select") === "id,user_id,image_url") {
        assert.equal(url.searchParams.get("id"), "eq." + productId);
        assert.equal(url.searchParams.get("user_id"), "eq." + owner);
        assert.equal(url.searchParams.get("limit"), "2");
        assert.match(request.headers.authorization ?? "", /^Bearer .*local-fixture-not-a-signature$/);
        replacementReadbacks++;
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify([{ id: productId, user_id: owner,
          image_url: replacementReadbacks === 1 ? oldPhoto : photoFixture.ownerUrl }]));
        return;
      }
      if (privatePhotoSmoke && url.pathname === "/functions/v1/private-listing-photo") {
        assert.equal(request.method, "GET");
        const photoPath = url.searchParams.get("path");
        if (combinedPhotoSmoke) {
          assert.ok(storedReplacement.has(photoPath), "preview must request a JPEG actually uploaded by this run");
          assert.equal(photoFixture.ownerUrl, stage + "/storage/v1/object/public/product-images/" + photoPath);
          replacementPreviewPaths.push(photoPath);
        } else {
          assert.equal(photoPath, `${owner}/${photoName}`);
        }
        assert.match(request.headers.authorization ?? "", /^Bearer .*local-fixture-not-a-signature$/);
        assert.equal(request.headers.apikey, "offline-test-only");
        privateReads++;
        response.writeHead(previewStatus, { "Content-Type": combinedPhotoSmoke ? "image/jpeg" : "image/png", "Cache-Control": photoCacheControl });
        response.end(previewStatus === 200 ? (combinedPhotoSmoke ? replacementJpeg : png) : undefined);
        return;
      }
      if (request.method === "GET" && stagingSparePhotoHeld && url.pathname === "/fixture-slow-spare-photo.png") {
        state.sparePhotoReads = (state.sparePhotoReads ?? 0) + 1;
        const released = await new Promise((resolve) => {
          response.on("close", () => resolve(false));
          void state.slowSpareReply.then(() => resolve(true));
        });
        if (released) state.sparePhotoReleased = true;
        if (released && !response.destroyed) {
          response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
          response.end([...commercePhotos.values()][0]);
        }
        return;
      }
      if (request.method === "GET" && commercePhotos.has(url.pathname)) {
        if (stagingSetupMediaAccountBoundary && state.blockedSetupMediaPath === url.pathname) {
          const hold = state.holdSetupMediaReply;
          if (hold) {
            delete state.holdSetupMediaReply;
            await hold();
            state.settledOldSetupMedia = true;
          }
          if (!response.destroyed) {
            response.writeHead(503, { "Cache-Control": "no-store" });
            response.end();
          }
          return;
        }
        if (stageSetupPhotoLedger && state.rejectSetupPhoto === url.pathname) {
          response.writeHead(503, { "Cache-Control": "no-store" });
          response.end();
          return;
        }
        response.writeHead(200, { "Content-Type": "image/png", ...(stageSetupPhotoLedger ? { "Cache-Control": "no-store" } : {}) });
        response.end(commercePhotos.get(url.pathname));
        return;
      }
      if (await handle(request, response, url)) return;
      if (request.method !== "GET" || /^\/(?:auth|rest|storage|realtime|functions)\//.test(url.pathname)) {
        throw new Error(`Unexpected fixture request: ${request.method} ${url.pathname}`);
      }
      const file = routes.has(url.pathname)
        ? join(dist, "index.html") : resolve(dist, "." + decodeURIComponent(url.pathname));
      assert.ok(file.startsWith(dist + sep));
      if (localWebLabelMissingAssets && url.pathname === "/penchant-local-label-v1/recognize-worker.js") {
        response.writeHead(404).end();
        return;
      }
      const data = await readFile(file);
      if (localWebLabelReview && url.pathname.startsWith("/penchant-local-label-v1/")) {
        state.syntheticLocalLabelRequests ??= [];
        state.syntheticLocalLabelRequests.push(url.pathname);
        if (url.pathname.endsWith("/recognize-worker.js") && state.syntheticLocalLabelHold) {
          const hold = state.syntheticLocalLabelHold;
          state.syntheticLocalLabelHold = null;
          hold.started();
          await Promise.race([hold.release, new Promise((resolve) => response.once("close", resolve))]);
          if (response.destroyed) return;
        }
        response.setHeader("Content-Security-Policy",
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; object-src 'none'");
      }
      response.writeHead(200, { "Content-Type": mimeTypes[extname(file)] ?? "application/octet-stream" });
      response.end(data);
    } catch (error) {
      if (request.url !== "/favicon.ico") failures.push(error.message);
      response.writeHead(404).end();
    }
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const local = `http://127.0.0.1:${server.address().port}`;
    origin = mockStagingHost ? stage : local;
    await exportWeb(dist, origin, tmp);
    const labelWebKitPath = localWebLabelReview ? process.env.PENCHANT_LOCAL_LABEL_WEBKIT_PATH : undefined;
    browser = labelWebKitPath
      ? await webkit.launch({ executablePath: labelWebKitPath, headless: true })
      : await chromium.launch({ executablePath: process.env.PENCHANT_CHROMIUM_PATH || undefined });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      serviceWorkers: "block",
    });
    // Leave the single loopback origin alone in local runs. Intercept all
    // other destinations, including fake staging requests that need replay.
    await context.route((url) => mockStagingHost || url.origin !== origin, async (route) => {
      const url = new URL(route.request().url());
      if (mockStagingHost && url.origin === stage) {
        // The staging host is mocked at the browser boundary. Never send any
        // test requests to Supabase, and fail on attempts to use raw Storage URLs.
        const fixtureUpload = photoReplacementSmoke && route.request().method() === "POST" &&
          url.pathname.startsWith(replacementUpload + owner + "/");
        if (url.pathname.startsWith("/storage/") && !fixtureUpload) {
          failures.push(`Unexpected direct Storage request: ${url.pathname}`);
          return route.abort();
        }
        try {
          const request = route.request();
          const headers = new Headers(request.headers());
          for (const name of ["host", "cookie", "accept-encoding", "connection", "content-length"]) headers.delete(name);
          const response = await fetch(local + url.pathname + url.search, {
            method: request.method(), headers, body: request.postDataBuffer() ?? undefined,
            redirect: "error",
          });
          return await route.fulfill({
            status: response.status,
            headers: Object.fromEntries(response.headers.entries()),
            body: Buffer.from(await response.arrayBuffer()),
          });
        } catch (error) {
          if (!finishing) failures.push(error.message);
          await route.abort().catch(() => {});
          return;
        }
      }
      // Screenshot tiles are synthetic here. No requests leave the test host.
      if ((phoneTabSymbols || categoryCoverFallback || (centeredCategorySelection && appAccountGateSmoke && feedWordmarkScroll) || workshopFirstCategoryPhoto || stageReturningPhotoHistory || departmentReturnSmoke || followingDiscoverySmoke || searchBrowseSmoke || searchFollowSmoke || guestOnboardingReturnSmoke || taggedGallerySetupSmoke || signupConfirmationSmoke || sellerFirstListing || browseRecoverySmoke || browseBackSmoke || taggedComposer === "food-drink-pilot" || taggedComposer === "food-drink-pilot-off") && url.origin === "https://images.unsplash.com" &&
          route.request().resourceType() === "image") {
        if (categoryCoverFallback && url.pathname === "/photo-1548036328-c9fa89d128fa") {
          // A decorative failure must not turn into missing posts or a broken route.
          return route.fulfill({ status: 503, body: "" });
        }
        return route.fulfill({ status: 200, contentType: "image/png", body: png });
      }
      failures.push(`Unexpected browser origin: ${url.origin}`);
      return route.abort();
    });
    await context.routeWebSocket(/.*/, (socket) => {
      failures.push(`Unexpected WebSocket: ${new URL(socket.url()).origin}`);
      socket.close();
    });

    page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => failures.push(error.message));
    const visibleText = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
    const signInFromProfile = async () => {
      await page.goto(origin + "/profile");
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("profile") === "1");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/profile");
    };
    if (creatorDisplayNameChoice) {
      const authoredName = "Fixture Bench Notes";
      const bio = "Photos of things I repair in my workshop.";
      let displayProfile;
      let bootstrap = 0;
      const writes = [];
      const profilePath = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles";
      const intercept = async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.method() === "GET" && url.searchParams.get("user_id") === `eq.${commerceCreatorId}`) {
          return route.fulfill({ status: 200, json: displayProfile ? [displayProfile] : [] });
        }
        if (request.method() === "POST") {
          const payload = request.postDataJSON();
          if (!Object.hasOwn(payload, "updated_at")) {
            assert.deepEqual(payload, { user_id: commerceCreatorId, display_name: "Creator", bio: null, avatar_url: null });
            bootstrap++;
            return route.fulfill({ status: 409, json: { code: "23505" } });
          }
          const { updated_at, ...body } = payload;
          assert.ok(Number.isFinite(Date.parse(updated_at)));
          assert.deepEqual(body, { user_id: commerceCreatorId, display_name: authoredName, bio, avatar_url: null });
          writes.push(body);
          displayProfile = body;
          return route.fulfill({ status: 201 });
        }
        return route.fallback();
      };
      await page.route(profilePath, intercept);
      try {
        await signInFromProfile();
        await page.goto(origin + "/profile");
        await page.getByRole("heading", { name: "Creator", exact: true }).waitFor();
        await page.getByRole("button", { name: "Edit Profile", exact: true }).press("Enter");
        const name = page.getByRole("textbox", { name: "Display Name", exact: true });
        await name.waitFor();
        await page.getByText("This name appears publicly. You can use a nickname.", { exact: true }).waitFor();
        assert.equal(await name.inputValue(), "", "no private account metadata becomes a public default");
        const save = page.getByRole("button", { name: "Save Changes", exact: true });
        await save.press("Enter");
        await page.getByText("Enter a display name before saving.", { exact: true }).waitFor();
        assert.ok(bootstrap >= 1, "a session bootstraps a neutral profile, never provider identity");
        assert.equal(writes.length, 0);
        await name.fill(authoredName);
        await page.getByRole("textbox", { name: "Bio", exact: true }).fill(bio);
        await save.press("Enter");
        await page.getByText("Profile saved.", { exact: true }).waitFor();
        assert.equal(writes.length, 1);
        await page.goto(origin + "/profile");
        await page.getByRole("heading", { name: authoredName, exact: true }).waitFor();
        await page.getByRole("button", { name: "Public Profile", exact: true }).press("Enter");
        await page.waitForURL(origin + "/seller/" + commerceCreatorId);
        const heading = page.getByRole("heading", { name: authoredName, exact: true });
        await heading.waitFor();
        // The owner tab can remain mounted under the public route. Inspect the public header.
        const publicIdentity = heading.locator("..");
        await publicIdentity.getByText(bio, { exact: true }).waitFor();
        const exposed = await publicIdentity.innerText();
        assert.ok(!exposed.includes(testerEmail));
        assert.ok(!exposed.includes("Fixture Tester"));
        assert.deepEqual(failures, []);
      } finally {
        await page.unroute(profilePath, intercept);
      }
      return;
    }

    if (phoneTabSymbols) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/");
      const entries = [
        ["index", "Feed", "/"], ["categories", "Categories", "/categories"], ["search", "Search", "/search"],
        ["upload", "Upload", "/upload"], ["profile", "Profile", "/profile"],
      ];
      // Feed also has the For You and Following tabs. Count only the bottom bar.
      const tabs = page.getByRole("tab").filter({ has: page.getByTestId(/^pilot-tab-icon-/) });
      const check = async (active) => {
        const symbols = [];
        for (const [route, label] of entries) {
          const tab = page.getByRole("tab", { name: new RegExp(`^${label}$`) });
          const icon = tab.getByTestId(`pilot-tab-icon-${route}-${route === active ? "active" : "idle"}`);
          await icon.waitFor();
          assert.equal(await icon.getAttribute("aria-hidden"), "true");
          assert.equal(await tab.getAttribute("aria-selected"), route === active ? "true" : "false");
          const hit = await tab.boundingBox();
          assert.ok(hit && hit.width >= 44 && hit.height >= 44, `${label} keeps its tap target`);
          symbols.push(await icon.textContent());
        }
        assert.equal(await tabs.count(), 5);
        assert.equal(new Set(symbols).size, 5);
        assert.ok(symbols.every((glyph) => glyph && !/[▼▾]/.test(glyph)), "no generic triangle is visible");
      };
      await check("index");
      for (const [route, label, pathname] of [...entries.slice(1), entries[0]]) {
        const tab = page.getByRole("tab", { name: new RegExp(`^${label}$`) });
        if (route === "search") await tab.press("Enter");
        else await tab.click();
        await page.waitForURL(origin + pathname);
        await check(route);
      }
      assert.deepEqual(failures, []);
      return;
    }

    if (categoryCoverFallback) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/categories");
      await page.getByText("Explore photo posts by interest", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Browse all photos", exact: true }).waitFor();
      const healthy = page.getByTestId("category-cover-photo-fashion");
      await healthy.waitFor();
      await page.waitForFunction(() => {
        const el = document.querySelector('[data-testid="category-cover-photo-fashion"]');
        return el && getComputedStyle(el).opacity === "1";
      });
      const card = page.getByRole("button", { name: "Browse Accessories category", exact: true });
      await card.scrollIntoViewIfNeeded();
      const fallback = card.getByTestId("category-cover-fallback-accessories");
      await fallback.waitFor();
      assert.equal(await fallback.getAttribute("aria-hidden"), "true");
      await card.getByTestId("category-cover-photo-accessories").waitFor({ state: "detached" });
      await card.getByText("Accessories", { exact: true }).waitFor();
      const bounds = await card.boundingBox();
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
      await card.press("Enter");
      await page.waitForURL(origin + "/category/accessories");
      if (discoveryPhotoRecovery) {
        state.retryPhotoEnabled = true;
        state.retryPhotoFailures = Number.MAX_SAFE_INTEGER;
        await page.goto(origin);
        const post = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
        await post.getByText("Couldn’t load this photo", { exact: true }).waitFor();
        const retry = page.getByRole("button", { name: "Retry image", exact: true });
        await retry.waitFor();
        state.retryPhotoFailures = state.retryPhotoReads;
        await retry.press("Enter");
        await retry.waitFor({ state: "hidden" });
        await post.locator('img[src$="/fixture-image-retry.png"]').evaluate((image) => image.decode());
        assert.equal(await post.count(), 1, "the same post recovers in the original Feed");
        assert.equal(await post.getByText("Couldn’t load this photo", { exact: true }).count(), 0);
        assert.equal(state.saveWrites + state.likeWrites + state.followWrites + state.shopClicks, 0);
      }
      assert.deepEqual(failures, []);
      assert.equal(state.shopClicks, 0);
      return;
    }

    if (pendingAuthProbe) {
      await page.setViewportSize({ width: 320, height: 530 });
      await page.goto(origin + "/profile");
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Sign In").tap();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("profile") === "1");
      const returning = visibleText("After signing in, you’ll return to Profile.");
      await returning.waitFor();
      const email = page.getByPlaceholder("Email", { exact: true });
      const password = page.getByPlaceholder("Password", { exact: true });
      const submitting = button("Sign in");
      const waiting = page.getByRole("status").filter({ hasText: "Still waiting to sign in. No need to submit again." });
      const alert = page.getByRole("alert").filter({ hasText: "Couldn’t sign in." });
      const auth = (url) => url.origin === origin && url.pathname === "/auth/v1/token" &&
        url.searchParams.get("grant_type") === "password";
      let attempts = 0;
      let release, started;
      const ready = new Promise((resolve) => { started = resolve; });
      const hold = new Promise((resolve) => { release = resolve; });
      const handler = async (route) => {
        assert.equal(route.request().method(), "POST");
        attempts++;
        if (attempts === 1) {
          started();
          await hold;
        }
        return route.fallback();
      };
      await page.route(auth, handler);
      try {
        await email.fill(testerEmail);
        await password.fill("offline-wrong-password");
        await submitting.tap();
        await ready;
        await page.getByRole("button", { name: "Back from sign-in", exact: true }).waitFor();
        assert.equal(await button("Back from sign-in").isDisabled(), true);
        if (pendingAuthProbe === "baseline") {
          await new Promise((resolve) => setTimeout(resolve, 7_000));
          assert.equal(await button("...").isDisabled(), true);
          assert.equal(await waiting.count(), 0);
        } else {
          await page.getByRole("status").filter({ hasText: "Signing in…" }).waitFor();
          await waiting.waitFor({ timeout: 9_000 });
          assert.equal(await submitting.isDisabled(), true);
        }
        assert.equal(await returning.isVisible(), true);
        assert.equal(attempts, 1);
        assert.equal(new URL(page.url()).searchParams.get("profile"), "1");
        assert.equal(await password.getAttribute("type"), "password");
        release();
        await alert.waitFor();
        assert.equal(await waiting.count(), 0);
        assert.equal(await email.inputValue(), testerEmail);
        assert.equal(await returning.isVisible(), true);
        assert.equal(attempts, 1);
        await password.fill(testerPassword);
        await submitting.tap();
        await page.waitForURL(origin + "/profile");
        await page.getByText(testerEmail, { exact: true }).waitFor();
        assert.equal(attempts, 2);
        assert.equal(state.saveWrites + state.profileWrites + state.avatarAttempts, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(auth, handler);
      }
      return;
    }
    if (stageBrowserHeicDraft) {
      const moderationConsole = [];
      const resizedRetry = stagedWebJpegDerivative && process.env.PENCHANT_SMOKE_RESIZED_WEB_JPEG_RETRY === "1";
      const resizedViewer = resizedRetry && process.env.PENCHANT_SMOKE_RESIZED_WEB_JPEG_VIEWER === "1";
      const resizedLostReceipt = resizedRetry && process.env.PENCHANT_SMOKE_STAGING_PHOTO_LOST_RECEIPT === "1";
      let exactReceiptReads = 0;
      let firstResizedUpload;
      const privateReviewDiagnostic = "synthetic-private-moderation-body-do-not-log";
      page.on("console", (message) => moderationConsole.push(message.text()));
      const postTitle = "Fixture Keepsake on the Workbench";
      const story = "The first one I finished by hand.";
      const browse = page.getByPlaceholder("e.g. The lamp over my workbench", { exact: true });
      const captionInput = page.getByPlaceholder("What’s the story behind this photo?");
      const publish = visibleText("Publish to Feed");
      const requests = { jpeg: 0, posts: 0, pending: 0, review: 0 };
      const expectedId = publishedSellerListingId;
      let finalLocator;
      let authored;
      let titleEdits = 0;
      const editedTitle = "The keepsake on my workbench";
      await page.route((url) => url.origin === origin &&
        url.pathname.startsWith(`/storage/v1/object/product-images/${commerceCreatorId}/`), async (route) => {
        const request = route.request();
        assert.equal(request.method(), "POST");
        assert.match(new URL(request.url()).pathname, /[0-9]+-[a-f0-9]+[.]jpg$/);
        assert.equal(request.headers()["content-type"], "image/jpeg");
        const uploadBytes = request.postDataBuffer();
        if (stagedWebJpegDerivative) {
          assert.ok(uploadBytes.length > 6 && uploadBytes.length < 5 * 1024 * 1024);
          assert.deepEqual([...uploadBytes.subarray(0, 3)], [255, 216, 255]);
          assert.notDeepEqual(uploadBytes, replacementJpeg, "the published bytes came from the canvas derivative");
        } else assert.deepEqual(uploadBytes, replacementJpeg);
        requests.jpeg++;
        const path = new URL(request.url()).pathname.split("/product-images/")[1];
        if (stagedWebJpegDerivative) {
          if (resizedRetry) {
            if (requests.jpeg === 1) {
              firstResizedUpload = uploadBytes;
              return route.fulfill({ status: 400, json: {
                statusCode: "400", error: "SyntheticStorageCode", message: "Private synthetic backend diagnostic",
              } });
            }
            assert.equal(requests.jpeg, 2);
            assert.deepEqual(uploadBytes, firstResizedUpload, "an explicit retry still uploads the size-bounded JPEG");
          }
          finalLocator = origin + "/storage/v1/object/public/product-images/" + path;
          return route.fulfill({ status: 200, json: { Key: "product-images/" + path } });
        }
        if (requests.jpeg === 1) return route.fulfill({ status: 400, json: {
          statusCode: "400", error: "SyntheticStorageCode", message: "Private synthetic backend diagnostic",
        } });
        if (requests.jpeg === 2) return route.fulfill({ status: 503, json: { message: "Synthetic retry" } });
        finalLocator = origin + "/storage/v1/object/public/product-images/" + path;
        return route.fulfill({ status: 200, json: { Key: "product-images/" + path } });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const request = route.request();
        if (stageAuthorPendingText && request.method() === "PATCH") {
          assert.ok(authored, "the editor must be working on this run’s authored photo");
          const query = new URL(request.url()).searchParams;
          assert.equal(query.get("id"), "eq." + expectedId);
          assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
          assert.equal(query.get("title"), "eq." + postTitle);
          assert.equal(query.get("image_url"), null);
          assert.deepEqual(request.postDataJSON(), { title: editedTitle });
          authored.title = editedTitle;
          titleEdits++;
          return route.fulfill({ status: 200, json: authored });
        }
        const query = new URL(request.url()).searchParams;
        if (resizedLostReceipt && request.method() === "GET" && query.has("image_url")) {
          assert.equal(query.get("select"), "id,user_id,image_url");
          assert.equal(query.get("user_id"), "eq." + commerceCreatorId);
          assert.equal(query.get("image_url"), "eq." + finalLocator);
          assert.equal(query.get("limit"), "2");
          assert.ok(authored);
          exactReceiptReads++;
          return route.fulfill({status:200,json:[{id:authored.id,user_id:authored.user_id,image_url:authored.image_url}]});
        }
        if (request.method() !== "POST") return route.fallback();
        requests.posts++;
        const draft = route.request().postDataJSON();
        assert.equal(draft.image_url, finalLocator, "only the successfully uploaded JPEG can be posted");
        assert.equal(draft.user_id, commerceCreatorId);
        assert.equal(draft.title, postTitle);
        assert.equal(draft.caption, story);
        assert.equal(draft.category, "home");
        assert.equal(draft.url, null, "no retailer link is needed");
        assert.equal(draft.catalog_product_id, null, "no catalog match is needed");
        if (stageAuthorPendingText || resizedViewer || resizedLostReceipt) {
          authored = { ...draft, id: expectedId, product_moderation: null, created_at: "2026-12-20T09:00:00Z" };
          state.collectionAdditions = [authored];
        }
        if (resizedLostReceipt) return route.fulfill({status:503,json:{message:"Synthetic interrupted insert receipt"}});
        await route.fulfill({ status: 201, json: { id: expectedId, catalog_product_id: null, catalog_variant_id: null } });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/product_moderation", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        requests.pending++;
        assert.deepEqual(route.request().postDataJSON(), {
          product_id: expectedId, status: "pending", is_blurred: false, is_hidden: false,
        });
        if (stageAuthorPendingText || resizedViewer) authored.product_moderation = route.request().postDataJSON();
        await route.fulfill({ status: 201, body: "" });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/functions/v1/moderate-product-image", async (route) => {
        assert.equal(route.request().method(), "POST");
        requests.review++;
        assert.deepEqual(route.request().postDataJSON(), { productId: expectedId, imageUrl: finalLocator });
        await route.fulfill({ status: 503, json: { message: privateReviewDiagnostic } });
      });
      const choose = async (file, label) => {
        const [chooser] = await Promise.all([
          page.waitForEvent("filechooser"), page.getByRole("button", { name: label, exact: true }).click(),
        ]);
        await chooser.setFiles(file);
      };
      const retainedDraft = async () => {
        assert.equal(await browse.inputValue(), postTitle);
        assert.equal(await captionInput.inputValue(), story);
      };
      await signInFromProfile();
      await page.getByRole("tab", { name: /Upload$/ }).click();
      await page.waitForURL(origin + "/upload");
      await browse.fill(postTitle);
      await captionInput.fill(story);
      await page.getByRole("button", { name: "Category: Home", exact: true }).click();
      await choose({
        name: "unavailable-on-web.HEIC", mimeType: "image/heic",
        buffer: Buffer.from("00000018667479706d69663100000000686569636d696166", "hex"),
      }, "Photo Library");
      await visibleText("Photo selected").waitFor();
      const heicHint = visibleText("If this browser can’t open your photo, choose a JPEG or PNG copy or use the iPhone app.");
      await heicHint.waitFor();
      assert.equal(await visibleText("Photo Ready").count(), 0, "selection isn’t proof of compatibility");
      await publish.click();
      await visibleText("The photo wasn’t uploaded. To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy. Your draft is still here.").waitFor();
      await page.getByText(/To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy\.$/).filter({ visible: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Show upload details", exact: true }).count(), 0,
        "local preparation failures are not Storage rejections");
      await retainedDraft();
      assert.deepEqual(requests, { jpeg: 0, posts: 0, pending: 0, review: 0 });

      const largeWebJpeg = Buffer.alloc(5 * 1024 * 1024 + 16);
      replacementJpeg.copy(largeWebJpeg);
      await choose({ name: "large-web.jpg", mimeType: "image/jpeg", buffer: largeWebJpeg }, "Change photo");
      await visibleText("Photo Ready").waitFor();
      await publish.click();
      if (stagedWebJpegDerivative) {
        if (resizedRetry) {
          await visibleText("Photo storage rejected the upload (400). No post was saved. Your draft is still here.").waitFor();
          await retainedDraft();
          assert.deepEqual(requests, { jpeg: 1, posts: 0, pending: 0, review: 0 });
          assert.equal(await page.getByText("Private synthetic backend diagnostic").count(), 0);
          await page.getByRole("button", {name:"Show upload details", exact:true}).press("Enter");
          const details = page.getByTestId("staging-storage-diagnostic");
          await details.waitFor();
          assert.match(await details.innerText(), /^Staging photo upload · HTTP 400 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · No post attempted$/);
          await publish.click();
        }
        if (resizedLostReceipt) {
          await visibleText("Couldn’t confirm whether your post was published. Check your profile before posting again.").waitFor();
          await retainedDraft();
          const earlier = page.getByRole("button", {name:"Find this post",exact:true});
          await earlier.press("Enter");
          await visibleText("Found your earlier post. Nothing was posted again.").waitFor();
          await visibleText("This Staging photo stays private, even after review. It won’t appear in other accounts’ photo feeds.").waitFor();
          await retainedDraft();
          assert.equal(exactReceiptReads, 1);
          assert.deepEqual(requests, { jpeg:2, posts:1, pending:0, review:0 });
          assert.equal(await page.getByRole("button", {name:"View earlier post",exact:true}).count(), 1);
          assert.equal(await page.getByRole("button", {name:"Allow another publish attempt",exact:true}).count(), 0);
          assert.deepEqual(failures, []);
          return;
        }
        await visibleText("Post saved.").waitFor();
        assert.deepEqual([requests.jpeg, requests.posts], [resizedRetry ? 2 : 1, 1],
          "only an explicit retry sends the same prepared JPEG; there is exactly one post");
        if (resizedViewer) {
          await page.getByRole("button", {name:"View your post", exact:true}).waitFor();
          if (process.env.PENCHANT_SMOKE_STAGING_PHOTO_RECEIPT === "1") {
            await visibleText("Couldn’t confirm photo review. Your post is saved. You don’t need to publish again.").waitFor();
            await visibleText("This Staging photo stays private, even after review. It won’t appear in other accounts’ photo feeds.").waitFor();
          }
          assert.equal(authored?.product_moderation?.status, "pending");
          let viewImageReads = 0;
          await page.route((url) => url.href === finalLocator || url.pathname === "/functions/v1/private-listing-photo",
            (route) => {
              viewImageReads++;
              return route.abort();
            });
          const waitForCatalog = () => page.waitForResponse((response) =>
            new URL(response.url()).pathname === "/rest/v1/products" &&
            response.request().method() === "GET" && response.ok()).then((response) => response.json());
          await page.goto(origin + "/profile");
          const sign = (name) => page.getByRole("button", {name,exact:true});
          await sign("Sign Out").press("Enter");
          await sign("Sign In").waitFor();
          await sign("Sign In").press("Enter");
          await page.getByPlaceholder("Email", {exact:true}).fill(commerceBuyerEmail);
          await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
          await sign("Sign in").press("Enter");
          await page.waitForURL(origin + "/profile");
          await visibleText(commerceBuyerEmail).waitFor();
          await page.goto(origin + "/category/home");
          const field = page.getByRole("textbox", {name:"Search in Home",exact:true});
          await field.waitFor();
          const refreshPhotos = async () => {
            const controls = page.getByRole("button", { name: /^(Refresh photos|Check for category photos)$/ });
            await controls.first().click();
          };
          const pendingRead = waitForCatalog();
          await refreshPhotos();
          const returningRows = await pendingRead;
          assert.ok(returningRows.some((row) => row.id === expectedId && row.product_moderation?.status === "pending"));
          await field.fill("Keepsake");
          const card = sign("Open " + postTitle);
          await visibleText("No photos match these filters").waitFor();
          assert.equal(await card.count(),0);
          assert.equal(viewImageReads,0,"pending derivative is not requested by the viewer");
          authored = { ...authored, product_moderation:{...authored.product_moderation,status:"approved"} };
          state.collectionAdditions = [authored];
          const approvedRead = waitForCatalog();
          await refreshPhotos();
          assert.ok((await approvedRead).some((row) => row.id === expectedId && row.product_moderation?.status === "approved"));
          await visibleText("No photos match these filters").waitFor();
          assert.equal(await field.inputValue(),"Keepsake");
          assert.equal(await card.count(),0, "moderation approval does not move a private photo into the wall");
          assert.equal(viewImageReads,0);
          await page.goto(origin + "/" + expectedId);
          await page.getByRole("heading", {name:postTitle,exact:true}).waitFor();
          assert.equal(await sign("Edit Post").count(),0);
          assert.equal(await sign("Open Link").count(),0);
          await visibleText("Private photo unavailable").waitFor();
          assert.equal(await visibleText(story).count(), 0, "a private photo’s story is not displayed to another account");
          assert.equal(await sign("Retry photo").count(),0);
          assert.equal(viewImageReads,0,"a direct link must not fetch the private derivative or its owner-only gateway");
          assert.equal(state.commerceBuyerSignIns, 1);
          assert.deepEqual([requests.jpeg, requests.posts, state.saveWrites], [2,1,0]);
        }
        assert.deepEqual(failures, []);
        return;
      }
      await visibleText("The photo wasn’t uploaded. Choose a photo under 5 MB. Your draft is still here.").waitFor();
      await page.getByText(/Choose a photo under 5 MB\.$/).filter({ visible: true }).waitFor();
      await retainedDraft();
      assert.deepEqual(requests, { jpeg: 0, posts: 0, pending: 0, review: 0 });

      // Picked metadata can refer to a different expected type than the bytes.
      // Our intercepted Storage route still requires accurate JPEG MIME and bytes.
      await choose({ name: "mislabelled.png", mimeType: "image/png", buffer: replacementJpeg }, "Change photo");
      await visibleText("Photo Ready").waitFor();
      assert.equal(await heicHint.count(), 0);
      await publish.click();
      await visibleText("Photo storage rejected the upload (400). No post was saved. Your draft is still here.").waitFor();
      await visibleText("Keep this draft. Note the error number and approximate time so Staging can be checked.").waitFor();
      assert.equal(await page.getByText("Private synthetic backend diagnostic").count(), 0);
      const diagnostic = page.getByTestId("staging-storage-diagnostic");
      assert.equal(await diagnostic.count(), 0);
      await page.getByRole("button", { name: "Show upload details", exact: true }).press("Enter");
      await diagnostic.waitFor();
      assert.match(await diagnostic.innerText(), /^Staging photo upload · HTTP 400 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · No post attempted$/);
      const retiredUploadCopy = process.env.PENCHANT_SMOKE_STAGE_COPY_RETIRED_UPLOAD_DETAILS === "1";
      const firstUploadDetails = retiredUploadCopy ? await diagnostic.innerText() : null;
      if (retiredUploadCopy) {
        await page.evaluate(() => {
          const writes = [];
          let release;
          Object.defineProperty(navigator,"clipboard",{ configurable:true, value:{writeText(value) {
            writes.push(value);
            return writes.length === 1 ? new Promise((resolve) => { release = resolve; }) : Promise.resolve();
          } } });
          window.__fixtureUploadDetailsClipboard = { writes, finish: () => release?.() };
        });
        await page.getByRole("button",{name:"Copy upload details",exact:true}).press("Enter");
        await page.waitForFunction(() => window.__fixtureUploadDetailsClipboard.writes.length === 1);
        assert.deepEqual(await page.evaluate(() => window.__fixtureUploadDetailsClipboard.writes),[firstUploadDetails]);
        assert.equal(await visibleText("Upload details copied. Nothing was sent.").count(),0);
        assert.deepEqual(requests, { jpeg: 1, posts: 0, pending: 0, review: 0 });
      }
      if (process.env.PENCHANT_SMOKE_STAGE_COPY_UPLOAD_DETAILS === "1") {
        const copy = page.getByRole("button",{name:"Copy upload details",exact:true});
        await context.grantPermissions(["clipboard-read","clipboard-write"],{origin});
        await copy.press("Enter");
        await visibleText("Upload details copied. Nothing was sent.").waitFor();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()),await diagnostic.innerText(),
          "copy is exactly the safe status: no draft, image, raw response or identifiers");
        assert.deepEqual(requests, { jpeg: 1, posts: 0, pending: 0, review: 0 });
        await page.evaluate(() => Object.defineProperty(navigator.clipboard,"writeText",{
          configurable:true, value:() => Promise.reject(new Error("Fixture denial")),
        }));
        await copy.press("Enter");
        await visibleText("Couldn’t copy automatically. Select the upload details above to copy them.").waitFor();
        await diagnostic.waitFor();
        assert.deepEqual(requests, { jpeg: 1, posts: 0, pending: 0, review: 0 });
      }
      if (stageUploadDetailsLedger) {
        let writes = 0;
        await page.route((url) => new URL(url).origin === origin &&
          /\/rest\/v1\/rpc\/(?:new_ledger_request_id|accept_ledger_feedback)$/.test(new URL(url).pathname), (route) => {
          writes += 1;
          return route.abort();
        });
        const report = page.getByRole("button", { name: "Report upload problem privately", exact: true });
        await report.press("Enter");
        const ledgerHeading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
        await ledgerHeading.waitFor();
        await visibleText("Feedback about: Posting and editing").waitFor();
        const feedback = page.getByRole("textbox", { name: "Your feedback", exact: true });
        assert.equal(await feedback.inputValue(), "", "the private form does not acquire the open diagnostic or draft");
        assert.equal(writes, 0, "opening the form makes no feedback request");
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await ledgerHeading.waitFor({ state: "hidden" });
        await report.and(page.locator(":focus")).waitFor();
        await diagnostic.waitFor();
        assert.equal(writes, 0);
      }
      await retainedDraft();
      assert.deepEqual(requests, { jpeg: 1, posts: 0, pending: 0, review: 0 });
      await publish.click();
      await visibleText("Photo storage rejected the upload (503). No post was saved. Your draft is still here.").waitFor();
      assert.equal(await diagnostic.count(), 0, "retrying removes the previous explanation");
      await page.getByRole("button", { name: "Show upload details", exact: true }).press("Enter");
      assert.match(await diagnostic.innerText(), /HTTP 503/);
      if (retiredUploadCopy) {
        const currentUploadDetails = await diagnostic.innerText();
        await page.evaluate(async () => {
          window.__fixtureUploadDetailsClipboard.finish();
          await new Promise(requestAnimationFrame);
        });
        assert.equal(await visibleText("Upload details copied. Nothing was sent.").count(),0,
          "late success from the first error must not confirm copying the new error");
        assert.equal(await diagnostic.innerText(),currentUploadDetails);
        assert.deepEqual(requests, { jpeg: 2, posts: 0, pending: 0, review: 0 });
        await page.getByRole("button",{name:"Copy upload details",exact:true}).press("Enter");
        await visibleText("Upload details copied. Nothing was sent.").waitFor();
        assert.deepEqual(await page.evaluate(() => window.__fixtureUploadDetailsClipboard.writes),
          [firstUploadDetails,currentUploadDetails]);
      }
      await page.getByRole("button", { name: "Hide upload details", exact: true }).press("Enter");
      await diagnostic.waitFor({ state: "hidden" });
      await visibleText("Try again later with this same draft. You don't need to choose the photo again.").waitFor();
      await retainedDraft();
      assert.deepEqual(requests, { jpeg: 2, posts: 0, pending: 0, review: 0 });
      const [reviewResponse] = await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === "/functions/v1/moderate-product-image"
          && response.status() === 503),
        publish.click(),
      ]);
      await reviewResponse.finished();
      await visibleText("Post saved.").waitFor();
      await page.getByRole("button", { name: "View your post", exact: true }).waitFor();
      assert.equal(await browse.inputValue(), "", "clear only after the post receipt");
      assert.deepEqual(requests, { jpeg: 3, posts: 1, pending: 1, review: 1 });
      if (stageAuthorPendingText) {
        const priorLocator = finalLocator;
        await page.getByRole("button", { name: "View your post", exact: true }).press("Enter");
        await page.waitForURL(origin + "/" + expectedId);
        await page.getByRole("heading", { name: postTitle, exact: true }).waitFor();
        await visibleText("Photo review is pending.").waitFor();
        assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
        await page.getByRole("button", { name: "Edit Post", exact: true }).press("Enter");
        await page.waitForURL(origin + "/edit/" + expectedId);
        const forbidden = page.getByRole("button", { name: /Choose (a different|replacement) photo|Save replacement photo/ });
        const input = page.getByLabel("Title", { exact: true });
        await input.waitFor();
        assert.equal(await forbidden.count(), 0);
        assert.equal(await visibleText("Replace listing photo").count(), 0,
          "the author is synthetic but not on the distinct replacement test allowlist");
        assert.equal(await input.inputValue(), postTitle);
        await input.fill(editedTitle);
        const saved = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/products" &&
          response.request().method() === "PATCH");
        await page.getByRole("button", { name: "Save changes", exact: true }).press("Enter");
        assert.equal((await saved).status(), 200);
        await page.waitForURL(origin + "/" + expectedId);
        await page.getByRole("heading", { name: editedTitle, exact: true }).waitFor();
        await visibleText("Photo review is pending.").waitFor();
        assert.equal(titleEdits, 1);
        assert.equal(authored.image_url, priorLocator);
        assert.equal(authored.caption, story);
        assert.equal(authored.url, null);
        assert.deepEqual(requests, { jpeg: 3, posts: 1, pending: 1, review: 1 });
        assert.equal(privateReads, 0);
      }
      assert.equal(moderationConsole.some((line) => line.includes(privateReviewDiagnostic) ||
        line.includes("Moderation Edge Function returned an error") || line.includes("Moderation response body")), false);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (clearOptionalDetailsSmoke) {
      await exerciseClearOptionalDetails({ author: page, authorContext: context, browser, origin, photoId: publishedSellerListingId,
        photoPaths: [...commercePhotos.keys()], state, failures, recheckOpenSource: sourceRecheckSmoke });
      return;
    }
    if (workshopCategoryHandoff) {
      const [bytes, knownBytes] = [...commercePhotos.values()];
      const knownPhotoUrl = origin + [...commercePhotos.keys()][1];
      const path = "/category/home";
      const postId = publishedSellerListingId;
      const topic = "fixture";
      const singleCaptionComposer = process.env.PENCHANT_SMOKE_CATEGORY_WALL_COLLECTION_CONTINUITY === "1";
      const newTitle = singleCaptionComposer ? "Window-Side Vise holds the glass fixture steady" : "Window-Side Vise";
      const newCaption = "This vise keeps the glass fixture steady";
      const seedTitle = "Quiet Shop Cabinet";
      const seed = { id: returnNextPhotoId, title: seedTitle, category: "home", brand: null,
        caption: "I keep a spare fixture in this cabinet", price: null, url: null,
        image_url: knownPhotoUrl, user_id: sellerId,
        product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
      assert.ok(Buffer.isBuffer(bytes) && Buffer.isBuffer(knownBytes) && !bytes.equals(knownBytes));
      state.collectionAdditions = workshopFirstCategoryPhoto ? [] : [seed];
      state.onboardingProgress = { user_id: commerceCreatorId, version: 1, status: "completed" };
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await button("Sign in").press("Enter");
      await page.waitForURL(origin + "/");
      const idsSeen = [];
      const categoryImpression = (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return false;
        const event = request.postDataJSON();
        return event.event_type === "product_impression" && event.metadata?.source === "category";
      };
      page.on("request", (request) => {
        if (categoryImpression(request)) idsSeen.push(request.postDataJSON().product_id);
      });
      const initialImpression = workshopFirstCategoryPhoto ? null : page.waitForResponse((response) =>
        categoryImpression(response.request()) && response.request().postDataJSON().product_id === seed.id);
      await page.goto(origin + path);
      const field = page.getByRole("textbox", { name: "Search in Home", exact: true });
      if (workshopFirstCategoryPhoto) {
        await visibleText("No Home posts yet").waitFor();
        await field.fill(topic);
        await visibleText("No posts match these filters").waitFor();
        assert.deepEqual(idsSeen, []);
      } else {
        await field.fill(topic);
        await button(`Open ${seedTitle}`).scrollIntoViewIfNeeded();
        assert.equal((await initialImpression).status(), 201);
      }
      const newCard = button(`Open ${newTitle}`);
      assert.equal(await newCard.count(), 0);

      const author = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" });
      let post;
      try {
        await author.route((url) => url.origin !== origin, async (route) => {
          failures.push("Unexpected author origin: " + new URL(route.request().url()).origin);
          await route.abort();
        });
        await author.routeWebSocket(/.*/, (socket) => {
          failures.push("Unexpected author WebSocket: " + new URL(socket.url()).origin);
          socket.close();
        });
        const authorPage = await author.newPage();
        authorPage.on("pageerror", (error) => failures.push(error.message));
        post = await publishReturningCreatorPhoto(authorPage, { origin, authorId: commerceCreatorId,
          email: testerEmail, password: testerPassword, postId, title: newTitle, caption: newCaption, bytes,
          createdAt: "2026-12-20T10:00:00Z", retryImage: true, requiresAccount: appAccountGateSmoke, singleCaptionComposer });
      } finally {
        await author.close();
      }
      assert.ok(post && post.user_id !== commerceBuyerId);
      await context.route((url) => url.href === post.image_url,
        (route) => route.fulfill({ status: 200, contentType: "image/png", body: bytes }));
      if (process.env.PENCHANT_SMOKE_CATEGORY_WALL_COLLECTION_CONTINUITY === "1") {
        const refresh = button("Refresh photos");
        const hiddenUntilApproved = { ...post, product_moderation: { status: "pending", is_hidden: false, is_blurred: false } };
        state.collectionAdditions = [seed, hiddenUntilApproved];
        const pendingRead = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/products" &&
          response.request().method() === "GET" && response.ok());
        await refresh.press("Enter");
        const pendingRows = await (await pendingRead).json();
        assert.ok(Array.isArray(pendingRows) && pendingRows.some((row) => row.id === postId),
          "the mock returns the pending row, so hiding it is enforced by the display");
        await refresh.waitFor();
        assert.equal(await newCard.count(), 0);
        assert.ok(!idsSeen.includes(postId));
        assert.equal(state.commerceBuyerSaveAttempts, 0);

        const approved = { ...post, product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
        state.collectionAdditions = [seed, approved];
        const visibleImpression = page.waitForResponse((response) =>
          categoryImpression(response.request()) && response.request().postDataJSON().product_id === postId);
        await refresh.press("Enter");
        const wall = page.getByTestId("category-photos-screen");
        const tile = wall.getByTestId("discover-wall-tile").filter({ has: newCard });
        await tile.waitFor();
        assert.equal(await tile.getByText(newTitle, { exact: true }).count(), 0, "the caption belongs in the opened post");
        assert.equal(await field.inputValue(), topic, "the viewer keeps their caption search as the wall refreshes");
        await newCard.scrollIntoViewIfNeeded();
        assert.equal((await visibleImpression).status(), 201);
        const collectionName = "Fixture Workshop Picks";
        await collectCategoryPhotos({ page, context, first: newCard, second: button(`Open ${seedTitle}`), listName: collectionName });
        assert.equal(state.commerceBuyerSaveAttempts, 0);
        await newCard.press("Enter");
        await page.waitForURL(origin + "/" + postId);
        await page.getByRole("heading", { name: newTitle, exact: true }).waitFor();
        assert.equal(await visibleText(newCaption).count(), 0, "the single caption is not written twice");
        await page.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
        {
          await button("Back from listing").press("Enter");
          await page.waitForURL(origin + path);
          await newCard.and(page.locator(":focus")).waitFor();
          const beforeWithdrawal = idsSeen.filter((id) => id === postId).length;
          state.collectionAdditions = [seed, {
            ...approved, product_moderation: { status: "hidden", is_hidden: true, is_blurred: false },
          }];
          const withdrawnRead = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/products" &&
            response.request().method() === "GET" && response.ok());
          await refresh.press("Enter");
          await withdrawnRead;
          await newCard.waitFor({ state: "hidden" });
          await button(`Open ${seedTitle}`).waitFor();
          assert.equal(await field.inputValue(), topic);
          assert.equal(idsSeen.filter((id) => id === postId).length, beforeWithdrawal);
          assert.equal(await wall.getByTestId("discover-wall-tile").filter({ has: newCard }).count(), 0);
        }

        let forbiddenPhotoLookups = 0;
        let blockedSellerPhotoLookups = 0;
        const countDirectReads = (request) => {
          const url = new URL(request.url());
          if (url.pathname !== "/rest/v1/products" || request.method() !== "GET") return;
          const ids = url.searchParams.get("id") ?? "";
          if (ids.includes(postId)) forbiddenPhotoLookups += 1;
          if (ids.includes(seed.id)) blockedSellerPhotoLookups += 1;
        };
        page.on("request", countDirectReads);
        const exerciseRecovery = process.env.PENCHANT_SMOKE_COLLECTION_PHOTO_RETRY === "1";
        const sellerRetry = exerciseRecovery && process.env.PENCHANT_SMOKE_COLLECTION_SELLER_RETRY === "1";
        if (sellerRetry) state.failBlockReads = true;
        else if (exerciseRecovery) state.failCatalog = true;
        await openCategoryCollection({ page, origin, listName: collectionName });
        if (exerciseRecovery) {
          await page.getByRole("alert").filter({ hasText: "Can’t check collection photos right now." }).waitFor();
          assert.equal(await button(`Open ${seedTitle}`).count(), 0, "an unreadable catalog or visibility list cannot authorize cached cards");
          assert.equal(await page.getByText("No available photos in this collection", { exact: true }).count(), 0);
          if (sellerRetry) {
            state.failBlockReads = false;
            state.blocked = true;
            const expectedCheck = page.waitForResponse((response) =>
              new URL(response.url()).pathname === "/rest/v1/seller_blocks" && response.ok());
            const catalogBefore = state.catalogReads;
            await button("Retry collection photos").press("Enter");
            await expectedCheck;
            await visibleText("No available photos in this collection").waitFor();
            assert.equal(await button(`Open ${seedTitle}`).count(), 0, "the blocked seller's photo remains excluded");
            assert.equal(await newCard.count(), 0, "the withdrawn photo remains excluded");
            assert.equal(state.catalogReads, catalogBefore, "retry repairs only the failed visibility read");
            assert.equal(state.blockWrites + state.unblockWrites, 0, "read retries do not mutate block preferences");
            assert.equal(blockedSellerPhotoLookups, 0, "a known blocked photo is not requested through older public fallback");
            await page.goto(origin + "/" + seed.id);
            await page.getByRole("alert").filter({ hasText: "Photo unavailable" }).waitFor();
            assert.equal(await page.getByRole("heading", { name: seedTitle, exact: true }).count(), 0);
            assert.equal(blockedSellerPhotoLookups, 0, "a direct link respects the same known block without a fallback lookup");
            state.blocked = false;
            await openCategoryCollection({ page, origin, listName: collectionName });
          } else {
            state.failCatalog = false;
            await button("Retry collection photos").press("Enter");
          }
        }
        await button(`Open ${seedTitle}`).waitFor();
        assert.equal(await newCard.count(), 0, "a known withdrawn photo stays out of the saved collection too");
        assert.equal(forbiddenPhotoLookups, 0, "known withdrawn content is not fetched as an unknown record");
        page.off("request", countDirectReads);

        if (exerciseRecovery) {
          let olderReads = 0;
          const withdrawOnReturn = process.env.PENCHANT_SMOKE_COLLECTION_OLDER_WITHDRAW_ON_RETURN === "1";
          let withdrewDuringDetail = false;
          let releaseOlder;
          const held = new Promise((resolve) => { releaseOlder = resolve; });
          state.collectionAdditions = [seed];
          await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
              (url.searchParams.get("id") ?? "").includes(postId), async (route) => {
            const headers = route.request().headers();
            assert.ok(headers.apikey, "older photos are checked with the public key");
            assert.equal(headers.authorization, "Bearer " + headers.apikey);
            assert.ok(!headers.cookie, "older reads never send the viewer cookie");
            olderReads += 1;
            if (olderReads === 1) {
              await held;
              await route.fulfill({ status: 503, json: { code: "synthetic-outage" } });
            } else {
              await route.fulfill({ status: 200, json: withdrewDuringDetail ? [] : [approved] });
            }
          });
          try {
            await openCategoryCollection({ page, origin, listName: collectionName });
            await visibleText("Checking older collection photos…").waitFor();
            await button(`Open ${seedTitle}`).waitFor();
            assert.equal(await newCard.count(), 0);
            releaseOlder();
            await page.getByRole("alert").filter({ hasText: "Can’t check older collection photos right now." }).waitFor();
            await button(`Open ${seedTitle}`).waitFor();
            assert.equal(await page.getByText("No available photos in this collection", { exact: true }).count(), 0);
            assert.equal(olderReads, 1, "the failed public read is not retried implicitly");
            await button("Retry older collection photos").press("Enter");
            await newCard.waitFor();
            assert.equal(olderReads, 2);
            if (process.env.PENCHANT_SMOKE_COLLECTION_OLDER_ACCOUNT_RETURN === "1") {
              const collections = page.getByRole("tab", { name: "Collections", exact: true });
              const ownerList = button("Open private list: " + collectionName);
              const signInAs = async (email) => {
                await page.goto(origin + "/sign-in?profile=1");
                await page.getByPlaceholder("Email", { exact: true }).fill(email);
                await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
                await button("Sign in").press("Enter");
                await page.waitForURL(origin + "/profile");
                await button("Sign Out").waitFor();
              };
              const signOut = async () => {
                await button("Sign Out").press("Enter");
                await button("Sign Out").waitFor({ state: "hidden" });
              };
              await newCard.press("Enter");
              await page.waitForURL(origin + "/" + postId);
              await page.getByRole("heading", { name: newTitle, exact: true }).waitFor();
              assert.equal(await button("Open Link").count(), 0);
              withdrewDuringDetail = withdrawOnReturn;
              const beforeReturn = olderReads;
              const returnRead = withdrawOnReturn ? page.waitForResponse((response) => {
                const url = new URL(response.url());
                return url.pathname === "/rest/v1/products" && (url.searchParams.get("id") ?? "").includes(postId) &&
                  response.request().method() === "GET" && response.ok();
              }) : null;
              await button("Back from listing").press("Enter");
              await page.waitForURL(origin + "/profile");
              await collections.waitFor();
              if (await collections.getAttribute("aria-selected") !== "true") await collections.press("Enter");
              await ownerList.waitFor();
              if (await ownerList.getAttribute("aria-pressed") !== "true") await ownerList.press("Enter");
              if (returnRead) {
                assert.deepEqual(await (await returnRead).json(), []);
                assert.ok(olderReads > beforeReturn, "return checks that the older photo is still public");
                await visibleText("Checking older collection photos…").waitFor({ state: "hidden" });
                assert.equal(await newCard.count(), 0, "the withdrawn older member cannot reappear in the collection");
                await button(`Open ${seedTitle}`).waitFor();
              } else await newCard.waitFor();
              await button("Sign Out").waitFor();
              await signOut();
              const afterOwnerReads = olderReads;
              await signInAs(testerEmail);
              await collections.press("Enter");
              await visibleText("Hold a photo to add it to a private collection.").waitFor();
              assert.equal(await ownerList.count(), 0, "a different account cannot see the private list name");
              assert.equal(await newCard.count(), 0, "a different account cannot see the old member photo");
              assert.equal(olderReads, afterOwnerReads, "opening the second account's collections never re-queries the first account's member");
              await signOut();
              withdrewDuringDetail = false;
              await signInAs(commerceBuyerEmail);
              await collections.press("Enter");
              await ownerList.press("Enter");
              await newCard.waitFor();
              await button(`Open ${seedTitle}`).waitFor();
              assert.ok(olderReads > afterOwnerReads, "the returning owner verifies the older photo again");
              assert.equal(state.commerceBuyerSaveAttempts, 0, "collecting and reopening never change global Saved");
            }
          } finally {
            releaseOlder();
          }
        } else {
          state.collectionAdditions = [seed, approved];
          await openCategoryCollection({ page, origin, listName: collectionName });
          await newCard.waitFor();
        }
        await button(`Open ${seedTitle}`).waitFor();
        assert.equal(state.commerceBuyerSaveAttempts, 0, "moderation never changes a viewer’s global Saved state");
        assert.equal(state.commerceBuyerSaveAttempts, 0);
        assert.deepEqual(failures, []);
        return;
      }
      state.collectionAdditions = workshopFirstCategoryPhoto ? [post] : [seed, post];
      const refresh = button("Refresh photos");
      const before = await page.evaluate(() => performance.timeOrigin);
      if (workshopFirstCategoryPhoto) {
        // An unsuccessful read is not another empty result. Wait for a
        // deliberate retry after the catalog is again available.
        state.failCatalog = true;
        const failed = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/products" &&
          response.request().method() === "GET");
        await button("Check for category photos").press("Enter");
        assert.equal((await failed).status(), 503);
        await page.getByRole("alert").filter({ hasText: "Couldn’t load products right now." }).waitFor();
        assert.equal(await visibleText("No posts match these filters").count(), 0);
        assert.equal(await newCard.count(), 0);
        assert.equal(state.commerceBuyerSaveAttempts, 0);
        state.failCatalog = false;
      }
      const newImpression = page.waitForResponse((response) => categoryImpression(response.request()) &&
        response.request().postDataJSON().product_id === postId);
      if (workshopFirstCategoryPhoto) await button("Retry products").and(page.locator(":focus")).press("Enter");
      else await refresh.press("Enter");
      await newCard.getByText(/vise keeps the glass fixture steady/).waitFor();
      await newCard.scrollIntoViewIfNeeded();
      assert.equal((await newImpression).status(), 201);
      await (workshopFirstCategoryPhoto ? field : refresh).and(page.locator(":focus")).waitFor();
      assert.equal(await field.inputValue(), topic);
      assert.equal(await page.evaluate(() => performance.timeOrigin), before);
      await newCard.press("Enter");
      await page.waitForURL(origin + "/" + postId);
      await page.getByRole("heading", { name: newTitle, exact: true }).waitFor();
      await visibleText(newCaption).waitFor();
      await page.waitForFunction((src) => [...document.images].some((image) =>
        image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
      assert.equal(await page.getByRole("heading", { name: "Optional product source", exact: true }).count(), 0);
      assert.equal(state.commerceBuyerSaveAttempts, 0, "refreshing and viewing don't save anything");
      if (creatorPhotoPath) {
        await button("View creator profile").press("Enter");
        await page.waitForURL(origin + "/seller/" + commerceCreatorId);
        const creatorSearch = page.getByPlaceholder("Search this creator’s posts", { exact: true });
        await creatorSearch.fill("stéady");
        const excerpt = newCard.getByText(/glass fixture steady$/);
        await excerpt.waitFor();
        const shownExcerpt = await excerpt.textContent();
        assert.ok(shownExcerpt && shownExcerpt.length < newCaption.length);
        assert.equal(await newCard.evaluate((node, desc) => node.getAttribute("aria-describedby")
          ?.split(" ").some((id) => document.getElementById(id)?.textContent === desc), shownExcerpt), true);
        assert.equal(await button(`Open ${seedTitle}`).count(), 0, "another creator's matching workshop post stays separate");
        assert.equal(state.commerceBuyerSaveAttempts, 0, "looking through a creator's posts doesn't save one");
        if (creatorPhotoFeedback) {
          const location = page.url();
          const ledger = button("Ledger");
          await ledger.press("Enter");
          const panel = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
          await panel.waitFor();
          await visibleText("Feedback about: Creator").waitFor();
          await button("I didn’t like something").press("Enter");
          const draft = page.getByRole("textbox", { name: "Your feedback", exact: true });
          await draft.fill(scopedFeedbackText);
          await button("Send privately").press("Enter");
          await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
          assert.equal(await draft.inputValue(), scopedFeedbackText);
          await button("Retry sending privately").press("Enter");
          await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
          await button("Close").press("Enter");
          await panel.waitFor({ state: "hidden" });
          assert.equal(page.url(), location);
          assert.equal(await creatorSearch.inputValue(), "stéady");
          await excerpt.waitFor();
          assert.equal(state.commerceBuyerSaveAttempts, 0, "feedback doesn't act on the photo");
          assert.equal(ledgerMintCount, 1);
          assert.equal(ledgerPuts.length, 2);
          assert.equal(ledgerPuts[0], ledgerPuts[1]);
          for (const viewer of [commerceBuyerId, commerceCreatorId, null]) {
            await assert.rejects(asLedgerViewer(ledgerDb, viewer, "select * from public.feedback_ledger"), { code: "42501" });
          }
          const rows = await readOperatorLedger(ledgerDb);
          assert.equal(rows.length, 1);
          assert.equal(rows[0].body, scopedFeedbackText);
          const report = summarizeLedger(rows.map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() })), { expected: 1 });
          assert.deepEqual(report.groups, [{ surface: "creator", kind: "disliked", count: 1 }]);
          assert.doesNotMatch(JSON.stringify(report), /which of these cards|stéady|\/seller\//);
        }
        await newCard.press("Enter");
        await page.waitForURL(origin + "/" + postId);
        await page.getByRole("heading", { name: newTitle, exact: true }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Edit Product", exact: true }).count(), 0);
        await page.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
      } else if (!workshopFirstCategoryPhoto) {
        const related = button(`Open related listing: ${seedTitle}`);
        await related.waitFor();
        await related.locator("img").waitFor();
        const earlierFocus = await related.getAttribute("id");
        assert.ok(earlierFocus);
        await related.press("Enter");
        await page.waitForURL(origin + "/" + seed.id);
        await button("Back from listing").press("Enter");
        await page.waitForURL(origin + "/" + postId);
        await page.waitForFunction((id) => document.activeElement?.id === id, earlierFocus);
      }

      const save = button("Save product");
      const waitForSave = () => page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/product_saves" &&
        reply.request().method() === "POST");
      const [failed] = await Promise.all([waitForSave(), save.press("Enter")]);
      assert.equal(failed.status(), 503);
      await page.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).waitFor();
      const [done] = await Promise.all([waitForSave(), save.press("Enter")]);
      assert.equal(done.status(), 201);
      await button("Remove saved product").waitFor();
      if (workshopFirstCategoryPhoto) {
        await button("Back from listing").press("Enter");
        await page.waitForURL(origin + path);
        assert.equal(await field.inputValue(), topic);
        await newCard.and(page.locator(":focus")).waitFor();
        await button("Back from category").press("Enter");
        const profile = page.getByRole("tab", { name: /Profile$/ });
        await profile.press("Enter");
        await page.waitForURL(origin + "/profile");
      } else {
        await page.goto(origin + "/profile");
      }
      await newCard.waitFor();
      await page.reload();
      await newCard.waitFor();
      assert.equal(await button(`Open ${seedTitle}`).count(), 0, "browsing the related photo didn't add it to Saved");
      assert.equal(state.commerceBuyerSignIns, 1, "reopening Saved restores the synthetic viewer session");
      assert.equal(state.commerceBuyerSaves, 1);
      assert.equal(state.commerceBuyerSaveAttempts, 2);
      assert.equal(idsSeen.filter((id) => id === seed.id).length, workshopFirstCategoryPhoto ? 0 : 1, "a refresh must not invent or replay a collection impression");
      assert.equal(idsSeen.filter((id) => id === postId).length, 1);
      assert.equal(state.commerceBuyerShopClicks, 0);
      assert.equal(state.shopClicks, 0);

      if (workshopRestoreUnavailableSave) {
        const beforeRefresh = await page.evaluate(() => performance.timeOrigin);
        await newCard.press("Enter");
        await page.waitForURL(origin + "/" + postId);
        await visibleText(newCaption).waitFor();
        state.collectionAdditions = [{ ...post, product_moderation: { status: "hidden", is_hidden: true, is_blurred: false } }];
        await button("Refresh photo details").press("Enter");
        const withdrawn = page.getByRole("alert").filter({ hasText: "Photo unavailable" });
        await withdrawn.waitFor();
        assert.equal(await visibleText(newCaption).count(), 0, "the refreshed page must not render a withdrawn caption");
        assert.equal(await page.locator(`img[src="${post.image_url}"]`).count(), 0, "the withdrawn image is no longer rendered");
        assert.equal(await button("Open Link").count(), 0);
        assert.equal(await button("Remove saved product").count(), 0);
        await button("Back from listing").and(page.locator(":focus")).press("Enter");
        await page.waitForURL(origin + "/profile");
        const unavailable = visibleText("Your saved photos aren’t available");
        const check = button("Refresh Saved photos");
        await unavailable.waitFor();
        assert.equal(await visibleText("No saved photos yet").count(), 0, "unavailable media is not an empty bookmark list");
        const readCatalog = async () => {
          const fresh = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/products" &&
            reply.request().method() === "GET");
          await check.press("Enter");
          assert.equal((await fresh).status(), 200);
        };
        await readCatalog();
        await unavailable.waitFor();
        await check.and(page.locator(":focus")).waitFor();
        assert.equal(await newCard.count(), 0);
        assert.equal(state.commerceBuyerSaved, true);
        state.failCatalog = true;
        const outage = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/products" &&
          reply.request().method() === "GET");
        await check.press("Enter");
        assert.equal((await outage).status(), 503);
        await page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." }).waitFor();
        assert.equal(await visibleText("No saved photos yet").count(), 0);
        assert.equal(await unavailable.count(), 0, "a read failure is not a verified unavailable collection");
        assert.equal(state.commerceBuyerSaved, true);
        state.failCatalog = false;
        state.collectionAdditions = [post];
        await button("Retry Saved").and(page.locator(":focus")).press("Enter");
        await newCard.waitFor();
        await page.getByRole("textbox", { name: "Search saved photos", exact: true }).and(page.locator(":focus")).waitFor();
        assert.equal(await page.evaluate(() => performance.timeOrigin), beforeRefresh);
        assert.equal(state.commerceBuyerSaveAttempts, 2, "neither refresh can replay the original Save");
        assert.equal(state.commerceBuyerSaves, 1);
        assert.equal(state.commerceBuyerShopClicks, 0);
      }

      if (workshopRestorePhotoLibraries) {
        const history = button("Recently Viewed");
        const backFromHistory = button("Back from Recently Viewed");
        const detailPath = origin + "/" + postId;
        const historyPath = origin + "/recently-viewed";
        await history.press("Enter");
        await page.waitForURL(historyPath);
        await visibleText("History is off. Turn it on to keep the last 12 photos you open.").waitFor();
        await button("Turn on history").press("Enter");
        await visibleText("Nothing to show yet").waitFor();
        assert.equal(await newCard.count(), 0, "turning on history does not backfill the earlier viewing or Save");
        await backFromHistory.press("Enter");
        await page.waitForURL(origin + "/profile");
        await newCard.press("Enter");
        await page.waitForURL(detailPath);
        await page.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
        await button("Back from listing").press("Enter");
        await page.waitForURL(origin + "/profile");
        await history.press("Enter");
        await page.waitForURL(historyPath);
        await newCard.waitFor();
        state.collectionAdditions = [{ ...post, product_moderation: { status: "hidden", is_hidden: true, is_blurred: false } }];
        const checkHistory = button("Check photo availability");
        await checkHistory.press("Enter");
        await visibleText("Your viewed photos aren’t available").waitFor();
        assert.equal(await newCard.count(), 0);
        await backFromHistory.press("Enter");
        await page.waitForURL(origin + "/profile");
        await visibleText("Your saved photos aren’t available").waitFor();
        assert.equal(state.commerceBuyerSaved, true);
        await history.press("Enter");
        await page.waitForURL(historyPath);
        state.collectionAdditions = [post];
        await checkHistory.press("Enter");
        await newCard.waitFor();
        await backFromHistory.press("Enter");
        await page.waitForURL(origin + "/profile");
        await newCard.waitFor();
        assert.equal(state.commerceBuyerSaveAttempts, 2, "checking either list does not create a new Save");
        assert.equal(state.commerceBuyerSaves, 1);
        assert.equal(state.commerceBuyerShopClicks, 0);
      }

      if (savedCaptionWorkshop) {
        // Save the second photo deliberately, so losing a caption or a failed
        // mutation cannot be mistaken for an empty or replaced collection.
        const seedCard = button(`Open ${seedTitle}`);
        await page.goto(origin + path);
        await seedCard.press("Enter");
        await page.waitForURL(origin + "/" + seed.id);
        const [seedSaved] = await Promise.all([waitForSave(), button("Save product").press("Enter")]);
        assert.equal(seedSaved.status(), 201);
        await button("Remove saved product").waitFor();
        await page.goto(origin + "/profile");
        await seedCard.waitFor();
        const savedSearch = page.getByRole("textbox", { name: "Search saved photos", exact: true });
        const term = "stÉady";
        const applyCaptionSearch = async () => {
          await savedSearch.fill(term);
          await newCard.getByText(/fixture steady/).waitFor();
          assert.equal(await seedCard.count(), 0, "a caption query narrows Saved, not the rest of the gallery");
          const descriptions = await newCard.evaluate((node) =>
            (node.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
              .map((id) => document.getElementById(id)?.textContent));
          assert.equal(descriptions.length, 1);
          assert.match(descriptions[0] ?? "", /fixture steady/);
        };
        await applyCaptionSearch();
        const returnId = await newCard.getAttribute("id");
        assert.ok(returnId);
        await newCard.press("Enter");
        await page.waitForURL(origin + "/" + postId);
        await visibleText(newCaption).waitFor();
        await button("Back from listing").press("Enter");
        await page.waitForURL(origin + "/profile");
        await page.waitForFunction((id) => document.activeElement?.id === id, returnId);
        assert.equal(await savedSearch.inputValue(), term);

        const unchangedReview = post.product_moderation;
        state.collectionAdditions = [seed, { ...post, product_moderation: { ...unchangedReview, is_blurred: true } }];
        await page.reload();
        await newCard.waitFor();
        await savedSearch.fill(term);
        await visibleText("No matches in Saved").waitFor();
        assert.equal(await page.getByText(/fixture steady/).count(), 0);
        assert.equal(await newCard.count(), 0);
        assert.equal(state.commerceBuyerSaved, true, "covering a photo does not mutate its Save");
        assert.equal(state.additionalBuyerSaved, true);
        state.collectionAdditions = [seed, post];
        await page.reload();
        await applyCaptionSearch();

        const remove = button(`Remove ${newTitle} from Saved`);
        const deletes = () => page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/product_saves" &&
          reply.request().method() === "DELETE");
        const [failedRemoval] = await Promise.all([deletes(), remove.press("Enter")]);
        assert.equal(failedRemoval.status(), 503);
        await visibleText("Couldn’t remove that item from Saved. Try again.").waitFor();
        await newCard.getByText(/fixture steady/).waitFor();
        const [removed] = await Promise.all([deletes(), remove.press("Enter")]);
        assert.equal(removed.status(), 204);
        assert.equal(state.commerceBuyerSaved, false);
        assert.equal(state.additionalBuyerSaved, true, "removing one post leaves the other bookmark untouched");
        const undo = button("Undo");
        await undo.and(page.locator(":focus")).waitFor();
        const [restored] = await Promise.all([waitForSave(), undo.press("Enter")]);
        assert.equal(restored.status(), 201);
        await newCard.getByText(/fixture steady/).waitFor();
        assert.equal(await savedSearch.inputValue(), term);
        assert.equal(state.commerceBuyerRemoves, 1);
        assert.equal(state.commerceBuyerUndos, 1);
        assert.equal(state.additionalBuyerSaveWrites, 1);
        await savedSearch.fill("");
        await seedCard.waitFor();
        await newCard.waitFor();
        assert.equal(state.commerceBuyerShopClicks, 0);
      }
      assert.deepEqual(failures, []);
      return;
    }
    if (sparseRelatedEscape) {
      const [first, second] = [...commercePhotos.keys()];
      const id = publishedSellerListingId;
      const post = { id, title: "Fixture Timber Shelf", category: "home", brand: null, price: null,
        url: origin + "/store?fixture=sparse-related", image_url: origin + first,
        user_id: sellerId, product_moderation: { is_hidden: false, is_blurred: false, status: "approved" } };
      const alternate = { ...post, id: returnNextPhotoId, title: "Fixture Restored Bike", category: "automotive",
        image_url: origin + second, url: null };
      const button = (name) => page.getByRole("button", { name, exact: true });
      const browse = button("Browse more photos");
      const source = page.getByRole("heading", { name: "Optional product source", exact: true });
      state.collectionAdditions = [post, alternate];
      await page.goto(origin + "/" + id);
      await page.getByRole("heading", { name: post.title, exact: true }).waitFor();
      assert.equal(await page.getByRole("heading", { name: "Related posts", exact: true }).count(), 0);
      await browse.waitFor();
      await source.waitFor();
      const focusId = await browse.getAttribute("id");
      assert.ok(focusId);
      assert.equal(await browse.evaluate((node) => {
        const source = [...document.querySelectorAll('[role="heading"], h1, h2, h3')].find(
          (element) => element.textContent === "Optional product source");
        return !!source && !!(node.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING);
      }), true);
      await browse.press("Enter");
      await page.waitForURL(origin + "/category/all");
      const alternateTile = button(`Open ${alternate.title}`);
      await alternateTile.waitFor();
      await page.waitForFunction((src) => [...document.images].some((image) =>
        image.src === src && image.complete && image.naturalWidth === 320), alternate.image_url);
      await alternateTile.press("Enter");
      await page.waitForURL(origin + "/" + alternate.id);
      await page.getByRole("heading", { name: alternate.title, exact: true }).waitFor();
      assert.equal(await source.count(), 0);
      await button("Back from listing").press("Enter");
      await page.waitForURL(origin + "/category/all");
      await button("Back from category").press("Enter");
      await page.waitForURL(origin + "/" + id);
      await page.waitForFunction((controlId) => document.activeElement?.id === controlId, focusId);
      state.collectionAdditions = [post, { ...alternate, product_moderation: { status: "approved", is_blurred: true } }];
      await page.reload();
      await source.waitFor();
      assert.equal(await browse.count(), 0, "do not advertise other public photos based only on covered content");
      assert.equal(state.shopClicks, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (collectionCaptionSearch) {
      const [photoPath, otherPhotoPath] = [...commercePhotos.keys()];
      const brand = "Fixture Quiet Workshop";
      routes.add("/brand/" + encodeURIComponent(brand));
      const heading = "Fixture Wood Shelves";
      const caption = "Café linen wall, morning photo";
      const approved = { status: "approved", is_hidden: false, is_blurred: false };
      const post = { id: publishedSellerListingId, title: heading, caption, brand, category: "home",
        price: null, url: null, image_url: origin + photoPath, user_id: sellerId, product_moderation: approved };
      const second = { ...post, id: returnOtherPhotoId, title: "Fixture Cork Wall", caption: null, image_url: origin + otherPhotoPath };
      const pending = { ...post, id: returnNextPhotoId, title: "Fixture Unreviewed Paint",
        caption: "Invisibleverb pending", product_moderation: { ...approved, status: "pending" } };
      const privatePhoto = { ...post, id: "00000000-0000-4000-8000-000000007603", title: "Fixture Private Vise",
        caption: "Invisibleverb private", image_url: stage + "/storage/v1/object/public/product-images/synthetic/example.png" };
      const covered = { ...post, id: "00000000-0000-4000-8000-000000007604", title: "Fixture Covered Fixture",
        caption: "Invisibleverb covered", product_moderation: { ...approved, is_blurred: true } };
      const unbranded = { ...post, id: "00000000-0000-4000-8000-000000007605", title: "Fixture Miter Corner", brand: null,
        caption: "An old bench vise near the wall" };
      state.collectionAdditions = [post, second, pending, privatePhoto, covered, unbranded];
      const button = (name) => page.getByRole("button", { name, exact: true });
      const card = button(`Open ${heading}`);
      async function findCaption({ input, path, empty }) {
        await page.goto(origin + path);
        await input.fill("invisibleverb");
        await visibleText(empty).waitFor();
        assert.equal(await page.getByText(/Invisibleverb/i).count(), 0, "unavailable captions are never shown");
        await input.fill("linen café");
        await card.getByText(caption, { exact: true }).waitFor();
        await input.fill("inen");
        await visibleText(empty).waitFor();
        assert.equal(await card.count(), 0, "a middle-of-word fragment doesn't produce an unexplained caption match");
        await input.fill("cafe linen");
        await card.waitFor();
        await card.getByText(caption, { exact: true }).waitFor();
        assert.equal(await button(`Open ${second.title}`).count(), 0);
        const cardId = await card.getAttribute("id");
        assert.ok(cardId, "browser destination must have a focus return target");
        await card.press("Enter");
        await page.waitForURL(origin + "/" + post.id);
        await page.getByRole("heading", { name: heading, exact: true }).waitFor();
        await visibleText(caption).waitFor();
        await page.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
        await button("Back from listing").press("Enter");
        await page.waitForURL(origin + path);
        await page.waitForFunction((id) => document.activeElement?.id === id, cardId);
        assert.equal(await input.inputValue(), "cafe linen");
      }
      const categoryField = page.getByRole("textbox", { name: "Search in Home", exact: true });
      const brandField = page.getByPlaceholder("Search this brand’s posts", { exact: true });
      await findCaption({ input: categoryField, path: "/category/home", empty: "No posts match these filters" });
      if (populatedCollectionRefresh) {
        const started = await page.evaluate(() => performance.timeOrigin);
        const reads = state.catalogReads;
        state.failCatalog = true;
        await button("Refresh photos").press("Enter");
        await page.getByRole("alert").filter({ hasText: "Couldn’t load products right now." }).waitFor();
        await button("Retry products").and(page.locator(":focus")).waitFor();
        assert.equal(await visibleText("No posts match these filters").count(), 0);
        assert.equal(await categoryField.inputValue(), "cafe linen");

        const revisedCaption = "Now mounted above the métal cabinet";
        state.collectionAdditions[0] = { ...post, caption: revisedCaption };
        state.failCatalog = false;
        await button("Retry products").press("Enter");
        await visibleText("No posts match these filters").waitFor();
        await button("Check for category photos").and(page.locator(":focus")).waitFor();
        assert.equal(await categoryField.inputValue(), "cafe linen");
        assert.equal(await card.count(), 0);
        await categoryField.fill("metal cabinet");
        await card.getByText(revisedCaption, { exact: true }).waitFor();
        assert.equal(await card.getByText(caption, { exact: true }).count(), 0);
        assert.ok(state.catalogReads >= reads + 2);
        assert.equal(await page.evaluate(() => performance.timeOrigin), started);
        state.collectionAdditions[0] = post;
      }
      await categoryField.fill("bench vise");
      await button(`Open ${unbranded.title}`).getByText(unbranded.caption, { exact: true }).waitFor();
      await findCaption({ input: brandField, path: "/brand/" + encodeURIComponent(brand), empty: "No matches in this brand" });
      if (populatedCollectionRefresh) {
        const started = await page.evaluate(() => performance.timeOrigin);
        const rewritten = "Café linen now alongside the bench";
        const action = button("Refresh photos");
        state.collectionAdditions[0] = { ...post, caption: rewritten };
        await action.press("Enter");
        await card.getByText(rewritten, { exact: true }).waitFor();
        await action.and(page.locator(":focus")).waitFor();
        assert.equal(await brandField.inputValue(), "cafe linen");
        assert.equal(await page.evaluate(() => performance.timeOrigin), started);
      }
      await brandField.fill("bench vise");
      await visibleText("No matches in this brand").waitFor();
      assert.equal(await button(`Open ${unbranded.title}`).count(), 0, "caption search stays inside the selected brand");
      assert.equal(state.saveWrites, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (collectionFreshPhotos) {
      const brandTitle = "Fixture Fresh Brand Photo";
      const shelfTitle = "Fixture Fresh Shelf";
      const newBrandPost = {
        id: publishedSellerListingId, title: brandTitle, brand: "Fixture Retired Brand", category: "home",
        price: null, url: null, image_url: origin + [...commercePhotos.keys()][0], user_id: sellerId,
        product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
      };
      const shelf = { ...newBrandPost, id: returnNextPhotoId, title: shelfTitle, category: "home", brand: null,
        image_url: origin + [...commercePhotos.keys()][1] };
      const button = (name) => page.getByRole("button", { name, exact: true });
      const checkBrand = button("Check for brand photos");
      const checkCategory = button("Check for category photos");
      const retry = button("Retry products");
      const brandEmpty = visibleText("No posts from this brand");
      const timedDocument = () => page.evaluate(() => performance.timeOrigin);
      const chooseNewBrand = button(`Open ${brandTitle}`);

      await page.goto(origin + retiredBrandPath);
      await brandEmpty.waitFor();
      await button("Browse all photos").waitFor();
      const brandStart = await timedDocument();
      state.failCatalog = true;
      await checkBrand.press("Enter");
      await page.getByRole("alert").filter({ hasText: "Couldn’t load products right now." }).waitFor();
      await retry.and(page.locator(":focus")).waitFor();
      assert.equal(await brandEmpty.count(), 0, "a failed check is not evidence of no photos");

      state.failCatalog = false;
      await retry.press("Enter");
      await brandEmpty.waitFor();
      await checkBrand.and(page.locator(":focus")).waitFor();
      state.collectionAdditions = [newBrandPost];
      await checkBrand.press("Enter");
      await chooseNewBrand.waitFor();
      await button("Back from brand").and(page.locator(":focus")).waitFor();
      assert.equal(await timedDocument(), brandStart);
      assert.equal(await checkBrand.count(), 0);
      await chooseNewBrand.press("Enter");
      await page.waitForURL(origin + "/" + newBrandPost.id);
      await page.getByRole("heading", { name: brandTitle, exact: true }).waitFor();
      await page.waitForFunction((src) => [...document.images].some((image) =>
        image.src === src && image.complete && image.naturalWidth === 320), newBrandPost.image_url);
      assert.equal(await button("Open Link").count(), 0);
      assert.equal(await page.getByRole("heading", { name: "Optional product source", exact: true }).count(), 0,
        "a photo-only post has no empty or implied buying section");

      await page.goto(origin + "/category/home");
      const search = page.getByRole("textbox", { name: "Search in Home", exact: true });
      await search.fill("old unmatched query");
      await visibleText("No posts match these filters").waitFor();
      const categoryStart = await timedDocument();
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      state.beforeCatalogReply = () => held;
      try {
        await checkCategory.press("Enter");
        await visibleText("Checking photos…").waitFor();
        state.collectionAdditions = [newBrandPost, shelf];
        await search.fill(shelfTitle);
      } finally {
        delete state.beforeCatalogReply;
        release();
      }
      const available = button(`Open ${shelfTitle}`);
      await available.waitFor();
      await visibleText("1 post").waitFor();
      await page.waitForFunction((src) => [...document.images].some((image) =>
        image.src === src && image.complete && image.naturalWidth === 320), shelf.image_url);
      assert.equal(await search.inputValue(), shelfTitle);
      await search.and(page.locator(":focus")).waitFor();
      assert.equal(await chooseNewBrand.count(), 0, "a refreshed catalog must respect the newer search");
      assert.equal(await timedDocument(), categoryStart);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (stageCollectionSignIn) {
      state.denyGuestCatalog = true;
      if (stageCollectionOnboarding) state.strictOnboardingProductMinimum = true;
      if (stageSetupPhotoLedger) state.withheldFifthSetupPhoto = "covered";
      const kind = stageCategoryReturn ? "category" : "brand";
      const collectionName = stageCategoryReturn ? "accessories" : sellerName;
      const key = stageCategoryReturn ? "returnCategory" : "returnBrand";
      const start = origin + "/" + kind + "/" + encodeURIComponent(collectionName);
      if (stageCancelSignIn) {
        const fresh = await context.newPage();
        try {
          await fresh.goto(origin + "/sign-in?search=1");
          const back = fresh.getByRole("button", { name: "Back from sign-in", exact: true });
          await back.press("Enter");
          await fresh.waitForURL(origin + "/search");
          assert.equal(state.signIns, 0);
        } finally {
          await fresh.close();
        }
      }
      await page.goto(start);
      const signInRequired = page.getByRole("alert").filter({ hasText: "Sign in to browse Staging photos" });
      await signInRequired.waitFor();
      assert.equal(await page.getByRole("button", { name: "Retry products", exact: true }).count(), 0);
      if (stageCategoryPhotoLedger) {
        const button = (name) => page.getByRole("button", { name, exact: true });
        await button("Ledger").press("Enter");
        await page.getByRole("heading", { name: "PENCHANT Ledger", exact: true }).waitFor();
        assert.equal(await page.getByRole("textbox", { name: "Your feedback", exact: true }).count(), 0);
        assert.equal(categoryLedgerMints, 0);
        await button("Close").press("Enter");
        await signInRequired.waitFor();
      }
      if (stageCategoryReturn) await page.getByPlaceholder("Search in Accessories...", { exact: true }).fill("guest-private-search");
      await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
      const returns = (route) => (url) => url.pathname === route && url.searchParams.get(key) === collectionName;
      await page.waitForURL(returns("/sign-in"));
      assert.equal(new URL(page.url()).search.includes("guest-private-search"), false);
      await visibleText(`After signing in, you’ll return to this ${kind}.`).waitFor();
      if (stageCancelSignIn) {
        const back = page.getByRole("button", { name: "Back from sign-in", exact: true });
        const target = await back.boundingBox();
        assert.ok(target && target.height >= 44 && target.width >= 44);
        await back.press("Enter");
        await page.waitForURL(start);
        await signInRequired.waitFor();
        assert.equal(state.signIns + state.saveWrites + state.shopClicks, 0);
        await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await page.waitForURL(returns("/sign-in"));
      }
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
      if (stageCollectionOnboarding) {
        await page.waitForURL(returns("/onboarding"));
        await visibleText("What are you into?").waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).press("Enter");
        const candidates = page.getByRole("button", { name: /^Select Fixture / });
        if (stageSetupPhotoLedger) {
          const button = (name) => page.getByRole("button", { name, exact: true });
          const noFifth = page.getByRole("alert").filter({ hasText: "Setup needs 5 eligible photos." });
          const picked = page.getByRole("button", { name: /^Deselect Fixture / });
          const summary = button("Continue to summary");
          await noFifth.waitFor();
          for (let i = 0; i < 4; i++) await candidates.first().press("Enter");
          assert.equal(await summary.isDisabled(), true);
          assert.equal(state.onboardingCompletions, 0);
          const locationBefore = page.url();
          await button("Ledger").press("Enter");
          await visibleText("Feedback about: Account setup").waitFor();
          await button("I got stuck").press("Enter");
          await page.getByRole("textbox", { name: "Your feedback", exact: true }).fill(categoryFeedback);
          await button("Send privately").press("Enter");
          await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
          // The first write committed, but its reply was lost. Clearing the
          // local text cannot retract it or change the four setup choices.
          const draft = page.getByRole("textbox", { name: "Your feedback", exact: true });
          await draft.fill("");
          await button("Close").press("Enter");
          await visibleText("Clearing this draft won’t undo feedback that was already received.").waitFor();
          await button("Keep editing").press("Enter");
          await draft.fill(categoryFeedback);
          await button("Send privately").press("Enter");
          await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
          await button("Close").press("Enter");
          await page.getByRole("heading", { name: "PENCHANT Ledger", exact: true }).waitFor({ state: "hidden" });
          await button("Ledger").and(page.locator(":focus")).waitFor();
          assert.equal(page.url(), locationBefore);
          await noFifth.waitFor();
          assert.equal(await picked.count(), 4);
          assert.equal(state.onboardingCompletions, 0);
          assert.equal(state.saveWrites, 0);
          state.rejectSetupPhoto = [...commercePhotos.keys()][4];
          assert.ok(state.rejectSetupPhoto, "the fifth setup row has an actual photo fixture path");
          state.withheldFifthSetupPhoto = null;
          const refreshSetupPhotos = async () => {
            const response = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/products" &&
              reply.request().method() === "GET");
            await button("Check for photos").press("Enter");
            assert.equal((await response).status(), 200);
          };
          await refreshSetupPhotos();
          await noFifth.waitFor({ state: "hidden" });
          await visibleText("Some setup photos couldn’t load. Your choices are still here.").waitFor();
          await button("Photo unavailable: Fixture Onboarding Extra 3").waitFor();
          assert.equal(await button("Photo unavailable: Fixture Onboarding Extra 3").isDisabled(), true);
          assert.equal(await summary.isDisabled(), true);
          assert.equal(state.onboardingCompletions, 0);
          assert.equal(await candidates.count(), 0, "the four still-selected photos and unavailable fifth leave no blind selection");
          const catalogBeforeRetry = state.catalogReads;
          const unavailable = button("Photo unavailable: Fixture Onboarding Extra 3");
          const retryImages = button("Retry unavailable photos");
          const failedImagePath = state.rejectSetupPhoto;
          const repeatFailure = page.waitForResponse((reply) => new URL(reply.url()).pathname === failedImagePath);
          await retryImages.press("Enter");
          assert.equal((await repeatFailure).status(), 503);
          await unavailable.waitFor();
          await retryImages.waitFor();
          assert.equal(await picked.count(), 4, "a failed media-only retry leaves the four loaded choices alone");
          assert.equal(state.catalogReads, catalogBeforeRetry, "retrying a thumbnail does not reload the catalog");
          if (stageSetupPhotoRetryBudget) {
            const secondFailure = page.waitForResponse((reply) => new URL(reply.url()).pathname === failedImagePath);
            await retryImages.press("Enter");
            assert.equal((await secondFailure).status(), 503);
            await unavailable.waitFor();
            await retryImages.waitFor({ state: "hidden" });
            await button("Check for photos").and(page.locator(":focus")).waitFor();
            assert.equal(await picked.count(), 4);
            assert.equal(await summary.isDisabled(), true);
            assert.equal(state.catalogReads, catalogBeforeRetry);
            assert.equal(state.onboardingCompletionAttempts, 0);
            state.rejectSetupPhoto = null;
            await refreshSetupPhotos();
            await candidates.first().waitFor();
            assert.ok(state.catalogReads > catalogBeforeRetry, "only a user-chosen full refresh rechecks the catalog");
          } else {
            state.rejectSetupPhoto = null;
            const repairedImage = page.waitForResponse((reply) => new URL(reply.url()).pathname === failedImagePath);
            await retryImages.press("Enter");
            assert.equal((await repairedImage).status(), 200);
            await candidates.first().waitFor();
            assert.equal(state.catalogReads, catalogBeforeRetry);
            assert.equal(await retryImages.count(), 0);
            await candidates.first().and(page.locator(":focus")).waitFor();
          }
          assert.equal(await picked.count(), 4);
          assert.equal(await summary.isDisabled(), true, "feedback and refresh still do not make a fifth choice");
          await candidates.first().press("Enter");
        } else {
          for (let i = 0; i < 5; i++) await candidates.first().press("Enter");
        }
        await page.getByRole("button", { name: "Continue to summary", exact: true }).press("Enter");
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).press("Enter");
      }
      await page.waitForURL(start);
      await signInRequired.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      if (stageCategoryReturn) assert.equal(await page.getByPlaceholder("Search in Accessories...", { exact: true }).inputValue(), "");
      assert.equal(state.onboardingCompletions ?? 0, stageCollectionOnboarding ? 1 : 0);
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.shopClicks, 0);
      if (stageReturningPhotoHistory) {
        const button = (name) => page.getByRole("button", { name, exact: true });
        const optIn = button("Turn on history");
        const historyPath = origin + "/recently-viewed";
        const photoPath = origin + "/" + productId;
        const photo = button(`Open ${fixtureTitle}`);
        const filter = page.getByPlaceholder("Search in Accessories...", { exact: true });
        const openPhoto = async () => {
          await photo.press("Enter");
          await page.waitForURL(photoPath);
          await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
          await page.locator('img[src$="/fixture-history-photo.png"]').first().evaluate((image) => image.decode());
        };

        await filter.fill(fixtureTitle);
        await openPhoto();
        await page.goto(historyPath);
        await optIn.press("Enter");
        await visibleText("Nothing to show yet").waitFor();
        assert.equal(await photo.count(), 0, "turning on history must not backfill the first view");
        await page.goto(start);
        await openPhoto();
        assert.equal(state.saveWrites + state.shopClicks, 0, "viewing a photo does not act on it");
        const saveWrite = page.waitForResponse((response) =>
          new URL(response.url()).pathname === "/rest/v1/product_saves" && response.request().method() === "POST");
        await button("Save product").press("Enter");
        assert.equal((await saveWrite).status(), 201);
        await button("Remove saved product").waitFor();
        assert.equal(state.saveWrites, 1);
        await page.goto(historyPath);
        await photo.waitFor();
        await page.getByRole("textbox", { name: "Search recently viewed photos", exact: true }).fill("pack");
        await page.goto(origin + "/profile");
        await button("Sign Out").press("Enter");
        await visibleText("You’re not signed in.").waitFor();

        await page.goto(start);
        await signInRequired.waitFor();
        assert.equal(await photo.count(), 0);
        assert.equal(await filter.inputValue(), "");
        await page.goto(historyPath);
        await visibleText("Sign in to use Recently Viewed.").waitFor();
        assert.equal(await photo.count(), 0);
        assert.equal(await page.getByRole("textbox", { name: "Search recently viewed photos", exact: true }).count(), 0);

        await page.goto(start);
        await signInRequired.waitFor();
        await button("Sign in").press("Enter");
        await page.waitForURL(returns("/sign-in"));
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(start);
        await photo.waitFor();
        assert.equal(await filter.inputValue(), "");
        await page.goto(historyPath);
        await photo.waitFor();
        assert.equal(await page.getByRole("textbox", { name: "Search recently viewed photos", exact: true }).inputValue(), "");
        await photo.press("Enter");
        await page.waitForURL(photoPath);
        await button("Remove saved product").waitFor();
        assert.equal(state.signIns, 2);
        assert.equal(state.saveWrites, 1);
        assert.equal(state.shopClicks + state.followWrites, 0);
        if (stageReturningPhotoSource) {
          const clicked = page.waitForResponse((response) =>
            response.url() === origin + "/rest/v1/user_events" &&
            response.request().method() === "POST" &&
            response.request().postDataJSON()?.event_type === "shop_click");
          const [external, attempt] = await Promise.all([
            context.waitForEvent("page"), clicked, button("Open Link").press("Enter"),
          ]);
          try {
            await external.waitForURL(origin + storePath);
            await external.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
            assert.equal(attempt.status(), 201);
          } finally {
            await external.close();
          }
          assert.equal(state.shopClicks, 1, "only the voluntary press records a link attempt");
          assert.equal(state.saveWrites, 1, "opening a source does not change the prior Save");
          assert.equal(state.followWrites, 0);
        }
      }
      if (stageBrandSetupBack) {
        await page.getByRole("button", { name: "Back from brand", exact: true }).press("Enter");
        await page.getByRole("tab", { name: /Profile$/ }).waitFor();
        assert.notEqual(page.url(), start);
        assert.equal(state.onboardingCompletions, 1);
        assert.equal(state.saveWrites, 0);
      }
      if (stageCategoryPhotoLedger) {
        const button = (name) => page.getByRole("button", { name, exact: true });
        const card = button(`Open ${fixtureTitle}`);
        await card.press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
        await page.waitForFunction(() => [...document.images].some((img) =>
          img.src.includes("/fixture-commerce/") && img.complete && img.naturalWidth === 320));
        assert.equal(await button("Open Link").count(), 0);
        assert.equal(state.saveWrites, 0);
        await button("Save product").press("Enter");
        await button("Remove saved product").waitFor();
        await button("Back from listing").press("Enter");
        await page.waitForURL(start);
        await card.and(page.locator(":focus")).waitFor();
        if (!stageSetupPhotoLedger) {
          assert.equal(categoryLedgerMints, 0, "setup and Save don't open or submit feedback");
          const draft = page.getByRole("textbox", { name: "Your feedback", exact: true });
          await button("Ledger").press("Enter");
          await visibleText("Feedback about: Category").waitFor();
          await button("I didn’t like something").press("Enter");
          await draft.fill(categoryFeedback);
          await button("Close").press("Enter");
          await page.getByRole("alert").filter({ hasText: "Discard this feedback draft?" }).waitFor();
          await button("Discard draft").press("Enter");
          await card.waitFor();
          assert.equal(categoryLedgerMints, 0, "closing a draft never submits it");
          await button("Ledger").press("Enter");
          await draft.waitFor();
          assert.equal(await draft.inputValue(), "", "discarded text is not preserved for another visit");
          await button("I didn’t like something").press("Enter");
          await draft.fill(categoryFeedback);
          await button("Send privately").press("Enter");
          await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
          await button("Retry sending privately").press("Enter");
          await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
          await button("Close").press("Enter");
          await button("Close").waitFor({ state: "hidden" });
          // Match a real keyboard transition: don't press Back while closing
          // the modal can still restore focus to its Ledger opener.
          await button("Ledger").and(page.locator(":focus")).waitFor();
          assert.equal(page.url(), start);
        }
        assert.equal(categoryLedgerMints, 1);
        assert.equal(categoryLedgerWrites.length, 2);
        assert.equal(categoryLedgerWrites[0], categoryLedgerWrites[1]);
        const rows = (await readOperatorLedger(categoryLedgerDb)).map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
        const summary = summarizeLedger(rows, { expected: 1 });
        assert.deepEqual(summary.groups, [{ surface: categoryFeedbackSurface, kind: categoryFeedbackKind, count: 1 }]);
        assert.ok(!JSON.stringify(summary).includes(categoryFeedback));
        assert.doesNotMatch(JSON.stringify(summary), /guest-private-search|\/category\/|returnCategory/);
        await assert.rejects(asLedgerViewer(categoryLedgerDb, commerceCreatorId, "select * from public.feedback_ledger"), { code: "42501" });
        await assert.rejects(asLedgerViewer(categoryLedgerDb, null, "select * from public.feedback_ledger"), { code: "42501" });
        await button("Back from category").press("Enter");
        await page.getByRole("tab", { name: /Profile$/ }).waitFor();
        assert.notEqual(page.url(), start, "one Back leaves the original category after sign-in");
        await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
        await page.waitForURL(origin + "/profile");
        await button(`Remove ${fixtureTitle} from Saved`).waitFor();
        await page.reload();
        await button(`Remove ${fixtureTitle} from Saved`).waitFor();
        assert.equal(state.signIns, 1);
        assert.equal(state.saveWrites, 1);
        assert.equal(state.shopClicks, 0);
      }
      assert.deepEqual(failures, []);
      return;
    }
    if (discoveryRankingSmoke) {
      const rankedTitles = page.getByText(/^Fixture Trail (?:Pack|Hat)$/).filter({ visible: true });
      const expectFirst = async (title) => {
        await rankedTitles.first().and(visibleText(title)).waitFor();
        assert.equal(await rankedTitles.count(), 2, "ranking changes order, not visibility");
      };
      const openFeed = () => page.goto(origin + "/");
      const openSearch = () => page.getByRole("tab", { name: /Search$/ }).click();
      await openFeed();
      await expectFirst(fixtureTitle);
      await openSearch();
      await expectFirst(fixtureTitle);
      await page.getByRole("heading", { name: "SEARCH & DISCOVER", exact: true, level: 1 }).waitFor();
      for (const label of ["EXPLORE", "BRANDS TO KNOW", "CREATORS TO FOLLOW", "CATEGORIES"]) {
        await page.getByRole("heading", { name: label, exact: true, level: 2 }).waitFor();
      }

      await signInFromProfile();
      await openFeed();
      await expectFirst(otherFixtureTitle);
      await openSearch();
      await expectFirst(otherFixtureTitle);

      await page.getByRole("tab", { name: /Profile$/ }).click();
      await page.getByRole("button", { name: "Sign Out", exact: true }).click();
      await page.getByRole("button", { name: "Sign In", exact: true }).waitFor();
      await openFeed();
      await expectFirst(fixtureTitle);
      await openSearch();
      await expectFirst(fixtureTitle);
      assert.equal(state.signIns, 1);
      assert.deepEqual(failures, []);
      return;
    }
    if (skipTasteSetupSmoke) {
      state.singleListingOnboarding = true;
      state.strictOnboardingProductMinimum = true;
      await page.setViewportSize({ width: 320, height: 600 });
      const listingUrl = origin + "/" + productId;
      await page.goto(listingUrl);
      await page.getByRole("button", { name: "Save product", exact: true }).click();
      const returnToListing = (url) => url.searchParams.get("listing") === productId;
      await page.waitForURL((url) => url.pathname === "/sign-in" && returnToListing(url));
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/onboarding" && returnToListing(url));
      await visibleText("What are you into?").waitFor();
      const skip = page.getByRole("button", { name: "Skip taste setup", exact: true });
      await skip.waitFor();
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
      await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
      await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
      await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "Setup needs 5 available products" }).waitFor();
      assert.equal(state.onboardingCompletions, 0);
      const selected = page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true });
      await selected.waitFor();
      let attempts = 0;
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/skip_taste_setup", (route) => {
        assert.equal(route.request().method(), "POST");
        assert.deepEqual(route.request().postDataJSON(), {});
        if (++attempts === 1) return route.fulfill({ status: 503, json: { message: "Fixture retry" } });
        state.onboardingProgress = { ...state.onboardingProgress, status: "completed",
          completed_at: "2026-12-20T04:00:00Z", selected_categories: [], selected_product_ids: [] };
        return route.fulfill({ status: 200, json: true });
      });
      await skip.click();
      await page.getByRole("alert").filter({ hasText: "Couldn’t skip setup" }).waitFor();
      await selected.waitFor();
      await skip.click();
      await page.waitForURL(listingUrl);
      const save = page.getByRole("button", { name: "Save product", exact: true });
      await save.waitFor();
      assert.equal(attempts, 2);
      assert.equal(state.saveWrites, 0, "skip should not silently perform the original Save");
      assert.deepEqual(state.onboardingProgress.selected_product_ids, []);
      await page.reload();
      await save.waitFor();
      assert.equal(page.url(), listingUrl);
      const [saveReply] = await Promise.all([
        page.waitForResponse((response) => response.url() === origin + "/rest/v1/product_saves" &&
          response.request().method() === "POST"),
        save.click(),
      ]);
      assert.equal(saveReply.status(), 201);
      await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
      assert.equal(state.saveWrites, 1);
      assert.deepEqual(failures, []);
      return;
    }
    if (olderDirectPhoto) {
      const listingPath = "/" + productId;
      const publicImage = origin + "/storage/v1/object/public/product-images/" + sellerId + "/older-fixture.png";
      const title = "Fixture Archived Workshop Photo";
      let exactReads = 0;
      let imageReads = 0;
      const historyAfterRecovery = olderDirectPhoto === "retry-ledger-history";
      const privateFeedbackOnRetry = olderDirectPhoto === "retry-ledger" || historyAfterRecovery;
      const exactRetry = olderDirectPhoto === "retry" || privateFeedbackOnRetry;
      const historyKey = `penchant.recently-viewed.v1.${commerceCreatorId}`;
      const historyUrl = origin + "/recently-viewed";
      const localHistory = () => page.evaluate(key =>
        JSON.parse(localStorage.getItem(key) || "{}").ids ?? [], historyKey);
      let failExactRead = exactRetry;
      let knownHiddenInCatalog = false;
      let holdProfileRead = false;
      let markHeld;
      let releaseHeld;
      let markFinished;
      const entered = new Promise((resolve) => { markHeld = resolve; });
      const release = new Promise((resolve) => { releaseHeld = resolve; });
      const finished = new Promise((resolve) => { markFinished = resolve; });
      const many = olderDirectPhoto === "saved-multipage";
      const firstPage = Array.from({ length: 128 }, (_, idx) =>
        `19000000-0000-4000-8000-${String(idx).padStart(12, "0")}`);
      const savedPageOffsets = [];
      const publicBatchSizes = [];
      if (many) {
        await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/product_saves", async (route) => {
          const request = route.request();
          if (request.method() !== "GET") return route.fallback();
          const { searchParams } = new URL(request.url());
          assert.equal(searchParams.get("user_id"), "eq." + commerceCreatorId);
          assert.equal(searchParams.get("limit"), "128");
          const offset = Number(searchParams.get("offset") ?? "0");
          assert.ok(offset === 0 || offset === 128);
          savedPageOffsets.push(offset);
          const savedIds = state.saved ? [...firstPage, productId] : firstPage;
          const rows = savedIds.slice(offset, offset + 128).map((product_id) => ({ product_id }));
          return route.fulfill({ status: 200, json: rows, headers: {
            "Content-Range": `${offset}-${offset + rows.length - 1}/${savedIds.length}`,
          } });
        });
      }
      await page.route(publicImage, (route) => {
        imageReads++;
        return route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const url = new URL(route.request().url());
        const original = await route.fetch();
        const catalog = await original.json();
        if (!url.searchParams.has("id")) {
          const rows = knownHiddenInCatalog ? catalog.map((row) => row.id === productId ? {
            ...row, image_url: publicImage,
            product_moderation: [{ status: "hidden", is_hidden: true, is_blurred: false }],
          } : row) : catalog.filter((row) => row.id !== productId);
          return route.fulfill({ response: original, json: rows });
        }
        assert.equal(route.request().method(), "GET");
        assert.equal(route.request().headers().authorization, "Bearer offline-test-only");
        const idFilter = url.searchParams.get("id");
        if (many && idFilter.startsWith("in.(")) {
          const ids = idFilter.slice(4, -1).split(",");
          assert.ok(ids.length <= 24);
          assert.equal(Number(url.searchParams.get("limit")), ids.length);
          assert.ok(ids.every((id) => firstPage.includes(id) || state.saved && id === productId));
          publicBatchSizes.push(ids.length);
          if (!ids.includes(productId)) return route.fulfill({ status: 200, json: [] });
        } else if (many && idFilter !== "eq." + productId) {
          assert.ok(firstPage.includes(idFilter.slice(3)));
          return route.fulfill({ status: 200, json: [] });
        } else {
          assert.equal(idFilter, "eq." + productId);
          assert.equal(url.searchParams.get("limit"), "1");
        }
        assert.equal(route.request().method(), "GET");
        assert.equal(route.request().headers().authorization, "Bearer offline-test-only");
        exactReads++;
        if (failExactRead) return route.fulfill({ status: 503, json: { message: "Synthetic exact photo read outage" } });
        const row = catalog.find((product) => product.id === productId);
        const allowed = olderDirectPhoto !== "hidden";
        const reply = () => route.fulfill({ response: original, json: [{ ...row, title, image_url: publicImage,
          product_moderation: [{ status: allowed ? "approved" : "hidden", is_hidden: !allowed, is_blurred: false }] }] });
        if (!holdProfileRead) return reply();
        holdProfileRead = false;
        markHeld();
        try {
          await release;
          await reply().catch(() => {}); // The former viewer's request may have been aborted.
        } finally {
          markFinished();
        }
      });
      if (olderDirectPhoto === "blocked") {
        state.blocked = true;
        await signInFromProfile();
      }
      if (privateFeedbackOnRetry) await signInFromProfile();
      if (historyAfterRecovery) {
        await page.goto(historyUrl);
        await page.getByRole("button", { name: "Turn on history", exact: true }).press("Enter");
        await visibleText("Nothing to show yet").waitFor();
        assert.deepEqual(await localHistory(), []);
      }
      await page.goto(origin + listingPath);
      const heading = page.getByRole("heading", { name: title, exact: true });
      if (olderDirectPhoto.startsWith("saved-")) {
        const button = (name) => page.getByRole("button", { name, exact: true });
        await heading.waitFor();
        await button("Save product").press("Enter");
        await page.waitForURL((url) => url.pathname === "/sign-in");
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + listingPath);
        await button("Save product").waitFor();
        assert.equal(state.saveWrites, 0, "sign-in alone never bookmarks the public photo");
        await button("Save product").press("Enter");
        await button("Remove saved product").waitFor();
        assert.equal(state.saveWrites, 1);
        await page.reload();
        await button("Remove saved product").waitFor();
        failExactRead = olderDirectPhoto === "saved-retry";
        knownHiddenInCatalog = olderDirectPhoto === "saved-known-hidden";
        holdProfileRead = olderDirectPhoto === "saved-signout";
        if (olderDirectPhoto === "saved-blocked") state.blocked = true;
        const beforeProfileImages = imageReads;
        const beforeProfileExactReads = exactReads;
        await page.goto(origin + "/profile");
        if (olderDirectPhoto === "saved-signout") {
          try {
            await entered;
            await button("Sign Out").press("Enter");
            await button("Sign In").waitFor();
          } finally {
            releaseHeld();
          }
          await finished;
          assert.equal(await button("Open " + title).count(), 0);
          assert.equal(imageReads, beforeProfileImages);
          state.saved = false;
          const readsBeforeNextLogin = exactReads;
          await signInFromProfile();
          await page.getByText("No saved photos yet", { exact: true }).waitFor();
          assert.equal(await button("Open " + title).count(), 0);
          assert.equal(exactReads, readsBeforeNextLogin);
        } else if (olderDirectPhoto === "saved-blocked" || olderDirectPhoto === "saved-known-hidden") {
          await page.getByText("Your saved photos aren’t available", { exact: true }).waitFor();
          assert.equal(await button("Open " + title).count(), 0);
          assert.equal(imageReads, beforeProfileImages, "do not fetch a blocked or known-hidden photo in Saved");
          if (knownHiddenInCatalog) assert.equal(exactReads, beforeProfileExactReads,
            "the Saved fallback does not look up a photo the current catalog explicitly hides");
        } else {
          if (olderDirectPhoto === "saved-retry") {
            await page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." }).waitFor();
            assert.equal(await page.getByText("Your saved photos aren’t available", { exact: true }).count(), 0);
            failExactRead = false;
            await button("Retry Saved").press("Enter");
          }
          await button("Open " + title).press("Enter");
          await page.waitForURL(origin + listingPath);
          await button("Remove saved product").waitFor();
        }
        assert.equal(state.saveWrites, 1, "opening or retrying Saved does not resend the bookmark");
        if (many) {
          assert.ok(savedPageOffsets.includes(128), "membership reaches the second Saved page");
          assert.ok(publicBatchSizes.length >= 5, "older post details were recovered in bounded public reads");
        }
        assert.equal(state.shopClicks + state.likeWrites, 0);
        assert.deepEqual(failures, []);
        return;
      }
      if (olderDirectPhoto === "hidden" || olderDirectPhoto === "blocked") {
        await page.getByRole("alert").filter({ hasText: "Photo unavailable" }).waitFor();
        assert.equal(await heading.count(), 0);
        assert.equal(imageReads, 0);
        assert.equal(exactReads, 1);
      } else {
        if (exactRetry) {
          await page.getByRole("alert").filter({ hasText: "Couldn’t load this listing right now." }).waitFor();
          assert.equal(imageReads, 0);
          if (privateFeedbackOnRetry) {
            if (historyAfterRecovery) assert.deepEqual(await localHistory(), []);
            await reportPhotoPageReadProblem(page, { origin, viewerId: commerceCreatorId });
            assert.equal(exactReads, 1, "sending private feedback does not retry or replace the photo read");
            assert.equal(imageReads, 0);
            if (historyAfterRecovery) assert.deepEqual(await localHistory(), [], "feedback never records a photo view");
          }
          failExactRead = false;
          await page.getByRole("button", { name: "Retry listing", exact: true }).press("Enter");
        }
        await heading.waitFor();
        await page.waitForFunction(() => [...document.images].some((node) =>
          node.src.endsWith("/older-fixture.png") && node.complete && node.naturalWidth > 0));
        assert.equal(exactReads, exactRetry ? 2 : 1);
        assert.equal(await page.getByRole("button", { name: "Report photo page problem privately", exact: true }).count(), 0);
        assert.ok(imageReads > 0, "the approved public image was fetched");
      }
      if (privateFeedbackOnRetry) {
        if (historyAfterRecovery) {
          await page.waitForFunction(({ key, id }) =>
            JSON.parse(localStorage.getItem(key) || "{}").ids?.includes(id), { key: historyKey, id: productId });
          assert.deepEqual(await localHistory(), [productId]);
        }
        const button = (name) => page.getByRole("button", { name, exact: true });
        assert.equal(state.saveWrites, 0, "neither reporting nor retrying bookmarks a photo");
        await button("Save product").press("Enter");
        await button("Remove saved product").waitFor();
        assert.equal(state.saveWrites, 1);
        await page.reload();
        await button("Remove saved product").waitFor();
        await page.goto(origin + "/profile");
        await button("Open " + title).press("Enter");
        await page.waitForURL(origin + listingPath);
        await button("Remove saved product").waitFor();
        assert.equal(state.saveWrites, 1, "Saved survives a reload without replaying the write");
        assert.equal(state.likeWrites + state.shopClicks, 0);
        if (historyAfterRecovery) {
          const beforeHistoryReads = exactReads;
          await page.goto(historyUrl);
          await visibleText("Your viewed photos aren’t available").waitFor();
          assert.equal(exactReads, beforeHistoryReads, "opening local History never sends the old photo id to the public lookup");
          assert.deepEqual(await localHistory(), [productId], "the older photo remains in local history");
          await button("Clear history").press("Enter");
          await button("Confirm clear history").press("Enter");
          await visibleText("History cleared on this device.").waitFor();
          assert.deepEqual(await localHistory(), []);
          assert.equal(state.saveWrites, 1, "clearing local History does not change Saved");
        }
      } else {
        assert.equal(state.saveWrites + state.likeWrites + state.shopClicks, 0);
      }
      assert.deepEqual(failures, []);
      return;
    }

    if (sharePublicPostSmoke) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
          async writeText(text) { window.fixtureCopiedPublicPost = text; },
        } });
      });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const listingPath = "/" + productId;
      const publicImage = origin + "/storage/v1/object/public/product-images/" + sellerId + "/guest-pilot.png";
      let guestImageAvailable = !sharePublicPostImageProbe;
      let guestImageChecks = 0;
      await page.route(publicImage, (route) => {
        if (route.request().method() !== "HEAD") {
          return route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng });
        }
        guestImageChecks++;
        assert.equal(route.request().headers().authorization, undefined, "no signed-in token or public API key");
        assert.equal(route.request().headers().apikey, undefined);
        assert.equal(route.request().headers().cookie, undefined);
        return route.fulfill({ status: guestImageAvailable ? 200 : 404, contentType: guestImageAvailable ? "image/png" : "application/json" });
      });
      const moderation = { status: "approved", is_hidden: false, is_blurred: false };
      const publicStory = "I use this lamp to keep shadows off the bench.";
      let approvedNow = true;
      let guestChecks = 0;
      let allowGuest = false;
      let holdRecheck;
      let releaseGuestCheck;
      const lateResponse = sharePublicPostDeadline ? new Promise((resolve) => { releaseGuestCheck = resolve; }) : null;
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const url = new URL(route.request().url());
        if (url.searchParams.get("id") === "eq." + productId &&
            url.searchParams.get("select")?.startsWith("id,user_id,image_url")) {
          guestChecks++;
          const headers = route.request().headers();
          assert.equal(headers.authorization, "Bearer offline-test-only", "never authorize a share using the viewer session");
          assert.equal(headers.apikey, "offline-test-only");
          if (lateResponse && guestChecks === 1) {
            await lateResponse;
            // This formerly successful response is deliberately too late.
            await route.fulfill({ status: 200, json: [{ id: productId, user_id: sellerId,
              image_url: publicImage, product_moderation: [moderation] }] }).catch(() => {});
            return;
          }
          const held = holdRecheck;
          holdRecheck = undefined;
          if (held) await held;
          return route.fulfill({ status: 200, json: allowGuest ? [{ id: productId, user_id: sellerId,
            image_url: publicImage, product_moderation: [moderation] }] : [] });
        }
        const original = await route.fetch();
        const catalog = await original.json();
        return route.fulfill({ response: original, json: catalog.map((row) => row.id === productId ? {
          ...row, image_url: publicImage, ...(sharePublicCaptionSmoke ? { caption: publicStory } : {}),
          product_moderation: { ...moderation, status: approvedNow ? "approved" : "pending" },
        } : row) });
      });
      await page.goto(origin + listingPath);
      const postShare = page.getByRole("button", { name: "Share post", exact: true });
      const copyPost = page.getByRole("button", { name: "Copy or share post link", exact: true });
      if (sharePublicPostDeadline) {
        try {
          await postShare.press("Enter");
          const checking = page.getByRole("button", { name: "Checking post…", exact: true });
          await checking.waitFor();
          assert.equal(await checking.isDisabled(), true);
          assert.equal(await checking.getAttribute("aria-busy"), "true");
          assert.equal(await copyPost.count(), 0);
          await page.getByRole("alert").filter({ hasText: "Checking this photo took too long." }).waitFor();
          assert.equal(await postShare.isEnabled(), true);
          await postShare.and(page.locator(":focus")).waitFor();
          assert.equal(await copyPost.count(), 0, "timing out cannot offer a link");
          assert.equal(await page.evaluate(() => window.fixtureCopiedPublicPost), undefined);
        } finally {
          releaseGuestCheck?.();
        }
      }
      await postShare.click();
      await page.getByRole("alert").filter({ hasText: shareAccountPostSmoke ? "can be shared right now" : "without an account" }).waitFor();
      assert.equal(await copyPost.count(), 0);
      allowGuest = true;
      await postShare.click();
      if (sharePublicPostImageProbe) {
        await page.getByRole("alert").filter({ hasText: "without an account" }).waitFor();
        assert.equal(guestImageChecks, 1, "an eligible row still requires an available photo");
        assert.equal(await copyPost.count(), 0);
        assert.equal(await page.evaluate(() => window.fixtureCopiedPublicPost), undefined);
        guestImageAvailable = true;
        await postShare.click();
      }
      if (sharePublicPostDeadline) {
        await copyPost.waitFor();
        let release;
        holdRecheck = new Promise((resolve) => { release = resolve; });
        try {
          allowGuest = false;
          const previous = await copyPost.elementHandle();
          await postShare.evaluate((trigger, staleCopy) => {
            trigger.click();
            staleCopy?.click();
          }, previous);
          await page.getByRole("button", { name: "Checking post…", exact: true }).waitFor();
          assert.equal(await page.evaluate(() => window.fixtureCopiedPublicPost), undefined,
            "a copy gesture in the same turn cannot reuse the old result while availability is being checked");
          assert.equal(await copyPost.count(), 0);
        } finally {
          release?.();
        }
        await page.getByRole("alert").filter({ hasText: "without an account" }).waitFor();
        allowGuest = true;
        await postShare.click();
      }
      if (shareAccountPostSmoke) await visibleText("Anyone with the link needs to sign in to see this PENCHANT photo.").waitFor();
      await copyPost.click();
      await visibleText("PENCHANT post link copied.").waitFor();
      const copied = await page.evaluate(() => window.fixtureCopiedPublicPost);
      if (shareAccountPostSmoke) {
        assert.equal(copied, "https://penchant-share-test.example.invalid/sign-in?listing=" + productId);
        assert.equal(guestChecks, 2);
        assert.equal(guestImageChecks, 1);
        const invite = new URL(copied);
        await page.goto(origin + invite.pathname + invite.search);
        await page.waitForURL(origin + listingPath);
        await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
        assert.equal(state.signIns, 1, "a signed-in recipient should not be asked for their password again");
        const recipient = await browser.newContext({ serviceWorkers: "block", viewport: { width: 320, height: 640 } });
        try {
          await recipient.route((url) => url.origin !== origin, (route) => {
            failures.push("Unexpected account share origin");
            return route.abort();
          });
          const guest = await recipient.newPage();
          guest.setDefaultTimeout(12_000);
          guest.on("pageerror", (error) => failures.push(error.message));
          await guest.route(publicImage, (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
          const alternateTitle = "Fixture Bench Organizer";
          if (accountSharedPost === "withdrawn") {
            await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
              const original = await route.fetch();
              const rows = await original.json();
              return route.fulfill({ response: original, json: Array.isArray(rows) ? rows.map((row) =>
                row.id === productId ? { ...row, product_moderation: { status: "hidden", is_hidden: true, is_blurred: false } } :
                  row.id === otherProductId ? { ...row, title: alternateTitle, image_url: publicImage } : row) : rows });
            });
          }
          const catalogReadsBeforeGuest = state.catalogReads;
          await guest.goto(origin + invite.pathname + invite.search);
          await guest.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
          await guest.getByText("After signing in, you’ll return to this listing.", { exact: true }).waitFor();
          assert.equal(await guest.getByRole("tab").count(), 0);
          if (withdrawnShareLedger) assert.equal(await guest.getByRole("button", { name: "Ledger", exact: true }).count(), 0);
          assert.equal(state.catalogReads, catalogReadsBeforeGuest);
          await guest.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
          await guest.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await guest.getByRole("button", { name: "Sign in", exact: true }).click();
          await guest.waitForURL(origin + listingPath);
          if (accountSharedPost === "withdrawn") {
            await guest.getByText("Photo unavailable", { exact: true }).waitFor();
            assert.equal(await guest.getByRole("heading", { name: fixtureTitle, exact: true }).count(), 0);
            const report = guest.getByRole("button", { name: "Report photo problem privately", exact: true });
            if (withdrawnShareLedger) {
              const db = await openFeedbackLedgerFixture();
              try {
                const reports = [];
                let mints = 0;
                const feedbackText = "The link did not open the photo.";
                await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/new_ledger_request_id", async (route) => {
                  mints += 1;
                  const { rows } = await asLedgerViewer(db, commerceCreatorId, "select public.new_ledger_request_id() as id");
                  return route.fulfill({ json: rows[0].id });
                });
                await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/accept_ledger_feedback", async (route) => {
                  const body = route.request().postDataJSON();
                  reports.push(body);
                  const { rows } = await asLedgerViewer(db, commerceCreatorId,
                    "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted",
                    [body.p_request_id, body.p_surface, body.p_kind, body.p_body]);
                  return route.fulfill({ json: rows[0].accepted });
                });
                await report.press("Enter");
                await guest.getByText("Feedback about: Photo", { exact: true }).waitFor();
                const feedback = guest.getByRole("textbox", { name: "Your feedback", exact: true });
                assert.equal(await feedback.inputValue(), "");
                assert.equal(mints + reports.length, 0);
                await guest.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
                await feedback.fill(feedbackText);
                await guest.getByRole("button", { name: "Send privately", exact: true }).press("Enter");
                await guest.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true }).waitFor();
                assert.equal(mints, 1);
                assert.equal(reports.length, 1);
                assert.deepEqual(Object.keys(reports[0]).sort(), ["p_body", "p_kind", "p_request_id", "p_surface"]);
                assert.equal(reports[0].p_surface, "photo");
                assert.equal(reports[0].p_kind, "blocked");
                assert.equal(reports[0].p_body, feedbackText);
                assert.doesNotMatch(JSON.stringify(reports[0]), new RegExp(productId));
                const operatorRows = await readOperatorLedger(db);
                assert.equal(operatorRows.length, 1);
                assert.equal(operatorRows[0].body, feedbackText);
                await assert.rejects(asLedgerViewer(db, commerceCreatorId, "select count(*) from public.feedback_ledger"), { code: "42501" });
                await assert.rejects(asLedgerViewer(db, null, "select count(*) from public.feedback_ledger"), { code: "42501" });
                await guest.getByRole("button", { name: "Close", exact: true }).press("Enter");
                await report.and(guest.locator(":focus")).waitFor();
                await guest.getByRole("button", { name: "Find another photo", exact: true }).press("Enter");
                await guest.waitForURL(origin + "/search");
                const search = guest.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
                const lookup = "Synthetic private search wording";
                await search.fill(lookup);
                await guest.getByRole("button", { name: "Ledger", exact: true }).press("Enter");
                await guest.getByText("Feedback about: Search", { exact: true }).waitFor();
                await feedback.waitFor();
                assert.equal(await feedback.inputValue(), "");
                await guest.getByRole("button", { name: "I didn’t like something", exact: true }).press("Enter");
                const searchFeedback = "The search results felt mixed.";
                await feedback.fill(searchFeedback);
                await guest.getByRole("button", { name: "Send privately", exact: true }).press("Enter");
                await guest.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true }).waitFor();
                assert.equal(reports.length, 2);
                assert.equal(reports[1].p_body, searchFeedback);
                assert.equal(reports[1].p_surface, "search");
                assert.equal(reports[1].p_kind, "disliked");
                assert.ok(!JSON.stringify(reports[1]).includes(lookup));
                const allRows = (await readOperatorLedger(db)).map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
                const totals = summarizeLedger(allRows, { expected: 2 });
                assert.deepEqual(totals.groups, [
                  { surface: "photo", kind: "blocked", count: 1 },
                  { surface: "search", kind: "disliked", count: 1 },
                ]);
                for (const row of allRows) {
                  assert.ok(!JSON.stringify(totals).includes(row.id) && !JSON.stringify(totals).includes(row.body));
                }
                await guest.getByRole("button", { name: "Close", exact: true }).press("Enter");
                await guest.getByRole("heading", { name: "PENCHANT Ledger", exact: true }).waitFor({ state: "hidden" });
              } finally { await db.close(); }
            } else {
              assert.equal(await report.count(), 0);
              await guest.getByRole("button", { name: "Find another photo", exact: true }).press("Enter");
            }
            await guest.waitForURL(origin + "/search");
            const finder = guest.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
            await finder.waitFor();
            if (!withdrawnShareLedger) await finder.and(guest.locator(":focus")).waitFor();
            await finder.fill(alternateTitle);
            const alternate = guest.getByRole("button", { name: "Open " + alternateTitle, exact: true });
            await alternate.waitFor();
            await alternate.press("Enter");
            await guest.waitForURL(origin + "/" + otherProductId);
            await guest.getByRole("heading", { name: alternateTitle, exact: true }).waitFor();
          } else {
            await guest.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
          }
          assert.equal(state.signIns, 2);
          assert.equal(state.saveWrites + state.likeWrites + state.shopClicks, 0);
          assert.deepEqual(failures, []);
        } finally { await recipient.close(); }
        return;
      }
      assert.equal(copied, "https://penchant-share-test.example.invalid" + listingPath);
      assert.equal(guestChecks, sharePublicPostDeadline ? 5 : sharePublicPostImageProbe ? 3 : 2);
      assert.equal(guestImageChecks, sharePublicPostDeadline || sharePublicPostImageProbe ? 2 : 1);
      assert.equal(state.shopClicks, 0);
      assert.equal(await page.getByRole("button", { name: "Share store link", exact: true }).count(), 1);
      let guestPhotoHidden = false;
      let guestCatalogEmpty = false;
      const alternateWord = "routerlift";
      const alternateStory = `The ${alternateWord} tucks under this bench.`;
      let alternateImage = origin + "/fixture-alternate-invited-photo.png";
      const alternateBytes = sharedPostAuthoredAlternative ? commercePhotos.values().next().value : fixtureAvatarPng;
      let authoredAlternative;
      let failGuestCatalog = false;
      let requestedFailedCatalog = 0;
      let invitedExactReads = 0;
      let releaseHeldSearch;
      let settledHeldSearch;
      const heldCoreSearch = sharedPostHeldCoreCatalog ? new Promise((resolve) => { releaseHeldSearch = resolve; }) : null;
      const heldSearchSettled = sharedPostHeldCoreCatalog ? new Promise((resolve) => { settledHeldSearch = resolve; }) : null;
      const guestContext = await browser.newContext({ serviceWorkers: "block", viewport: { width: 320, height: 640 } });
      await guestContext.route((url) => url.origin !== origin, (route) => {
        failures.push(`Unexpected invite origin: ${new URL(route.request().url()).origin}`);
        return route.abort();
      });
      await guestContext.routeWebSocket(/.*/, (socket) => {
        failures.push(`Unexpected invite WebSocket: ${new URL(socket.url()).origin}`);
        socket.close();
      });
      try {
        const guest = await guestContext.newPage();
        guest.setDefaultTimeout(12_000);
        guest.on("pageerror", (error) => failures.push(error.message));
        let releaseGuestAlias;
        let aliasRequested = 0;
        const guestCatalogId = "00000000-0000-4000-8000-000000001541";
        const guestAliasPending = sharedPostGuestWithoutTerms
          ? new Promise((resolve) => { releaseGuestAlias = resolve; }) : null;
        if (guestAliasPending) {
          await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/catalog_aliases", async (route) => {
            aliasRequested++;
            await guestAliasPending;
            await route.fulfill({ status: 200, json: [{ entity_id: guestCatalogId, alias: "Unused fixture alias" }] }).catch(() => {});
          });
          await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/catalog_products", (route) =>
            route.fulfill({ status: 200, json: [{ id: guestCatalogId, name: "Fixture", model_number: null }] }));
        }
        if (sharePublicCaptionSmoke) {
          await guest.route(publicImage, (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
          if (sharedPostCaptionAlternative) await guest.route((url) => url.href === alternateImage, (route) =>
            route.fulfill({ status: 200, contentType: "image/png", body: alternateBytes }));
          await guest.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
            const listingId = new URL(route.request().url()).searchParams.get("id");
            if (listingId) invitedExactReads++;
            if (failGuestCatalog && !listingId) {
              requestedFailedCatalog++;
              if (heldCoreSearch) {
                await heldCoreSearch;
                try {
                  return await route.fulfill({ status: 200, json: [] }).catch(() => {});
                } finally {
                  settledHeldSearch();
                }
              }
              return route.fulfill({ status: 503, json: { message: "Synthetic guest catalog interruption" } });
            }
            if (guestCatalogEmpty) return route.fulfill({ status: 200, json: [] });
            const original = await route.fetch();
            const catalog = await original.json();
            const available = sharedPostAuthoredAlternative && !authoredAlternative
              ? catalog.filter((row) => row.id !== otherProductId) : catalog;
            const requested = listingId ? available.filter((row) => listingId === "eq." + row.id) : available;
            return route.fulfill({ response: original, json: requested.map((row) => row.id === productId ? {
              ...row, image_url: publicImage, caption: publicStory,
              ...(sharedPostGuestWithoutTerms ? { catalog_product_id: guestCatalogId, brand: null, price: null, url: null } : {}),
              product_moderation: guestPhotoHidden
                ? { ...moderation, status: "hidden", is_hidden: true } : moderation,
            } : sharedPostCaptionAlternative && row.id === otherProductId ? {
              ...(authoredAlternative ?? row), image_url: alternateImage, caption: alternateStory,
              product_moderation: moderation, price: null, url: null, brand: "",
            } : row) });
          });
        }
        // Validate the resolved route in the fixture without contacting the configured example domain.
        const inviteCaption = guest.getByText(publicStory, { exact: true }).filter({ visible: true }).first();
        try {
          await guest.goto(origin + new URL(copied).pathname);
          await guest.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
          if (sharePublicCaptionSmoke) await inviteCaption.waitFor();
          if (guestAliasPending) {
            assert.ok(aliasRequested > 0, "an optional alias read is genuinely pending");
            await guest.waitForFunction((src) => [...document.images].some((image) =>
              image.src === src && image.complete && image.naturalWidth > 0), publicImage);
            assert.equal(await guest.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
            assert.equal(state.commerceBuyerSaveAttempts, 0);
          }
        } finally {
          releaseGuestAlias?.();
        }
        if (sharedPostGuestSave) {
          const save = guest.getByRole("button", { name: "Save product", exact: true });
          const removeSaved = guest.getByRole("button", { name: "Remove saved product", exact: true });
          await save.press("Enter");
          await guest.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("listing") === productId);
          assert.equal(state.commerceBuyerSaveAttempts, 0, "a guest never writes a Save");
          guestPhotoHidden = sharedPostRevokedDuringSignIn && !sharedPostDelayedAuth;
          guestCatalogEmpty = sharedPostEmptyDiscovery;
          await guest.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
          await guest.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          const continueSignIn = guest.getByRole("button", { name: "Sign in", exact: true });
          if (sharedPostDelayedAuth) {
            const signin = (url) => url.origin === origin && url.pathname === "/auth/v1/token" &&
              url.searchParams.get("grant_type") === "password";
            let grant, release, requests = 0;
            const received = new Promise((resolve) => { grant = resolve; });
            const held = new Promise((resolve) => { release = resolve; });
            const handler = async (route) => {
              assert.equal(route.request().method(), "POST");
              requests++;
              grant();
              await held;
              return route.fallback();
            };
            await guest.route(signin, handler);
            try {
              await continueSignIn.click();
              await received;
              await guest.getByRole("status").filter({ hasText: "Still waiting to sign in. No need to submit again." }).waitFor({ timeout: 9_000 });
              assert.equal(new URL(guest.url()).searchParams.get("listing"), productId);
              assert.equal(await continueSignIn.isDisabled(), true);
              assert.equal(requests, 1);
              assert.equal(state.commerceBuyerSignIns + state.commerceBuyerSaveAttempts + state.commerceBuyerShopClicks, 0);
              guestPhotoHidden = sharedPostRevokedDuringSignIn;
              release();
              await guest.waitForURL(origin + listingPath);
              assert.equal(requests, 1);
            } finally {
              release();
              await guest.unroute(signin, handler);
            }
          } else {
            await continueSignIn.click();
            await guest.waitForURL(origin + listingPath);
          }
          if (sharedPostRevokedDuringSignIn) {
            const unavailable = guest.getByText("Photo unavailable", { exact: true }).filter({ visible: true }).first();
            await unavailable.waitFor();
            if (!sharedPostEmptyDiscovery) {
              assert.equal(invitedExactReads, 0, "explicitly hidden catalog rows are not retried by the older-photo lookup");
            }
            assert.equal(await guest.getByText(publicStory, { exact: true }).filter({ visible: true }).count(), 0);
            assert.equal(await save.count(), 0);
            assert.equal(await guest.getByRole("button", { name: "Share post", exact: true }).count(), 0);
            assert.equal(state.commerceBuyerSaveAttempts, 0);
            const findAnother = guest.getByRole("button", { name: "Find another photo", exact: true });
            if (sharedPostFocusColdSearch) {
              await findAnother.focus();
              await findAnother.and(guest.locator(":focus")).waitFor();
            }
            if (sharedPostPointerColdSearch) await findAnother.click();
            else await findAnother.press("Enter");
            await guest.waitForURL(origin + "/search");
            const searchField = guest.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
            await searchField.waitFor();
            if (sharedPostFocusColdSearch) {
              await searchField.and(guest.locator(":focus")).waitFor({ timeout: 4_000 });
              assert.equal(await searchField.inputValue(), "", "cold Search must not carry an earlier viewer query");
              assert.equal(await inviteCaption.count(), 0);
            }
            if (sharedPostPointerColdSearch) {
              // Observe after the fallback route's animation-frame effects.
              await guest.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
              assert.equal(await searchField.evaluate((field) => field === document.activeElement), false);
              assert.equal(await searchField.inputValue(), "");
              assert.equal(await inviteCaption.count(), 0);
            }
            assert.equal(state.commerceBuyerSaveAttempts, 0);
            if (sharedPostFindAnother) {
              if (sharedPostAuthoredAlternative) {
                // A separate author creates the alternative through the real
                // fixture upload and moderation path, not a seeded caption.
                assert.ok(Buffer.isBuffer(alternateBytes) && !alternateBytes.equals(fixtureAvatarPng));
                const author = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" });
                try {
                  await author.route((url) => url.origin !== origin, (route) => {
                    failures.push("Unexpected alternate author origin: " + new URL(route.request().url()).origin);
                    return route.abort();
                  });
                  await author.routeWebSocket(/.*/, (socket) => {
                    failures.push("Unexpected alternate author WebSocket: " + new URL(socket.url()).origin);
                    socket.close();
                  });
                  const authorPage = await author.newPage();
                  authorPage.setDefaultTimeout(12_000);
                  authorPage.on("pageerror", (error) => failures.push(error.message));
                  authoredAlternative = await publishReturningCreatorPhoto(authorPage, {
                    origin, authorId: commerceCreatorId, email: testerEmail, password: testerPassword,
                    postId: otherProductId, title: otherFixtureTitle, caption: alternateStory,
                    bytes: alternateBytes, createdAt: "2026-12-20T10:00:00Z",
                  });
                  alternateImage = authoredAlternative.image_url;
                } finally {
                  await author.close();
                }
                assert.equal(authoredAlternative.user_id, commerceCreatorId);
                assert.notEqual(authoredAlternative.id, productId);
                failGuestCatalog = true;
                await guest.reload();
                await guest.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." }).waitFor();
                assert.ok(requestedFailedCatalog > 0);
              }
              await searchField.fill(sharedPostCaptionAlternative ? alternateWord : "Fixture Trail");
              if (sharedPostCaptionAlternative) {
                await guest.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
              }
              if (sharedPostEmptyDiscovery) {
                await guest.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
                try {
                  await guest.getByText("No photos are available to you right now.", { exact: true }).waitFor();
                } catch (error) {
                  testContext.diagnostic(`Guest Search fixture: ${(await guest.locator("body").innerText()).slice(0, 1700)}`);
                  throw error;
                }
                assert.equal(await guest.getByRole("button", { name: /^Open external product page/ }).count(), 0);
                assert.equal(await guest.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).count(), 0);
                assert.equal(await inviteCaption.count(), 0);
                assert.equal(state.commerceBuyerSaved, false);
                assert.equal(state.commerceBuyerSaveAttempts, 0);
                await searchField.fill("An entirely different search");
                await guest.getByText("No photos are available to you right now.", { exact: true }).waitFor();
                guestCatalogEmpty = false;
                await guest.reload();
                await searchField.waitFor();
                await searchField.fill("Fixture Trail");
              }
              if (sharedPostAuthoredAlternative) {
                const beforeRetry = await guest.evaluate(() => performance.timeOrigin);
                const photos = guest.getByRole("button", { name: "Filter results to photos", exact: true });
                await photos.and(guest.locator('[aria-pressed="true"]')).waitFor();
                const retry = guest.getByRole("button", { name: "Retry photo search", exact: true });
                if (sharedPostHeldCatalogLedger) {
                  await reportInvitedPhotoSearchProblem(guest, { origin, viewerId: commerceBuyerId });
                  assert.equal(await searchField.inputValue(), alternateWord);
                  await photos.and(guest.locator('[aria-pressed="true"]')).waitFor();
                  assert.equal(state.commerceBuyerSaveAttempts, 0);
                }
                failGuestCatalog = false;
                await retry.press("Enter");
                await searchField.and(guest.locator(":focus")).waitFor();
                await photos.and(guest.locator('[aria-pressed="true"]')).waitFor();
                assert.equal(await searchField.inputValue(), alternateWord);
                assert.equal(await guest.evaluate(() => performance.timeOrigin), beforeRetry);
                assert.equal(await inviteCaption.count(), 0);
                assert.equal(state.commerceBuyerSaveAttempts, 0);
              }
              const alternative = guest.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true });
              await alternative.waitFor();
              if (heldCoreSearch) {
                releaseHeldSearch();
                await heldSearchSettled;
                await alternative.waitFor();
                assert.equal(await guest.getByText("No photos are available to you right now.", { exact: true }).count(), 0);
              }
              if (sharedPostCaptionAlternative) {
                assert.doesNotMatch(otherFixtureTitle.toLowerCase(), /routerlift/);
                await alternative.getByText(alternateStory, { exact: true }).waitFor();
                assert.equal(await alternative.getByText("Price not listed", { exact: true }).count(), 0);
                assert.equal(state.commerceBuyerSaved, false, "a caption result is not a Save");
              }
              assert.equal(await guest.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).count(), 0);
              await alternative.press("Enter");
              await guest.waitForURL(origin + "/" + otherProductId);
              await guest.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
              if (sharedPostCaptionAlternative) {
                await guest.getByText(alternateStory, { exact: true }).filter({ visible: true }).waitFor();
                await guest.waitForFunction((src) => [...document.images].some((image) =>
                  image.src === src && image.complete && image.naturalWidth > 0), alternateImage);
                assert.equal(await guest.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
              }
            } else {
              // A subsequent authorized visibility change does not replay the guest action.
              guestPhotoHidden = false;
              await guest.goto(origin + listingPath);
            }
          }
          if (!sharedPostFindAnother) await inviteCaption.waitFor();
          await save.waitFor();
          assert.equal(state.commerceBuyerSaveAttempts, 0, "authentication returns to the post without liking or saving");
          assert.equal(state.commerceBuyerSignIns, 1);
          assert.equal(await guest.getByRole("button", { name: "Edit Post", exact: true }).count(), 0);
          const waitSave = () => guest.waitForResponse((response) => {
            const url = new URL(response.url());
            return url.origin === origin && url.pathname === "/rest/v1/product_saves" && response.request().method() === "POST";
          });
          const [failed] = await Promise.all([waitSave(), save.press("Enter")]);
          assert.equal(failed.status(), 503);
          await guest.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).waitFor();
          assert.equal(state.commerceBuyerSaved, false);
          const [saved] = await Promise.all([waitSave(), save.press("Enter")]);
          assert.equal(saved.status(), 201);
          await removeSaved.waitFor();
          await guest.reload();
          await removeSaved.waitFor();
          if (sharedPostFindAnother) {
            await guest.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
            await guest.goto(origin + "/profile");
            await guest.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true }).waitFor();
            assert.equal(await guest.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).count(), 0);
          } else await inviteCaption.waitFor();
          assert.equal(state.commerceBuyerSaves, 1);
          assert.equal(state.commerceBuyerShopClicks, 0);
          assert.equal(state.shopClicks, 0);
          assert.equal(state.saveWrites, 0, "invitee Save must not change the sharer's state");
        }
      } finally {
        releaseHeldSearch?.();
        await guestContext.close();
      }
      approvedNow = false;
      await page.reload();
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await postShare.count(), 0, "pending moderation must not offer public sharing");
      if (sharePublicCaptionSmoke) assert.equal(await visibleText(publicStory).count(), 0,
        "another viewer should not be shown the public caption while the photo is pending");
      assert.deepEqual(failures, []);
      return;
    }
    if (feedCaptionSmoke) {
      let moderation = { status: "approved", is_hidden: false, is_blurred: false };
      let hasPhoto = true;
      let ownerOnlyPhoto = false;
      let sameAuthor = false;
      const story = "My workbench has better light now.";
      const photo = origin + "/fixture-caption-feed.png";
      await page.route(photo, (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        const rows = await response.json();
        return route.fulfill({ response, json: rows.map((row) => row.id === productId ? {
          ...row, image_url: !hasPhoto ? null : ownerOnlyPhoto
            ? "https://vmyxehlsuxkgfebbbzmv.supabase.co/storage/v1/object/public/product-images/offline-fixture/never-request.png" : photo,
          caption: "My workbench\n has better light now.", user_id: sameAuthor ? commerceCreatorId : row.user_id,
          product_moderation: moderation, brand: "", price: null, url: null, category: "home",
        } : row) });
      });
      if (captionSearchSmoke) {
        const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
        const paper = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
        const findStory = async (expected) => {
          await page.goto(origin + "/search");
          await search.fill("workbench");
          if (expected) {
            await paper.getByText(story, { exact: true }).waitFor();
            assert.equal(await paper.evaluate((button) => button.getAttribute("aria-describedby")
              ?.split(" ").some((id) => document.getElementById(id)?.textContent === "My workbench has better light now.")), true);
          } else {
            await visibleText("No results for “workbench”").waitFor();
            assert.equal(await paper.count(), 0);
          }
        };
        await findStory(true);
        await search.fill("Trail Pack");
        await paper.getByText(story, { exact: true }).waitFor({ state: "hidden" });
        await paper.waitFor();
        assert.equal(await paper.getByText(story, { exact: true }).count(), 0, "title-only searches do not show irrelevant captions");
        await findStory(true);
        await paper.press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await page.getByText(/My workbench\s+has better light now\./).filter({ visible: true }).first().waitFor();
        for (const visibility of [
          { status: "pending", is_hidden: false, is_blurred: false },
          { status: "approved", is_hidden: false, is_blurred: true },
          { status: "hidden", is_hidden: true, is_blurred: false },
          null,
        ]) {
          moderation = visibility;
          await findStory(false);
        }
        moderation = { status: "approved", is_hidden: false, is_blurred: false };
        hasPhoto = false;
        await findStory(false);
        hasPhoto = true;
        await findStory(true);
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      const card = page.getByTestId(`feed-listing-${productId}`);
      const other = page.getByTestId(`feed-listing-${otherProductId}`);
      const preview = card.getByText(story, { exact: true });
      await page.goto(origin);
      await preview.waitFor();
      assert.equal(await card.getByRole("button", { name: /^Open external product page/ }).count(), 0);
      await card.getByRole("button", { name: `View ${fixtureTitle}`, exact: true }).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByText(/My workbench\s+has better light now\./).filter({ visible: true }).first().waitFor();
      for (const visibility of [
        { status: "pending", is_hidden: false, is_blurred: false },
        { status: "approved", is_hidden: false, is_blurred: true },
        { status: "hidden", is_hidden: true, is_blurred: false },
      ]) {
        moderation = visibility;
        await page.goto(origin);
        await other.waitFor();
        if (visibility.is_hidden) assert.equal(await card.count(), 0);
        else await card.waitFor();
        assert.equal(await preview.count(), 0);
      }
      moderation = { status: "approved", is_hidden: false, is_blurred: false };
      hasPhoto = false;
      await page.goto(origin);
      await card.waitFor();
      assert.equal(await preview.count(), 0);
      hasPhoto = true;
      ownerOnlyPhoto = true;
      await page.goto(origin);
      await card.waitFor();
      assert.equal(await preview.count(), 0, "an owner-only locator does not promote its story to the Feed");
      await page.goto(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await page.getByText(/My workbench\s+has better light now\./).count(), 0);
      sameAuthor = true;
      await signInFromProfile();
      await page.goto(origin + "/" + productId);
      await page.getByRole("button", { name: "Edit Post", exact: true }).waitFor();
      await page.getByText(/My workbench\s+has better light now\./).filter({ visible: true }).first().waitFor();
      ownerOnlyPhoto = false;
      await page.goto(origin);
      await preview.waitFor();
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (captionFallbackSmoke) {
      let missingColumn = 0;
      let otherColumnFailure = false;
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
        url.searchParams.get("select")?.endsWith(",caption"), (route) => {
        if (!otherColumnFailure) missingColumn++;
        const column = otherColumnFailure ? "unexpected_fixture_field" : "caption";
        return route.fulfill({ status: 400, json: { code: "42703", message: `column products.${column} does not exist` } });
      });
      if (savedCaptionSchemaFallback) {
        await signInFromProfile();
        await page.goto(origin + "/profile");
        const search = page.getByRole("textbox", { name: "Search saved photos", exact: true });
        const refresh = page.getByRole("button", { name: "Refresh Saved photos", exact: true });
        const bag = page.getByRole("button", { name: "Open Café Trail Pack", exact: true });
        const lamp = page.getByRole("button", { name: "Open Fixture Reading Lamp", exact: true });
        const alert = page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." });
        await lamp.waitFor();
        await search.fill("cafe trail");
        await bag.waitFor();
        assert.equal(await lamp.count(), 0);
        assert.doesNotMatch(await bag.getAttribute("aria-describedby") ?? "", /-story-/,
          "missing optional captions do not invent excerpts");
        await bag.getByText("$29.00", { exact: true }).waitFor();
        const reads = missingColumn;
        assert.ok(reads >= 1 && state.catalogReads >= 1);
        await refresh.press("Enter");
        await refresh.and(page.locator(":focus")).waitFor();
        assert.ok(missingColumn > reads);
        assert.equal(await search.inputValue(), "cafe trail");
        assert.equal(await alert.count(), 0);

        otherColumnFailure = true;
        await refresh.press("Enter");
        await alert.waitFor();
        assert.equal(await visibleText("No saved photos yet").count(), 0);
        const retry = page.getByRole("button", { name: "Retry Saved", exact: true });
        await retry.and(page.locator(":focus")).waitFor();
        otherColumnFailure = false;
        await retry.press("Enter");
        await bag.waitFor();
        await search.and(page.locator(":focus")).waitFor();
        assert.equal(await search.inputValue(), "cafe trail");
        await search.fill("");
        await lamp.waitFor();
        assert.equal(state.saveWrites, 0, "both existing bookmarks survive without a write");
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      await page.goto(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.ok(missingColumn >= 1, "the enabled flag must first request the caption column");
      assert.ok(state.catalogReads >= 1, "the compatibility read must get the post normally");
      await page.getByRole("button", { name: "Save product", exact: true }).waitFor();
      assert.deepEqual(failures, []);
      return;
    }
    if (ledgerSessionBoundary) {
      await signInFromProfile();
      await page.goto(origin + "/upload");
      const ledger = page.getByRole("button", { name: "Ledger", exact: true });
      const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
      const feedback = page.getByRole("textbox", { name: "Your feedback", exact: true });
      const priorReceipt = page.getByText("Feedback sent privately. Thanks for helping improve PENCHANT.", { exact: true });
      const formText = "I could not choose a photo in my previous session.";
      const receiptId = "f0f0f0f0-0000-4000-8000-000000000071";
      let releaseReply;
      const pendingReply = new Promise((resolve) => { releaseReply = resolve; });
      const requests = [];
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/new_ledger_request_id",
        (route) => route.fulfill({ status: 200, json: receiptId }));
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/accept_ledger_feedback", async (route) => {
        assert.equal(route.request().method(), "POST");
        requests.push(route.request().postDataJSON());
        await pendingReply;
        await route.fulfill({ status: 200, json: true });
      });
      const account = await context.newPage();
      try {
        await ledger.press("Enter");
        await heading.waitFor();
        await visibleText("Feedback about: Posting and editing").waitFor();
        await page.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
        await feedback.fill(formText);
        await page.getByRole("button", { name: "Send privately", exact: true }).press("Enter");
        await page.getByRole("button", { name: "Sending…", exact: true }).waitFor();
        await account.goto(origin + "/profile");
        await account.getByText(testerEmail, { exact: true }).waitFor();
        await account.getByText("Sign Out", { exact: true }).click();
        await heading.waitFor({ state: "hidden" });
        await visibleText("Sign in to share something you own.").waitFor();
        await ledger.press("Enter");
        await heading.waitFor();
        assert.equal(await feedback.count(), 0);
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await heading.waitFor({ state: "hidden" });
        await account.getByText("Sign In", { exact: true }).click();
        await account.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await account.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await account.getByRole("button", { name: "Sign in", exact: true }).click();
        await account.waitForURL(origin + "/profile");
        const reply = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/rpc/accept_ledger_feedback" &&
          response.request().method() === "POST");
        releaseReply();
        assert.equal((await reply).status(), 200);
        await ledger.press("Enter");
        await heading.waitFor();
        await feedback.waitFor();
        assert.equal(await feedback.inputValue(), "");
        assert.equal(await priorReceipt.count(), 0);
        assert.equal(await visibleText(formText).count(), 0);
        assert.deepEqual(requests, [{ p_request_id: receiptId, p_surface: "post", p_kind: "blocked", p_body: formText }]);
        assert.equal(state.signIns, 2);
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        releaseReply();
        await account.close();
      }
      return;
    }
    if (ledgerGuestSearchReturn) {
      const button = (name) => page.getByRole("button", { name, exact: true });
      const ledgerPath = (url) => url.origin === origin && /^\/rest\/v1\/rpc\/(new_ledger_request_id|accept_ledger_feedback)$/.test(url.pathname);
      const writes = [];
      await page.route(ledgerPath, (route) => {
        writes.push(route.request().method());
        return route.fulfill({ status: 400, json: { message: "Fixture should never send automatically" } });
      });
      const target = ledgerGuestPhotoDefaultReturn ? "/" : ledgerGuestProfileReturn ? "/profile" : "/search";
      const section = ledgerGuestPhotoDefaultReturn ? "Feed" : ledgerGuestProfileReturn ? "Profile" : "Search";
      await page.goto(origin + (ledgerGuestPhotoDefaultReturn ? "/" + productId : target));
      const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      if (section === "Search") await search.fill("private fixture guest search");
      await button("Ledger").press("Enter");
      const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
      await heading.waitFor();
      const field = page.getByRole("textbox", { name: "Your feedback", exact: true });
      assert.equal(await field.count(), 0);
      await button("Sign in to send feedback").press("Enter");
      await page.waitForURL((url) => url.pathname === "/sign-in");
      assert.deepEqual([...new URL(page.url()).searchParams],
        ledgerGuestPhotoDefaultReturn ? [] : [[ledgerGuestProfileReturn ? "profile" : "search", "1"]],
        "sign-in receives at most a fixed section, never the guest query, photo ID or draft");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await button("Sign in").press("Enter");
      await page.waitForURL(origin + target, { timeout: 6_000 });
      if (section === "Search") assert.equal(await search.inputValue(), "");
      if (section === "Profile") await page.getByRole("button", { name: "Sign out", exact: false }).waitFor();
      assert.equal(await heading.count(), 0);
      assert.deepEqual(writes, []);
      await button("Ledger").press("Enter");
      await visibleText("Feedback about: " + section).waitFor();
      assert.equal(await field.inputValue(), "");
      assert.deepEqual(writes, []);
      assert.deepEqual(failures, []);
      return;
    }
    if (ledgerSmoke) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/");
      const ledger = page.getByRole("button", { name: "Ledger", exact: true });
      const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
      const feedback = page.getByRole("textbox", { name: "Your feedback", exact: true });
      await ledger.click();
      await heading.waitFor();
      assert.equal(await feedback.count(), 0, "signed-out visitors cannot send");
      await page.getByRole("button", { name: "Sign in to send feedback", exact: true }).click();
      await page.waitForURL(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.goto(origin + "/search");
      const requests = [];
      const db = await openFeedbackLedgerFixture();
      testContext.after(() => db.close());
      const minted = [];
      const temporarilyBusy = "Profile settings were hard to read at first.";
      let failBeforeWrite = ledgerDraftChoice;
      let releaseMint;
      let releaseReceipt;
      let pendingMint;
      let lateReceiptDone;
      const lateReceiptSettled = ledgerNetworkDeadline ? new Promise((resolve) => { lateReceiptDone = resolve; }) : null;
      const mintDeadlineGate = ledgerNetworkDeadline ? new Promise((resolve) => { releaseMint = resolve; }) : null;
      const receiptDeadlineGate = ledgerNetworkDeadline ? new Promise((resolve) => { releaseReceipt = resolve; }) : null;
      testContext.after(() => { releaseMint?.(); releaseReceipt?.(); });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/new_ledger_request_id", async (route) => {
        assert.equal(route.request().method(), "POST");
        if (failBeforeWrite) {
          failBeforeWrite = false;
          if (mintDeadlineGate) {
            const { rows } = await asLedgerViewer(db, commerceCreatorId, "select public.new_ledger_request_id() as id");
            pendingMint = rows[0].id;
            await mintDeadlineGate;
            return route.fulfill({ status: 200, json: pendingMint }).catch(() => {});
          }
          return route.fulfill({ status: 400, json: { message: "Synthetic request ID unavailable" } });
        }
        const { rows } = await asLedgerViewer(db, commerceCreatorId, "select public.new_ledger_request_id() as id");
        const id = rows[0].id;
        minted.push(id);
        return route.fulfill({ status: 200, json: id });
      });
      const pathname = "/rest/v1/rpc/accept_ledger_feedback";
      await page.route((url) => url.origin === origin && url.pathname === pathname, async (route) => {
        assert.equal(route.request().method(), "POST");
        const body = route.request().postDataJSON();
        requests.push(body);
        if (body.p_body === temporarilyBusy) return route.fulfill({ status: 200, json: false });
        const { rows } = await asLedgerViewer(db, commerceCreatorId,
          "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted",
          [body.p_request_id, body.p_surface, body.p_kind, body.p_body]);
        assert.equal(rows[0].accepted, true);
        if (receiptDeadlineGate && requests.length === 1) {
          await receiptDeadlineGate;
          try {
            return await route.fulfill({ status: 200, json: true }).catch(() => {});
          } finally {
            lateReceiptDone();
          }
        }
        return route.fulfill(requests.length === 1
          ? { status: 503, json: { message: "Fixture write committed; response lost" } }
          : { status: 200, json: true });
      });
      await ledger.click();
      await heading.waitFor();
      await visibleText("Feedback about: Search").waitFor();
      const send = page.getByRole("button", { name: "Send privately", exact: true });
      if (ledgerDraftChoice) {
        const choice = page.getByRole("button", { name: "Keep editing", exact: true });
        const discard = page.getByRole("button", { name: "Discard draft", exact: true });
        const message = page.getByRole("alert").filter({ hasText: "Discard this feedback draft?" });
        const fixture = "I have an unfinished draft.";
        await page.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
        await feedback.fill(fixture);
        await feedback.press("Escape");
        await message.waitFor();
        await choice.and(page.locator(":focus")).waitFor();
        assert.equal(await feedback.count(), 0);
        await choice.press("Enter");
        await feedback.and(page.locator(":focus")).waitFor();
        assert.equal(await feedback.inputValue(), fixture);
        assert.equal(await page.getByRole("button", { name: "I got stuck", exact: true }).getAttribute("aria-pressed"), "true");
        assert.deepEqual(minted, []);
        assert.deepEqual(requests, []);
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await message.waitFor();
        await discard.press("Enter");
        await heading.waitFor({ state: "hidden" });
        await ledger.and(page.locator(":focus")).waitFor();
        await ledger.press("Enter");
        await feedback.waitFor();
        assert.equal(await feedback.inputValue(), "");
        assert.deepEqual(minted, []);
        assert.deepEqual(requests, []);
        await page.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
        await feedback.fill(fixture);
        await send.press("Enter");
        await page.getByRole("alert").filter({ hasText: "Couldn’t start sending your feedback." }).waitFor({ timeout: 11_000 });
        if (mintDeadlineGate) {
          assert.ok(pendingMint, "the fixture did send a mint request, but did not receive its reply yet");
          assert.equal(await feedback.inputValue(), fixture);
          assert.equal(await page.getByRole("button", { name: "Close", exact: true }).isEnabled(), true);
        }
        assert.deepEqual(requests, []);
        assert.deepEqual(minted, []);
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await visibleText("Closing clears this draft. Keep editing if you want to finish it.").waitFor();
        await choice.press("Enter");
        await feedback.and(page.locator(":focus")).waitFor();
        await page.getByRole("button", { name: "Retry sending privately", exact: true }).press("Enter");
        await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor({ timeout: 11_000 });
        if (mintDeadlineGate) {
          releaseMint();
          assert.equal(await feedback.inputValue(), fixture);
          assert.equal((await readOperatorLedger(db)).length, 1);
          assert.notEqual(requests[0].p_request_id, pendingMint);
          assert.equal(await page.getByRole("button", { name: "Close", exact: true }).isEnabled(), true);
        }
        assert.equal((await readOperatorLedger(db)).length, 1);
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await visibleText("Clearing this draft won’t undo feedback that was already received.").waitFor();
        await choice.press("Enter");
        await feedback.and(page.locator(":focus")).waitFor();
        assert.equal(await feedback.inputValue(), fixture);
        await feedback.fill("");
        await page.getByRole("button", { name: "I didn’t like something", exact: true }).press("Enter");
        await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
        await visibleText("Clearing this draft won’t undo feedback that was already received.").waitFor();
        assert.equal(requests.length, 1, "editing and clearing the local draft must not send it");
        await choice.press("Enter");
        await feedback.and(page.locator(":focus")).waitFor();
        await page.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
        await feedback.fill(fixture);
        await send.press("Enter");
        await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
        if (receiptDeadlineGate) {
          await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
          await heading.waitFor({ state: "hidden" });
          await ledger.press("Enter");
          await feedback.fill("New text has not been sent.");
          releaseReceipt();
          await lateReceiptSettled;
          assert.equal(await feedback.inputValue(), "New text has not been sent.");
          assert.equal(await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").count(), 0);
        }
        assert.equal(minted.length, 1);
        assert.equal(requests.length, 2);
        assert.equal(requests[0].p_request_id, requests[1].p_request_id);
        assert.equal((await readOperatorLedger(db)).length, 1);
        assert.equal(state.saveWrites + state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      await send.click();
      await page.getByRole("alert").filter({ hasText: "Choose what kind" }).waitFor();
      assert.deepEqual(requests, []);
      assert.deepEqual(minted, []);
      await page.getByRole("button", { name: "I got stuck", exact: true }).click();
      await feedback.fill("Couldn’t find the photos I saved.");
      await send.click();
      await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
      assert.equal(await feedback.inputValue(), "Couldn’t find the photos I saved.");
      await page.getByRole("button", { name: "Retry sending privately", exact: true }).click();
      await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
      assert.equal(minted.length, 1, "retry must not start a new request");
      assert.deepEqual(requests, Array.from({ length: 2 }, () => ({
        p_request_id: minted[0], p_surface: "search", p_kind: "blocked", p_body: "Couldn’t find the photos I saved.",
      })));
      assert.equal((await readOperatorLedger(db)).length, 1, "the lost reply and retry produce one confirmed record");
      await page.getByRole("button", { name: "Close", exact: true }).click();
      await heading.waitFor({ state: "hidden" });
      assert.equal(await page.getByText("Couldn’t find the photos I saved.", { exact: true }).count(), 0);
      for (const [path, surface] of [
        [`/seller-followers?userId=${sellerId}&type=followers`, "creator"],
        [`/seller-following?userId=${sellerId}&type=following`, "creator"],
        ["/shoe-brands?category=shoes", "category"],
      ]) {
        await page.goto(origin + path);
        if (surface === "category") await page.waitForURL(origin + "/category/shoes");
        await ledger.click();
        await heading.waitFor();
        await visibleText(`Feedback about: ${surface === "creator" ? "Creator" : "Category"}`).waitFor();
        assert.equal(await page.getByText(/userId=|private-record-id/).count(), 0);
        await page.getByRole("button", { name: "I have a suggestion", exact: true }).click();
        await feedback.fill("The section could use a clearer explanation.");
        await send.click();
        await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
        assert.deepEqual(requests.at(-1), {
          p_request_id: minted.at(-1), p_surface: surface, p_kind: "suggestion",
          p_body: "The section could use a clearer explanation.",
        }, "do not send the actual route, query or creator identifier");
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await heading.waitFor({ state: "hidden" });
      }
      await page.goto(origin + "/profile");
      await ledger.press("Enter");
      await heading.waitFor();
      await visibleText("Feedback about: Profile").waitFor();
      await page.getByRole("button", { name: "I have a suggestion", exact: true }).press("Enter");
      await feedback.fill(temporarilyBusy);
      await send.press("Enter");
      await page.getByRole("button", { name: "Retry sending privately", exact: true }).waitFor();
      const busyId = minted.at(-1);
      assert.equal((await readOperatorLedger(db)).length, 4, "a busy response did not persist the initial Profile draft");
      const nextText = "The Profile controls took too much scrolling.";
      await page.getByRole("button", { name: "I didn’t like something", exact: true }).press("Enter");
      await feedback.fill(nextText);
      await send.waitFor();
      assert.equal(minted.at(-1), busyId, "editing the draft did not send anything");
      await send.press("Enter");
      await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
      assert.notEqual(minted.at(-1), busyId, "edited feedback starts a distinct request only when sent");
      await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
      await heading.waitFor({ state: "hidden" });
      const rows = (await readOperatorLedger(db)).map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
      const report = summarizeLedger(rows, { expected: 5 });
      assert.deepEqual(report.groups, [
        { surface: "search", kind: "blocked", count: 1 },
        { surface: "profile", kind: "disliked", count: 1 },
        { surface: "creator", kind: "suggestion", count: 2 },
        { surface: "category", kind: "suggestion", count: 1 },
      ]);
      assert.equal(report.exportCountVerified, true);
      assert.deepEqual(report.sectionTopicMentions.slice(0, 2).map(({ surface, topic, blocked, disliked }) =>
        [surface, topic, blocked, disliked]), [
        ["search", "saved-posts", 1, 0],
        ["profile", "accessibility-and-layout", 0, 1],
      ], "the owner can distinguish a missing Save from an unrelated Profile layout concern");
      for (const row of rows) {
        assert.ok(!JSON.stringify(report).includes(row.body));
        assert.ok(!JSON.stringify(report).includes(row.id));
      }
      await assert.rejects(asLedgerViewer(db, commerceCreatorId, "select count(*) from public.feedback_ledger"), { code: "42501" });
      await assert.rejects(asLedgerViewer(db, null, "select count(*) from public.feedback_ledger"), { code: "42501" });
      const reportScript = fileURLToPath(new URL("./summarize-feedback-ledger.mjs", import.meta.url));
      const brief = spawnSync(process.execPath, [reportScript, "--expected", "5", "--format", "markdown"], {
        input: JSON.stringify(rows), encoding: "utf8",
      });
      assert.equal(brief.status, 0, brief.stderr);
      assert.match(brief.stdout, /Verified feedback receipts: 5\./);
      const next = brief.stdout.split("## Suggested first checks")[1];
      assert.match(next, /Search \/ Saved photos: Save one photo/);
      assert.match(next, /Profile \/ Accessibility and layout: Try the affected screen/);
      assert.equal(next.match(/^-/gm)?.length, 2, "suggestions do not masquerade as causes to fix");
      for (const row of rows) {
        assert.ok(!brief.stdout.includes(row.body) && !brief.stdout.includes(row.id));
      }
      await ledger.press("Enter");
      await heading.waitFor();
      await feedback.fill("Unsent draft for the keyboard dismissal check.");
      await feedback.press("Escape");
      await page.getByRole("alert").filter({ hasText: "Discard this feedback draft?" }).waitFor();
      await page.getByRole("button", { name: "Discard draft", exact: true }).press("Enter");
      await heading.waitFor({ state: "hidden" });
      await ledger.and(page.locator(":focus")).waitFor();
      await ledger.press("Enter");
      await heading.waitFor();
      assert.equal(await feedback.inputValue(), "");
      assert.equal((await readOperatorLedger(db)).length, 5, "dismissing a draft is not a submission");
      await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
      await heading.waitFor({ state: "hidden" });
      await ledger.and(page.locator(":focus")).waitFor();
      assert.deepEqual(failures, []);
      return;
    }
    if (sellerFirstListing) {
      state.strictOnboardingProductMinimum = true;
      state.emptyCatalog = coldStartPilot;
      let skips = 0;
      if (coldStartPilot) {
        await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/rpc/skip_taste_setup", (route) => {
          assert.equal(route.request().method(), "POST");
          assert.deepEqual(route.request().postDataJSON(), {});
          assert.equal(state.signIns, 1, "setup can be deferred only after sign-in");
          skips++;
          state.onboardingProgress = { user_id: "00000000-0000-4000-8000-000000000001", version: 1,
            status: "completed", completed_at: "2026-12-20T04:00:00Z",
            selected_categories: [], selected_product_ids: [] };
          return route.fulfill({ status: 200, json: true });
        });
      }
      let signupReplies = 0;
      await page.route((url) => url.origin === origin && url.pathname === "/auth/v1/signup", async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(route.request().method(), "POST");
        assert.equal(body.email, testerEmail);
        assert.equal(body.password, testerPassword);
        signupReplies++;
        await route.fulfill({ status: 200, json: {
          id: sellerId, email: testerEmail, aud: "authenticated",
          app_metadata: { provider: "email" }, user_metadata: {}, identities: [],
        } });
      });
      if (coldStartPilot) {
        await page.goto(origin);
        await page.getByRole("heading", { name: "No posts yet", exact: true }).waitFor();
        await page.getByRole("button", { name: "Post a photo", exact: true }).press("Enter");
        await page.waitForURL(origin + "/upload");
      } else await page.goto(origin + "/upload");
      await page.getByRole("heading", { name: "Post a Photo", exact: true }).waitFor();
      await visibleText("Sign in to share something you own.").waitFor();
      const title = page.getByPlaceholder("e.g. The lamp over my workbench").filter({ visible: true });
      assert.equal(await title.count(), 0);
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("upload") === "1");
      await visibleText("Need an account? Sign up").click();
      const email = page.getByPlaceholder("Email", { exact: true });
      const password = page.getByPlaceholder("Password", { exact: true });
      await email.fill(testerEmail);
      await password.fill(testerPassword);
      await page.getByRole("button", { name: "Sign up", exact: true }).click();
      await page.getByRole("status").filter({ hasText: "Check your email" }).waitFor();
      assert.equal(signupReplies, 1);
      assert.equal(state.signIns, 0);
      assert.equal(await password.inputValue(), "");
      await password.fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/onboarding" && url.searchParams.get("upload") === "1");
      await visibleText("What are you into?").waitFor();
      if (coldStartPilot) {
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await visibleText("No products are available to pick yet.").waitFor();
        assert.equal(await page.getByRole("button", { name: /^Select Fixture / }).count(), 0);
        await page.getByRole("button", { name: "Skip taste setup", exact: true }).click();
      } else {
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        const candidates = page.getByRole("button", { name: /^Select Fixture / });
        await candidates.nth(4).waitFor();
        if (commerceJourney) {
          await page.waitForFunction(() => new Set([...document.images].filter((image) =>
            image.src.includes("/fixture-commerce/") && image.complete &&
            image.naturalWidth === 320 && image.naturalHeight === 400).map((image) => image.src)).size === 5);
        }
        for (let i = 0; i < 5; i++) await candidates.first().click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      }
      await page.waitForURL(origin + "/upload");
      await title.waitFor();
      assert.equal(await title.inputValue(), "");
      await visibleText("Show something you own. Add an optional link so others can find it.").waitFor();
      assert.equal(state.onboardingCompletions, coldStartPilot ? 0 : 1);
      assert.equal(state.onboardingCompletionAttempts, coldStartPilot ? 0 : 1);
      assert.equal(skips, coldStartPilot ? 1 : 0);
      if (coldStartPilot) assert.deepEqual(state.onboardingProgress.selected_product_ids, []);
      assert.equal(state.saveWrites, 0);
      let secondVisitPhotos = [];
      let showOtherCreatorInCatalog = !creatorFreshSearchSmoke;
      const exerciseBuyer = commerceJourney ? async ({ listingUrl, editedTitle, storeUrl, imageUrl, caption }) => {
        const save = page.getByRole("button", { name: "Save product", exact: true });
        const editedListing = page.getByRole("button", { name: `Open ${editedTitle}`, exact: true });
        await save.press("Enter");
        await page.waitForURL((url) => url.pathname === "/sign-in" &&
          url.searchParams.get("listing") === publishedSellerListingId);
        await page.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(listingUrl);
        await save.waitFor();
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 0, "returning from authentication must not save automatically");
        assert.equal(await page.getByRole("button", { name: "Edit Post", exact: true }).count(), 0);
        await page.waitForFunction(({ src, fullPhoto }) => [...document.images].some(img =>
          img.src === src && img.complete && (!fullPhoto || (img.naturalWidth === 320 && img.naturalHeight === 400))),
        { src: imageUrl, fullPhoto: photoLedPilot });
        const waitSaveReply = () => page.waitForResponse((res) =>
          res.url().startsWith(origin + "/rest/v1/product_saves") && res.request().method() === "POST");
        const [failed] = await Promise.all([waitSaveReply(), save.press("Enter")]);
        assert.equal(failed.status(), 503);
        await page.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).waitFor();
        assert.equal(state.commerceBuyerSaved, false);
        if (photoLedPilot) {
          await page.getByRole("button", { name: "Ledger", exact: true }).click();
          const ledgerHeading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
          await ledgerHeading.waitFor();
          await page.getByRole("button", { name: "I got stuck", exact: true }).click();
          const feedback = page.getByRole("textbox", { name: "Your feedback", exact: true });
          await feedback.fill(feedbackText);
          const send = page.getByRole("button", { name: "Send privately", exact: true });
          await send.click();
          await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
          assert.equal(await feedback.inputValue(), feedbackText);
          await page.getByRole("button", { name: "Retry sending privately", exact: true }).click();
          await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
          await page.getByRole("button", { name: "Close", exact: true }).click();
          await ledgerHeading.waitFor({ state: "hidden" });
          assert.equal(page.url(), listingUrl, "feedback should not interrupt the post being viewed");
          assert.equal(ledgerMintCount, 1);
          assert.equal(ledgerPuts.length, 2);
          assert.equal(ledgerPuts[0], ledgerPuts[1]);
          await assert.rejects(asLedgerViewer(ledgerDb, commerceBuyerId, "select * from public.feedback_ledger"), { code: "42501" });
          await assert.rejects(asLedgerViewer(ledgerDb, null, "select * from public.feedback_ledger"), { code: "42501" });
          const rows = await readOperatorLedger(ledgerDb);
          const report = summarizeLedger(rows.map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() })), { expected: 1 });
          assert.equal(report.total, 1);
          assert.deepEqual(report.groups, [{ surface: "photo", kind: "blocked", count: 1 }]);
          assert.doesNotMatch(JSON.stringify(report), /first time/);
          assert.equal(rows[0].body, feedbackText);
        }
        const [saved] = await Promise.all([waitSaveReply(), save.press("Enter")]);
        assert.equal(saved.status(), 201);
        await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
        assert.equal(state.commerceBuyerSaveAttempts, 2);
        assert.equal(state.commerceBuyerSaves, 1);

        await page.goto(origin + "/profile");
        await page.getByText("Fixture Returning Buyer", { exact: true }).waitFor();
        await editedListing.waitFor();
        const reads = state.commerceBuyerSavedReads;
        await page.reload();
        await editedListing.waitFor();
        assert.ok(state.commerceBuyerSavedReads > reads, "reload must get Saved from the buyer fixture");
        assert.equal(state.commerceBuyerSignIns, 1, "reload must use the persisted buyer session");

        const remove = page.getByRole("button", { name: `Remove ${editedTitle} from Saved`, exact: true });
        const waitRemoveReply = () => page.waitForResponse((res) =>
          res.url().startsWith(origin + "/rest/v1/product_saves?") && res.request().method() === "DELETE");
        const [removeFailure] = await Promise.all([waitRemoveReply(), remove.press("Enter")]);
        assert.equal(removeFailure.status(), 503);
        await page.getByRole("alert").filter({ hasText: "Couldn’t remove that item from Saved" }).waitFor();
        await editedListing.waitFor();
        const [removed] = await Promise.all([waitRemoveReply(), remove.press("Enter")]);
        assert.equal(removed.status(), 204);
        await editedListing.waitFor({ state: "hidden" });
        const [restored] = await Promise.all([
          waitSaveReply(), page.getByRole("button", { name: "Undo", exact: true }).press("Enter"),
        ]);
        assert.equal(restored.status(), 201);
        assert.equal(state.commerceBuyerRemoveAttempts, 2);
        assert.equal(state.commerceBuyerRemoves, 1);
        assert.equal(state.commerceBuyerUndos, 1);
        await editedListing.waitFor();
        await editedListing.press("Enter");
        await page.waitForURL(listingUrl);
        await page.getByRole("heading", { name: editedTitle, exact: true }).waitFor();
        if (captionPilot) await visibleText(caption).waitFor();
        if (photoLedPilot) assert.equal(await page.getByTestId("listing-main-price").count(), 0);
        else await visibleText("$34.50").waitFor();
        if (socialCommunityPilot) {
          assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
          assert.equal(await page.getByRole("button", { name: "Share store link", exact: true }).count(), 0);
        } else await visibleText(`External site: ${new URL(storeUrl).host}`).waitFor();
        assert.equal(await page.getByRole("button", { name: /^(Buy|Purchase|Checkout)$/i }).count(), 0);
        await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();

        if (socialCommunityPilot) {
          const creatorPage = origin + "/seller/" + commerceCreatorId;
          const clickCreator = page.getByRole("button", { name: "View creator profile", exact: true });
          const follow = page.getByRole("button", { name: "Follow creator", exact: true });
          const unfollow = page.getByRole("button", { name: "Unfollow creator", exact: true });
          const loadFollowing = page.getByRole("tab", { name: "Following feed", exact: true });
          const photo = page.getByTestId(`feed-listing-${publishedSellerListingId}`);
          const change = async (button, method, status) => {
            const [reply] = await Promise.all([
              page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/user_follows" &&
                response.request().method() === method),
              button.press("Enter"),
            ]);
            assert.equal(reply.status(), status);
          };
          if (creatorSearchCommunityPilot) {
            await page.goto(origin);
            await loadFollowing.press("Enter");
            await page.getByRole("button", { name: "Find creators", exact: true }).press("Enter");
            const discoveryUrl = origin + "/search?discovery=creators";
            await page.waitForURL(discoveryUrl);
            const creators = page.getByRole("heading", { name: "CREATORS TO FOLLOW", exact: true });
            await creators.waitFor();
            const explore = page.getByRole("heading", { name: "EXPLORE", exact: true });
            await explore.waitFor();
            assert.ok((await creators.boundingBox()).y < (await explore.boundingBox()).y);
            const creator = page.getByRole("button", { name: "Open creator Fixture Workshop Creator", exact: true });
            await creator.press("Enter");
            await page.waitForURL(creatorPage);
            const ledger = page.getByRole("button", { name: "Ledger", exact: true });
            await ledger.press("Enter");
            const ledgerPanel = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
            await ledgerPanel.waitFor();
            await page.getByRole("button", { name: "I have a suggestion", exact: true }).press("Enter");
            await page.getByRole("textbox", { name: "Your feedback", exact: true }).fill(creatorFeedbackText);
            await page.getByRole("button", { name: "Send privately", exact: true }).press("Enter");
            await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
            await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
            await ledgerPanel.waitFor({ state: "hidden" });
            assert.equal(page.url(), creatorPage);
            await page.getByRole("button", { name: "Back from creator", exact: true }).press("Enter");
            await page.waitForURL(discoveryUrl);
            await creator.and(page.locator(":focus")).waitFor();
            await creator.press("Enter");
            await page.waitForURL(creatorPage);
            const rows = (await readOperatorLedger(ledgerDb)).map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
            const report = summarizeLedger(rows, { expected: 2 });
            assert.deepEqual(report.groups, [
              { surface: "photo", kind: "blocked", count: 1 },
              { surface: "creator", kind: "suggestion", count: 1 },
            ]);
            assert.doesNotMatch(JSON.stringify(report), /workbench photos|\/seller\//);
          } else {
            await clickCreator.press("Enter");
            await page.waitForURL(creatorPage);
          }
          await visibleText("Fixture Workshop Creator").first().waitFor();
          await change(follow, "POST", 503);
          await visibleText("Couldn’t update this follow. Try again.").waitFor();
          assert.equal(state.commerceCreatorFollowing, false);
          await change(follow, "POST", 201);
          await unfollow.waitFor();
          assert.equal(state.commerceCreatorFollowWrites, 1);
          await page.goto(origin);
          await loadFollowing.press("Enter");
          await photo.waitFor();
          const followReads = state.commerceCreatorFollowReads;
          const nextPhoto = page.getByTestId(`feed-listing-${returnNextPhotoId}`);
          const otherPhoto = page.getByTestId(`feed-listing-${returnOtherPhotoId}`);
          if (creatorReturnSmoke) {
            assert.equal(await nextPhoto.count(), 0, "the next photo is not available on the first visit");
            if (creatorPublishReturnSmoke) {
              const images = [...commercePhotos.values()];
              assert.equal(images.length >= 3, true, "use distinct fixture images");
              const publishFromIndependentSession = async (spec) => {
                const authorContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
                await authorContext.route((url) => url.origin !== origin, (route) => {
                  failures.push(`Unexpected author origin: ${new URL(route.request().url()).origin}`);
                  return route.abort();
                });
                await authorContext.routeWebSocket(/.*/, (socket) => {
                  failures.push(`Unexpected author WebSocket: ${new URL(socket.url()).origin}`);
                  socket.close();
                });
                try {
                  const authorPage = await authorContext.newPage();
                  authorPage.setDefaultTimeout(12_000);
                  authorPage.on("pageerror", (error) => failures.push(error.message));
                  return await publishReturningCreatorPhoto(authorPage, { origin, password: testerPassword, ...spec });
                } catch (error) {
                  const authorPage = authorContext.pages()[0];
                  const body = await authorPage?.locator("body").innerText({ timeout: 1500 }).catch(() => "");
                  throw new Error(`Synthetic author did not publish at ${new URL(authorPage.url()).pathname}: ${body?.slice(0, 1200)}`, { cause: error });
                } finally {
                  await authorContext.close();
                }
              };
              const next = await publishFromIndependentSession({ authorId: commerceCreatorId,
                email: testerEmail, postId: returnNextPhotoId, title: returnNextPhotoTitle, caption: returnNextPhotoCaption,
                bytes: images[1], createdAt: "2026-12-20T05:40:00.000Z", retryImage: true });
              const other = await publishFromIndependentSession({ authorId: sellerId,
                email: returnOtherCreatorEmail, postId: returnOtherPhotoId, title: returnOtherPhotoTitle, caption: returnOtherPhotoCaption,
                bytes: images[2], createdAt: "2026-12-20T05:45:00.000Z" });
              assert.notEqual(next.image_url, other.image_url);
              // Let the original viewer serve only the exact photos just published in those author sessions.
              for (const [row, bytes] of [[next, images[1]], [other, images[2]]]) {
                await page.route(row.image_url, (route) => route.fulfill({ status: 200, contentType: "image/png", body: bytes }));
              }
              secondVisitPhotos = [other, next];
            } else {
              const shared = { image_url: imageUrl, brand: "", price: null, url: null, category: "home",
                caption: null, product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
                catalog_product_id: null, catalog_variant_id: null };
              secondVisitPhotos = [
                { ...shared, id: returnOtherPhotoId, title: returnOtherPhotoTitle, user_id: sellerId,
                  created_at: "2026-12-20T05:45:00.000Z" },
                { ...shared, id: returnNextPhotoId, title: returnNextPhotoTitle, user_id: commerceCreatorId,
                  created_at: "2026-12-20T05:40:00.000Z" },
              ];
            }
          }
          if (creatorPublishRefreshSmoke) {
            assert.equal(await nextPhoto.count(), 0, "the open feed remains unchanged until the viewer refreshes");
            const refresh = page.getByRole("button", { name: "Refresh Following posts", exact: true });
            const before = page.url();
            await refresh.press("Enter");
            await nextPhoto.waitFor();
            assert.equal(page.url(), before, "refresh is not navigation");
            assert.equal(await refresh.evaluate((control) => control === document.activeElement), true);
            assert.equal(await otherPhoto.count(), 0);
          }
          await page.reload();
          await loadFollowing.press("Enter");
          await photo.waitFor();
          assert.ok(state.commerceCreatorFollowReads > followReads);
          assert.equal(state.commerceBuyerSignIns, 1);
          if (creatorReturnSmoke) {
            await nextPhoto.waitFor();
            if (creatorReturnFeedCaption) {
              await nextPhoto.getByText(returnNextPhotoCaption, { exact: true }).waitFor();
              await photo.getByText(caption, { exact: true }).waitFor();
              assert.equal(await visibleText(feedbackText).count(), 0);
              assert.equal(await visibleText(creatorFeedbackText).count(), 0);
            }
            assert.equal(await otherPhoto.count(), 0, "the newer post from a different creator stays out of Following");
            assert.ok((await nextPhoto.boundingBox()).y < (await photo.boundingBox()).y, "Following puts the next post first");
            assert.equal(state.commerceBuyerSaved, true, "returning must not alter an earlier Save");
            assert.equal(state.commerceCreatorFollowWrites, 1, "returning must not follow anyone automatically");
            await nextPhoto.getByRole("button", { name: `View ${returnNextPhotoTitle}`, exact: true }).press("Enter");
            await page.waitForURL(origin + "/" + returnNextPhotoId);
            await page.getByRole("heading", { name: returnNextPhotoTitle, exact: true }).waitFor();
            if (creatorPublishReturnSmoke) {
              await visibleText(returnNextPhotoCaption).waitFor();
              await page.waitForFunction((src) => [...document.images].some((image) =>
                image.src === src && image.complete && image.naturalWidth > 1), secondVisitPhotos[1].image_url);
            }
            assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
            if (creatorSavedReturnSmoke) {
              // Discover the freshly published photo from the unfollowed creator
              // through the actual Search tab rather than entering its URL.
              assert.equal(state.additionalBuyerSaveWrites, 0);
              await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
              await page.waitForURL(origin + "/");
              await page.getByRole("tab", { name: /Search$/ }).click();
              await page.waitForURL(origin + "/search");
              const discovery = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
              await discovery.fill("Worktable");
              await page.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
              const discovered = page.getByRole("button", { name: `Open ${returnOtherPhotoTitle}`, exact: true });
              if (creatorFreshSearchSmoke) {
                await visibleText("No photos match “worktable”").waitFor();
                assert.equal(await discovered.count(), 0);
                const reads = state.catalogReads;
                showOtherCreatorInCatalog = true;
                await page.getByRole("button", { name: "Check for new photos", exact: true }).press("Enter");
                await discovered.waitFor();
                assert.ok(state.catalogReads > reads, "the photo arrives via a fresh catalog read, not remounting Search");
                assert.equal(await discovery.inputValue(), "Worktable");
                await discovery.and(page.locator(":focus")).waitFor();
              }
              await discovered.waitFor();
              const assertPhotoCard = async (card, caption = null) => {
                assert.equal(await card.getByText("Price not listed", { exact: true }).count(), 0);
                assert.equal(await card.getByText("PENCHANT", { exact: true }).count(), 0);
                const descriptions = await card.evaluate((node) => (node.getAttribute("aria-describedby") ?? "")
                  .split(" ").filter(Boolean).map((id) => document.getElementById(id)?.textContent));
                assert.deepEqual(descriptions, caption ? [caption] : []);
              };
              await assertPhotoCard(discovered, returnOtherPhotoCaption);
              await discovered.press("Enter");
              await page.waitForURL(origin + "/" + returnOtherPhotoId);
              await page.getByRole("heading", { name: returnOtherPhotoTitle, exact: true }).waitFor();
              await visibleText(returnOtherPhotoCaption).waitFor();
              await page.waitForFunction((src) => [...document.images].some((image) =>
                image.src === src && image.complete && image.naturalWidth > 1), secondVisitPhotos[0].image_url);
              assert.equal(state.additionalBuyerSaveWrites, 0);
              assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
              const [savedNewReply] = await Promise.all([waitSaveReply(), save.press("Enter")]);
              assert.equal(savedNewReply.status(), 201);
              await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
              assert.equal(state.additionalBuyerSaveWrites, 1);
              if (creatorViewingHistory) {
                const openHistory = async () => {
                  await page.getByRole("tab", { name: /Profile$/ }).click();
                  await page.getByRole("button", { name: "Recently Viewed", exact: true }).click();
                  await page.waitForURL(origin + "/recently-viewed");
                };
                const clearHistory = page.getByRole("button", { name: "Clear history", exact: true });
                const keepHistory = page.getByRole("button", { name: "Keep history", exact: true });
                const optIn = page.getByRole("button", { name: "Turn on history", exact: true });
                const historyScreen = page.getByRole("heading", { name: "Recently Viewed", exact: true }).locator("..");
                const newPhoto = historyScreen.getByRole("button", { name: `Open ${returnOtherPhotoTitle}`, exact: true });
                const existingPhoto = historyScreen.getByRole("button", { name: `Open ${returnNextPhotoTitle}`, exact: true });
                const empty = visibleText("Nothing to show yet");
                const unavailable = visibleText("Some viewed photos aren’t available.");
                const historySearch = page.getByRole("textbox", { name: "Search recently viewed photos", exact: true });
                const noHistoryMatch = visibleText("No matches in Recently Viewed");
                const clearHistorySearch = page.getByRole("button", { name: "Clear history search", exact: true });
                const exactPost = secondVisitPhotos.find((post) => post.id === returnOtherPhotoId);
                assert.ok(exactPost, "this is the post created through the ordinary Upload UI");
                const originalModeration = exactPost.product_moderation;

                await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
                await page.waitForURL(origin + "/search");
                await openHistory();
                await optIn.waitFor();
                await optIn.press("Enter");
                await empty.waitFor();
                assert.equal(await newPhoto.count(), 0, "enabling history cannot import previously opened or Saved photos");
                if (historyCaptionSearch) assert.equal(await historySearch.count(), 0, "the empty opt-in history has nothing to filter");

                async function openThroughSearch(query, title, id) {
                  await page.getByRole("button", { name: "Back from Recently Viewed", exact: true }).press("Enter");
                  await page.getByRole("tab", { name: /Search$/ }).click();
                  await page.waitForURL(origin + "/search");
                  await discovery.fill(query);
                  const photoFilter = page.getByRole("button", { name: "Filter results to photos", exact: true });
                  if (await photoFilter.getAttribute("aria-pressed") !== "true") await photoFilter.press("Enter");
                  const searchScreen = page.getByRole("heading", { name: "SEARCH & DISCOVER", exact: true }).locator("../..");
                  await searchScreen.getByRole("button", { name: `Open ${title}`, exact: true }).press("Enter");
                  await page.waitForURL(origin + "/" + id);
                  await page.getByRole("heading", { name: title, exact: true }).waitFor();
                  await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
                  await page.waitForURL(origin + "/search");
                  await openHistory();
                }

                await openThroughSearch(returnNextPhotoTitle, returnNextPhotoTitle, returnNextPhotoId);
                await existingPhoto.waitFor();
                assert.equal(await newPhoto.count(), 0, "searching or listing a card does not add it to history");
                await openThroughSearch("Worktable", returnOtherPhotoTitle, returnOtherPhotoId);
                await newPhoto.waitFor();
                await page.reload();
                await newPhoto.waitFor();
                await existingPhoto.waitFor();
                const viewedRows = historyScreen.getByRole("button", { name: /^Open Fixture (Another Creator|Workshop Clamp)/ });
                assert.equal(await viewedRows.first().getAttribute("aria-label"), `Open ${returnOtherPhotoTitle}`,
                  "the most recently opened photo is first in history");
                if (historyCaptionSearch) {
                  const readsBeforeLocalSearch = state.catalogReads;
                  const searchesSent = [];
                  const onHistoryRequest = (request) => {
                    if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return;
                    const event = request.postDataJSON();
                    if (event.event_type === "search_query") searchesSent.push(event);
                  };
                  page.on("request", onHistoryRequest);
                  await historySearch.fill("WÍNDOW");
                  await newPhoto.getByText(/beside the window\./).waitFor();
                  assert.equal(await existingPhoto.count(), 0);
                  const preview = await newPhoto.evaluate((node) =>
                    (node.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
                      .map((id) => document.getElementById(id)?.textContent));
                  assert.equal(preview.length, 1);
                  assert.match(preview[0] ?? "", /beside the window\./);
                  await historySearch.fill("quasarzz");
                  await noHistoryMatch.waitFor();
                  await clearHistorySearch.press("Enter");
                  await historySearch.and(page.locator(":focus")).waitFor();
                  assert.equal(await historySearch.inputValue(), "");
                  await existingPhoto.waitFor();
                  await historySearch.fill("window");
                  await newPhoto.waitFor();
                  assert.equal(state.catalogReads, readsBeforeLocalSearch, "history search uses the current local view");
                  assert.deepEqual(searchesSent, [], "the device history input is not a search event");
                  page.off("request", onHistoryRequest);
                }
                await newPhoto.press("Enter");
                await page.waitForURL(origin + "/" + returnOtherPhotoId);
                await visibleText(returnOtherPhotoCaption).waitFor();
                await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
                await page.waitForURL(origin + "/recently-viewed");
                await newPhoto.and(page.locator(":focus")).waitFor();
                if (historyCaptionSearch) {
                  assert.equal(await historySearch.inputValue(), "window");
                  assert.equal(await existingPhoto.count(), 0);
                }

                exactPost.product_moderation = { ...originalModeration, status: "hidden", is_hidden: true };
                if (historyCaptionSearch) {
                  const reads = state.catalogReads;
                  const refreshHistory = page.getByRole("button", { name: "Check photo availability", exact: true });
                  await refreshHistory.press("Enter");
                  await unavailable.waitFor();
                  await refreshHistory.and(page.locator(":focus")).waitFor();
                  assert.equal(await historySearch.inputValue(), "window");
                  assert.ok(state.catalogReads > reads, "checking availability must not depend on reloading the route");
                } else {
                  await page.reload();
                  await unavailable.waitFor();
                  await existingPhoto.waitFor();
                }
                assert.equal(await newPhoto.count(), 0);
                assert.equal(await historyScreen.getByText(returnOtherPhotoCaption, { exact: true }).count(), 0);
                assert.equal(state.additionalBuyerSaved, true);
                if (historyCaptionSearch) {
                  await historySearch.fill("window");
                  await noHistoryMatch.waitFor();
                  assert.equal(await newPhoto.count(), 0, "the hidden photo’s caption cannot be used to find it");
                  await clearHistorySearch.press("Enter");
                  await existingPhoto.waitFor();
                }
                await clearHistory.press("Enter");
                await keepHistory.press("Enter");
                await existingPhoto.waitFor();
                await clearHistory.press("Enter");
                await page.getByRole("button", { name: "Confirm clear history", exact: true }).press("Enter");
                await visibleText("History cleared on this device.").waitFor();
                await empty.waitFor();
                exactPost.product_moderation = originalModeration;
                await page.reload();
                await empty.waitFor();
                assert.equal(await newPhoto.count(), 0);
                assert.equal(await existingPhoto.count(), 0);
                await page.getByRole("button", { name: "Back from Recently Viewed", exact: true }).press("Enter");
                await page.waitForURL(origin + "/profile");
                await page.getByRole("button", { name: `Remove ${returnOtherPhotoTitle} from Saved`, exact: true }).waitFor();
                await editedListing.waitFor();
                assert.equal(await page.getByRole("button", { name: `Remove ${returnNextPhotoTitle} from Saved`, exact: true }).count(),
                  0, "history does not save viewed photos");
                assert.equal(state.commerceBuyerSaves, 1);
                assert.equal(state.additionalBuyerSaved, true);
                assert.equal(state.additionalBuyerSaveWrites, 1);
                assert.equal(state.additionalBuyerRemoveWrites, 0);
                assert.equal(state.commerceBuyerShopClicks, 0);
                assert.deepEqual(failures, []);
                return;
              }
              const beforeSavedReads = state.commerceBuyerSavedReads;
              state.failBuyerSavedReads = true;
              await page.goto(origin + "/profile");
              const unavailable = page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." });
              await unavailable.waitFor();
              assert.equal(await visibleText("No saved photos yet").count(), 0);
              assert.equal(await page.getByLabel("0 saved photos", { exact: true }).count(), 0);
              assert.ok(state.commerceBuyerSavedReads > beforeSavedReads);
              const readsAtFailure = state.catalogReads;
              state.failBuyerSavedReads = false;
              await page.getByRole("button", { name: "Retry Saved", exact: true }).press("Enter");
              const savedNew = page.getByRole("button", { name: `Open ${returnOtherPhotoTitle}`, exact: true });
              const unsavedNew = page.getByRole("button", { name: `Open ${returnNextPhotoTitle}`, exact: true });
              const filterSaved = page.getByPlaceholder("Search Saved", { exact: true });
              await savedNew.waitFor();
              await assertPhotoCard(savedNew);
              await editedListing.waitFor();
              assert.equal(await unsavedNew.count(), 0, "opening a photo in Following is not saving it");
              assert.equal(await filterSaved.evaluate((field) => field === document.activeElement), true);
              assert.equal(state.catalogReads, readsAtFailure, "retry only the Saved read");
              await filterSaved.fill("Worktable");
              await savedNew.waitFor();
              assert.equal(await editedListing.count(), 0, "Saved search filters the collection, not the public catalog");
              const [removedNewReply] = await Promise.all([
                waitRemoveReply(), page.getByRole("button", { name: `Remove ${returnOtherPhotoTitle} from Saved`, exact: true }).press("Enter"),
              ]);
              assert.equal(removedNewReply.status(), 204);
              await visibleText("Removed from Saved.").waitFor();
              await visibleText("No matches in Saved").waitFor();
              assert.equal(await filterSaved.inputValue(), "Worktable");
              assert.equal(state.commerceBuyerSaved, true);
              assert.equal(state.additionalBuyerRemoveWrites, 1);
              const [restoredNewReply] = await Promise.all([
                waitSaveReply(), page.getByRole("button", { name: "Undo", exact: true }).press("Enter"),
              ]);
              assert.equal(restoredNewReply.status(), 201);
              await savedNew.waitFor();
              await page.reload();
              await savedNew.waitFor();
              await assertPhotoCard(savedNew);
              await editedListing.waitFor();
              assert.equal(await unsavedNew.count(), 0);
              if (process.env.PENCHANT_SMOKE_JOINED_CREATOR_LIBRARY === "1") {
                const exactPost = secondVisitPhotos.find((post) => post.id === returnOtherPhotoId);
                const beforeVisibility = exactPost.product_moderation;
                exactPost.product_moderation = { ...beforeVisibility, status: "hidden", is_hidden: true };
                await page.reload();
                await visibleText("Some saved photos aren’t available.").waitFor();
                await editedListing.waitFor();
                assert.equal(await savedNew.count(), 0);
                assert.equal(state.additionalBuyerSaved, true, "visibility changed, not the viewer’s bookmark");
                exactPost.product_moderation = beforeVisibility;
                await page.reload();
                await savedNew.waitFor();
                await editedListing.waitFor();
                assert.equal(await visibleText("Some saved photos aren’t available.").count(), 0);
              }
              assert.equal(state.commerceBuyerSignIns, 1);
              assert.equal(state.commerceBuyerSaves, 1);
              assert.equal(state.additionalBuyerSaveWrites, 2, "Save and Undo each intentionally write once");
              assert.equal(state.commerceBuyerShopClicks, 0);
              assert.equal(state.commerceCreatorFollowWrites, 1);
              if (creatorFreshSearchSmoke) {
                await page.goto(origin);
                await loadFollowing.press("Enter");
                await nextPhoto.waitFor();
                assert.equal(await otherPhoto.count(), 0, "the new Search result remains outside Following");
              }
              assert.deepEqual(failures, []);
              return;
            }
            // Independently verify the other creator's photo is available and
            // not an absent/hidden fixture mistaken for a Following exclusion.
            await page.goto(origin + "/" + returnOtherPhotoId);
            await page.getByRole("heading", { name: returnOtherPhotoTitle, exact: true }).waitFor();
            if (creatorPublishReturnSmoke) {
              await visibleText(returnOtherPhotoCaption).waitFor();
              await page.waitForFunction((src) => [...document.images].some((image) =>
                image.src === src && image.complete && image.naturalWidth > 1), secondVisitPhotos[0].image_url);
            }
            await page.goto(origin);
            await loadFollowing.press("Enter");
            await nextPhoto.waitFor();
            assert.equal(await otherPhoto.count(), 0);
          }
          await photo.getByRole("button", { name: `View ${editedTitle}`, exact: true }).press("Enter");
          await page.waitForURL(listingUrl);
          if (creatorSearchCommunityPilot) {
            await visibleText(caption).waitFor();
            assert.equal(await visibleText(feedbackText).count(), 0, "private feedback never becomes a public caption");
            assert.equal(await visibleText(creatorFeedbackText).count(), 0, "creator feedback is not displayed on the photo");
          }
          if (communitySafetyPilot) {
            await page.getByRole("button", { name: "Report", exact: true }).press("Enter");
            await page.getByRole("heading", { name: "Report product", exact: true }).waitFor();
            await page.getByRole("radio", { name: "Spam", exact: true }).click();
            await page.getByRole("textbox", { name: "Add details (optional)", exact: true }).fill(fixtureReportDetails);
            const submit = page.getByRole("button", { name: "Submit", exact: true });
            const waitWrite = () => page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/product_reports" &&
              response.request().method() === "POST");
            state.failNextReport = true;
            const [failed] = await Promise.all([waitWrite(), submit.click()]);
            assert.equal(failed.status(), 503);
            await page.getByRole("alert").filter({ hasText: "We couldn't submit your report" }).waitFor();
            assert.equal(state.reportWrites, 0);
            const [accepted] = await Promise.all([waitWrite(), submit.click()]);
            assert.equal(accepted.status(), 201);
            await visibleText("Report submitted").waitFor();
            await page.getByRole("button", { name: "Done", exact: true }).click();
            assert.equal(state.reportWrites, 1);
            const expectedFeedback = creatorSearchCommunityPilot ? 2 : 1;
            assert.equal((await readOperatorLedger(ledgerDb)).length, expectedFeedback, "post moderation and private feedback stay separate");

            await clickCreator.press("Enter");
            await page.waitForURL(creatorPage);
            const newPost = page.getByRole("button", { name: `Open ${editedTitle}`, exact: true });
            await newPost.waitFor();
            await page.getByRole("button", { name: "Block creator", exact: true }).press("Enter");
            await visibleText("Creator blocked. Their posts are hidden for you.").waitFor();
            await newPost.waitFor({ state: "hidden" });
            assert.equal(state.blockWrites, 1);
            const reads = state.blockReads;
            await page.goto(origin);
            await loadFollowing.press("Enter");
            await visibleText("No posts from the creators you follow").waitFor();
            assert.equal(await photo.count(), 0);
            assert.ok(state.blockReads > reads, "block must load again after navigating fresh");
            await page.goto(listingUrl);
            await visibleText("Photo unavailable").waitFor();
            if (creatorReturnSmoke) {
              await page.goto(origin + "/" + returnNextPhotoId);
              await visibleText("Photo unavailable").waitFor();
              assert.equal(await visibleText(returnNextPhotoCaption).count(), 0);
              await page.goto(origin + "/" + returnOtherPhotoId);
              await page.getByRole("heading", { name: returnOtherPhotoTitle, exact: true }).waitFor();
            }
            await page.goto(origin + "/profile");
            await visibleText("Blocked creators").waitFor();
            assert.equal(await newPost.count(), 0);
            await page.getByRole("button", { name: "Manage block for Fixture Workshop Creator", exact: true }).click();
            await page.getByRole("button", { name: "Unblock creator", exact: true }).click();
            await newPost.waitFor();
            assert.equal(state.unblockWrites, 1);
            assert.equal(state.commerceBuyerSaved, true, "block/unblock must not remove a Saved record");
            assert.equal(state.commerceBuyerShopClicks, 0);
            if (creatorReturnSmoke) {
              await page.goto(origin);
              await loadFollowing.press("Enter");
              await page.getByTestId(`feed-listing-${returnNextPhotoId}`).waitFor();
              await photo.waitFor();
              assert.equal(await page.getByTestId(`feed-listing-${returnOtherPhotoId}`).count(), 0);
              assert.equal(state.commerceCreatorFollowWrites, 1, "unblocking is not another follow");
              assert.equal((await readOperatorLedger(ledgerDb)).length, expectedFeedback);
            }
            return;
          }
          await clickCreator.press("Enter");
          await page.waitForURL(creatorPage);
          await change(unfollow, "DELETE", 204);
          await follow.waitFor();
          await page.goto(origin);
          await loadFollowing.press("Enter");
          await visibleText("You're not following anyone yet").waitFor();
          assert.equal(await photo.count(), 0);
          await page.goto(listingUrl);
          await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
          assert.equal(state.commerceCreatorUnfollowWrites, 1);
          assert.equal(state.commerceBuyerShopClicks, 0, "the full social loop needs no external store");
          assert.equal(state.saveWrites, 0, "buyer actions must not mutate the creator");
          return;
        }

        const store = (url) => url.href === storeUrl;
        await page.context().route(store, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<title>Buyer Fixture Store</title>" }));
        try {
          const [tab, event] = await Promise.all([
            page.waitForEvent("popup"),
            page.waitForResponse((reply) => reply.url() === origin + "/rest/v1/user_events" &&
              reply.request().method() === "POST" && reply.request().postDataJSON()?.event_type === "shop_click"),
            page.getByRole("button", { name: "Open Link", exact: true }).press("Enter"),
          ]);
          try {
            await tab.waitForURL(storeUrl, { waitUntil: "load" });
            assert.equal(await tab.title(), "Buyer Fixture Store");
            assert.equal(event.status(), 201);
          } finally {
            await tab.close();
          }
        } finally {
          await page.context().unroute(store);
        }
        assert.equal(state.commerceBuyerShopClicks, 1);
        assert.equal(state.saveWrites, 0, "seller's Saved collection must not be changed");
      } : null;
      const exercisePublishedShare = shareNewCreatorPhoto ? async ({ post, photoBytes }) => {
        assert.ok(post.caption);
        assert.equal(post.url, null);
        assert.equal(post.product_moderation.status, "approved");
        await page.evaluate(() => {
          Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
          Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
            async writeText(text) { window.fixtureCopiedNewPhoto = text; },
          } });
        });
        const check = (url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
          url.searchParams.get("id") === `eq.${post.id}` && url.searchParams.get("select")?.startsWith("id,user_id,image_url");
        let checks = 0;
        const handler = (route) => {
          assert.equal(route.request().method(), "GET");
          assert.equal(route.request().headers().authorization, "Bearer offline-test-only");
          assert.equal(route.request().headers().apikey, "offline-test-only");
          checks++;
          return route.fallback();
        };
        await page.route(check, handler);
        let copied;
        try {
          await page.getByRole("button", { name: "Share post", exact: true }).press("Enter");
          await page.getByRole("button", { name: "Copy or share post link", exact: true }).press("Enter");
          await visibleText("PENCHANT post link copied.").waitFor();
          copied = await page.evaluate(() => window.fixtureCopiedNewPhoto);
          assert.equal(copied, "https://penchant-share-test.example.invalid/" + post.id);
          assert.equal(checks, 1);
          assert.equal(await page.getByRole("button", { name: "Share store link", exact: true }).count(), 0);
        } finally {
          await page.unroute(check, handler);
        }

        const guest = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 } });
        await guest.route((url) => url.origin !== origin, (route) => {
          failures.push(`Unexpected shared-photo origin: ${new URL(route.request().url()).origin}`);
          return route.abort();
        });
        await guest.routeWebSocket(/.*/, (socket) => {
          failures.push(`Unexpected shared-photo WebSocket: ${new URL(socket.url()).origin}`);
          socket.close();
        });
        const guestPage = await guest.newPage();
        guestPage.setDefaultTimeout(12_000);
        guestPage.on("pageerror", (error) => failures.push(error.message));
        try {
          await guestPage.route(post.image_url, (route) => route.fulfill({ status: 200, contentType: "image/png", body: photoBytes }));
          await guestPage.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
            const query = new URL(route.request().url()).searchParams;
            assert.equal(route.request().method(), "GET");
            assert.equal(route.request().headers().authorization, "Bearer offline-test-only");
            const requested = query.get("id");
            return route.fulfill({ status: 200, json: !requested || requested === `eq.${post.id}` ? [post] : [] });
          });
          await guestPage.goto(origin + new URL(copied).pathname);
          await guestPage.getByRole("heading", { name: post.title, exact: true }).waitFor();
          await guestPage.getByText(post.caption, { exact: true }).waitFor();
          await guestPage.waitForFunction((imageUrl) => [...document.images].some((image) =>
            image.src === imageUrl && image.complete && image.naturalWidth === 320), post.image_url);
          assert.equal(await guestPage.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
          assert.equal(await guestPage.getByRole("button", { name: "Edit Post", exact: true }).count(), 0);
          assert.equal(state.shopClicks, 0);
          assert.equal(state.saveWrites, 0);
        } finally {
          await guest.close();
        }
      } : null;
      const exerciseStudioLedger = studioPrivateFeedback ? async ({ titleInput, captionInput, brandInput, priceInput, storeLink, moreDetails, publish }) => {
        const studioDb = await openFeedbackLedgerFixture();
        const ledger = page.getByRole("button", { name: studioFeedbackAfterPhotoRejection
          ? "Report upload problem privately" : "Ledger", exact: true });
        const heading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
        const feedback = page.getByRole("textbox", { name: "Your feedback", exact: true });
        const send = page.getByRole("button", { name: "Send privately", exact: true });
        const comment = studioFeedbackAfterPhotoRejection ? "My photo upload failed and I wasn’t sure how to recover."
          : "I needed a clearer way to pick a photo from my library.";
        const fields = [titleInput, captionInput, brandInput, priceInput, storeLink];
        const initial = await Promise.all(fields.map((field) => field.inputValue()));
        const route = (url) => url.origin === origin && ["/rest/v1/rpc/new_ledger_request_id", "/rest/v1/rpc/accept_ledger_feedback"].includes(url.pathname);
        let minted;
        let mintAttempts = 0;
        let writes = 0;
        const fixtureCreator = commerceCreatorId;
        const handler = async (requestRoute) => {
          const request = requestRoute.request();
          assert.equal(request.method(), "POST");
          assert.match(request.headers().authorization ?? "", /local-fixture-not-a-signature/);
          if (new URL(request.url()).pathname.endsWith("new_ledger_request_id")) {
            mintAttempts++;
            const { rows } = await asLedgerViewer(studioDb, fixtureCreator, "select public.new_ledger_request_id() as id");
            minted = rows[0].id;
            return requestRoute.fulfill({ status: 200, json: minted });
          }
          const payload = request.postDataJSON();
          assert.deepEqual(payload, { p_request_id: minted, p_surface: "post", p_kind: "blocked", p_body: comment });
          const { rows } = await asLedgerViewer(studioDb, fixtureCreator,
            "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted", [minted, "post", "blocked", comment]);
          assert.equal(rows[0].accepted, true);
          writes++;
          return requestRoute.fulfill(writes === 1 ? { status: 503, json: { message: "Fixture response unavailable" } }
            : { status: 200, json: true });
        };
        await page.route(route, handler);
        try {
          await brandInput.fill("Private Studio fixture brand");
          await priceInput.fill("28.50");
          await storeLink.fill("https://fixture-private.example.invalid/source");
          const draft = await Promise.all(fields.map((field) => field.inputValue()));
          const before = page.url();
          await ledger.press("Enter");
          await heading.waitFor();
          await visibleText("Feedback about: Posting and editing").waitFor();
          assert.equal(await feedback.inputValue(), "", "the upload draft is not copied into the feedback form");
          assert.equal(mintAttempts, 0, "opening feedback makes no request");
          assert.equal(writes, 0);
          await page.getByRole("button", { name: "I got stuck", exact: true }).press("Enter");
          await feedback.fill(comment);
          await send.press("Enter");
          await page.getByRole("alert").filter({ hasText: "Your text is still here" }).waitFor();
          assert.equal(await feedback.inputValue(), comment);
          await page.getByRole("button", { name: "Retry sending privately", exact: true }).press("Enter");
          await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
          await page.getByRole("button", { name: "Close", exact: true }).press("Enter");
          await heading.waitFor({ state: "hidden" });
          await ledger.and(page.locator(":focus")).waitFor();
          assert.equal(page.url(), before);
          assert.equal(await moreDetails.getAttribute("aria-expanded"), "true");
          assert.deepEqual(await Promise.all(fields.map((field) => field.inputValue())), draft);
          await visibleText("Photo Ready").waitFor();
          assert.equal(await visibleText(comment).count(), 0);
          assert.equal(mintAttempts, 1);
          assert.equal(writes, 2);
          const rows = await readOperatorLedger(studioDb);
          assert.equal(rows.length, 1);
          const summary = summarizeLedger(rows.map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() })), { expected: 1 });
          assert.deepEqual(summary.groups, [{ surface: "post", kind: "blocked", count: 1 }]);
          assert.doesNotMatch(JSON.stringify(summary), /clearer way|wasn’t sure|Private Studio|fixture-private/);
          await publish.waitFor();
          await brandInput.fill(initial[2]);
          await priceInput.fill(initial[3]);
          await storeLink.fill(initial[4]);
        } finally {
          await page.unroute(route, handler);
          await studioDb.close();
        }
      } : null;
      let captionViewer;
      let reviewSnapshot;
      let failCaptionRefresh = false;
      const oldCaptionWord = "workholding";
      const newCaptionWord = "crosscut";
      const captionViewPath = captionEditCollection ? "/category/home" : "/search";
      const savedCaptionSearch = () => captionViewer.getByRole("textbox", { name: "Search saved photos", exact: true });
      const captionSearchBox = () => captionViewer.getByRole("textbox", {
        name: captionEditCollection ? "Search in Home" : "Search photos, creators, categories, and brands",
        exact: true,
      });
      const beforeEditing = captionEditContinuity ? async ({ post, photoBytes }) => {
        const viewerContext = await browser.newContext({ viewport: { width: 375, height: 680 }, serviceWorkers: "block" });
        testContext.after(() => viewerContext.close());
        await viewerContext.route((url) => url.origin !== origin, (route) => {
          if (new URL(route.request().url()).origin === "https://images.unsplash.com" &&
              route.request().resourceType() === "image") {
            return route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng });
          }
          failures.push("Unexpected external request in caption viewer");
          return route.abort();
        });
        captionViewer = await viewerContext.newPage();
        reviewSnapshot = { ...post, product_moderation: { status: "approved", is_hidden: false, is_blurred: false } };
        await captionViewer.route(post.image_url, (route) =>
          route.fulfill({ status: 200, contentType: "image/png", body: photoBytes }));
        await captionViewer.route((url) => url.origin === origin && url.pathname === "/rest/v1/products",
          (route) => {
            assert.equal(route.request().method(), "GET");
            if (failCaptionRefresh) return route.fulfill({ status: 503, json: { message: "Synthetic caption refresh interrupted" } });
            return route.fulfill({ status: 200, json: [reviewSnapshot] });
          });
        await captionViewer.goto(origin + "/sign-in");
        await captionViewer.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await captionViewer.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await captionViewer.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await captionViewer.waitForURL(origin + "/");
        if (captionEditCollection) await captionViewer.goto(origin + captionViewPath);
        else await captionViewer.getByRole("tab", { name: /Search$/ }).press("Enter");
        await captionViewer.waitForURL(origin + captionViewPath);
        const search = captionSearchBox();
        await search.fill(oldCaptionWord);
        if (!captionEditCollection) {
          await captionViewer.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
        }
        await captionViewer.getByRole("button", { name: `Open ${post.title}`, exact: true }).press("Enter");
        await captionViewer.waitForURL(origin + "/" + post.id);
        await captionViewer.getByText(post.caption, { exact: true }).filter({ visible: true }).waitFor();
        await captionViewer.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth === 320), post.image_url);
        const action = captionViewer.getByRole("button", { name: "Save product", exact: true });
        const savedResponse = () => captionViewer.waitForResponse((reply) =>
          new URL(reply.url()).pathname === "/rest/v1/product_saves" && reply.request().method() === "POST");
        const [failed] = await Promise.all([savedResponse(), action.press("Enter")]);
        assert.equal(failed.status(), 503);
        await captionViewer.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).waitFor();
        const [saved] = await Promise.all([savedResponse(), action.press("Enter")]);
        assert.equal(saved.status(), 201);
        await captionViewer.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
        await captionViewer.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
        await captionViewer.waitForURL(origin + captionViewPath);
        assert.equal(await search.inputValue(), oldCaptionWord);
        if (captionEditSavedRefresh) {
          await captionViewer.goto(origin + "/profile");
          await savedCaptionSearch().fill(oldCaptionWord);
          await captionViewer.getByRole("button", { name: `Open ${post.title}`, exact: true })
            .getByText(new RegExp(oldCaptionWord)).waitFor();
        }
      } : null;
      const afterEditing = captionEditContinuity ? async ({ post }) => {
        const previous = reviewSnapshot;
        assert.equal(post.id, previous.id);
        assert.equal(post.image_url, previous.image_url);
        assert.equal(post.title, previous.title, "only the story changes");
        assert.equal(post.url, null);
        assert.equal(post.price, null);
        assert.equal(post.brand, "");
        reviewSnapshot = { ...post, product_moderation: previous.product_moderation };
        const tile = captionViewer.getByRole("button", { name: `Open ${post.title}`, exact: true });
        await tile.waitFor();
        const search = captionEditSavedRefresh ? savedCaptionSearch() : captionSearchBox();
        const photoFilter = captionViewer.getByRole("button", { name: "Filter results to photos", exact: true });
        const before = await captionViewer.evaluate(() => performance.timeOrigin);
        const noMatch = captionViewer.getByText(captionEditSavedRefresh ? "No matches in Saved" :
          captionEditCollection ? "No posts match these filters" : `No photos match “${oldCaptionWord}”`, { exact: true });
        failCaptionRefresh = true;
        const controls = (name) => captionViewer.getByRole("button", { name, exact: true });
        await controls(captionEditSavedRefresh ? "Refresh Saved photos" : captionEditCollection ? "Refresh photos" : "Refresh photo results").press("Enter");
        await captionViewer.getByRole("alert").filter({ hasText: captionEditSavedRefresh ? "Couldn’t load Saved right now." :
          captionEditCollection ? "Couldn’t load products right now." : "Couldn’t load photos and brands right now." }).waitFor();
        const retry = controls(captionEditSavedRefresh ? "Retry Saved" : captionEditCollection ? "Retry products" : "Retry photo search");
        await retry.and(captionViewer.locator(":focus")).waitFor();
        assert.equal(await noMatch.count(), 0, "a failed refresh is not proof the old caption disappeared");
        assert.equal(await search.inputValue(), oldCaptionWord);
        if (!captionEditCollection && !captionEditSavedRefresh) assert.equal(await photoFilter.getAttribute("aria-pressed"), "true");
        failCaptionRefresh = false;
        await retry.press("Enter");
        await noMatch.waitFor();
        assert.equal(await tile.count(), 0);
        assert.equal(await search.inputValue(), oldCaptionWord);
        await (captionEditCollection ? controls("Check for category photos") : search)
          .and(captionViewer.locator(":focus")).waitFor();
        if (!captionEditCollection && !captionEditSavedRefresh) assert.equal(await photoFilter.getAttribute("aria-pressed"), "true");
        assert.equal(await captionViewer.evaluate(() => performance.timeOrigin), before);
        await search.fill(newCaptionWord);
        if (captionEditSavedRefresh) {
          const manual = controls("Refresh Saved photos");
          await tile.getByText(new RegExp(newCaptionWord)).waitFor();
          await manual.press("Enter");
          await tile.getByText(new RegExp(newCaptionWord)).waitFor();
          await manual.and(captionViewer.locator(":focus")).waitFor();
          assert.equal(await search.inputValue(), newCaptionWord);
        }
        await tile.press("Enter");
        await captionViewer.waitForURL(origin + "/" + post.id);
        await captionViewer.getByText(post.caption, { exact: true }).filter({ visible: true }).waitFor();
        assert.equal(await captionViewer.getByText(previous.caption, { exact: true }).filter({ visible: true }).count(), 0);
        await captionViewer.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
        assert.equal(await captionViewer.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
        await captionViewer.goto(origin + "/profile");
        await tile.waitFor();
        await captionViewer.reload();
        await tile.waitFor();
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 2);
        assert.equal(state.commerceBuyerSaves, 1);
        assert.equal(state.commerceBuyerShopClicks, 0);
      } : null;
      await exerciseSellerListing({ page, origin, holdReceiptCatalog: true, omitInitialStoreLink: true,
        keepUnlinked: socialCommunityPilot || captionEditContinuity, omitBrand: commerceJourney,
        checkGuestListing: !captionEditContinuity, exerciseBuyer: captionEditContinuity ? null : exerciseBuyer,
        exercisePublishedShare, exerciseStudioLedger, ledgerAfterPhotoRejection: studioFeedbackAfterPhotoRejection,
        beforeEditing, afterEditing,
        extraPublishedPhotos: creatorReturnSmoke ? () => secondVisitPhotos.filter((post) =>
          showOtherCreatorInCatalog || post.id !== returnOtherPhotoId) : undefined,
        ...(photoLedPilot ? { omitPrice: true, category: "home", photoBytes: [...commercePhotos.values()][0],
          postTitle: "Workshop Task Light", revisedTitle: captionEditContinuity ? "Workshop Task Light" : "Workshop Task Light Above the Bench",
          ...(captionPilot ? {
            firstCaption: captionEditContinuity ? `Good light on the ${oldCaptionWord} fixture.` : "This light keeps shadows off the vise.",
            revisedCaption: captionEditContinuity ? `Moved beside the ${newCaptionWord} station.` : "Mounted it behind the bench so I can see both jaws.",
          } : {}),
        } : {}),
      });
      assert.equal(state.signIns, creatorPublishReturnSmoke ? 2 : 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (process.env.PENCHANT_SMOKE_STUDIO_LOCAL_PHOTO_READ_DEADLINE === "1") {
      await signInFromProfile();
      await exerciseStudioLocalPhotoReadDeadline(page, origin);
      assert.equal(state.signIns, 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (process.env.PENCHANT_SMOKE_STUDIO_REPICK_AFTER_FAILURE === "1") {
      await signInFromProfile();
      await exerciseStudioPhotoReplacementAfterFailure(page, origin);
      assert.deepEqual(failures, []);
      return;
    }
    if (process.env.PENCHANT_SMOKE_STUDIO_PHOTO_STORAGE_DEADLINE === "1") {
      await signInFromProfile();
      const storageSwitch = studioStorageAccountSwitch;
      const signInAsOther = storageSwitch ? async () => {
        const authTab = await context.newPage();
        try {
          await authTab.goto(origin + "/profile");
          await authTab.getByText(testerEmail, { exact: true }).waitFor();
          await authTab.getByText("Sign Out", { exact: true }).click();
          await visibleText("Sign in to share something you own.").waitFor();
          await authTab.getByRole("button", { name: "Sign In", exact: true }).click();
          await authTab.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
          await authTab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await authTab.getByRole("button", { name: "Sign in", exact: true }).click();
          await authTab.getByText(commerceBuyerEmail, { exact: true }).waitFor();
        } finally {
          await authTab.close();
        }
      } : null;
      await exerciseStudioPhotoStorageDeadline(page, origin, {
        switchOwner: signInAsOther, rejectOldStorage: storageSwitch === "reject",
      });
      assert.equal(state.signIns, 1);
      if (storageSwitch) assert.equal(state.commerceBuyerSignIns, 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (process.env.PENCHANT_SMOKE_STUDIO_PUBLISH_RECEIPT_DEADLINE === "1") {
      await signInFromProfile();
      await exerciseStudioPublishReceiptDeadline(page, origin, { fullLoop: process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_LOOP === "1", touch: process.env.PENCHANT_SMOKE_STUDIO_TOUCH_RECEIPT === "1", readTrouble: process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_READ_TROUBLE === "1", startAnother: process.env.PENCHANT_SMOKE_STUDIO_FRESH_DRAFT_AFTER_RECEIPT === "1", focusRecovery: process.env.PENCHANT_SMOKE_STUDIO_RECEIPT_FOCUS === "1", backupVariant: process.env.PENCHANT_SMOKE_STUDIO_RECOVERED_CAPTION_BACKUP || null, returningViewer: studioReceiptReturningViewer, restartReview: studioReceiptRestartReview, freshReview: studioReceiptFreshReview, reminderLedger: studioReminderLedger, touchReviewPrompt: process.env.PENCHANT_SMOKE_STUDIO_TOUCH_REVIEW_PROMPT === "1", restartDuringWrite: studioRestartDuringWrite, partialTag: process.env.PENCHANT_SMOKE_STUDIO_RESTART_PARTIAL_TAG === "1", taggedViewerAfterRestart: studioPartialTagReturningViewer });
      assert.equal(state.signIns, studioReceiptRestartReview ? 2 : 1);
      if (studioReceiptRestartReview) {
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 0);
        assert.equal(state.commerceBuyerShopClicks, 0);
      }
      assert.equal(state.saveWrites + state.followWrites + state.shopClicks, 0);
      if (studioPartialTagReturningViewer) {
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 2);
        assert.equal(state.commerceBuyerSaves, 1);
        assert.equal(state.commerceBuyerShopClicks, 1, "one mock outbound attempt, not a verified retailer visit");
      }
      if (studioReceiptReturningViewer) {
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 2);
        assert.equal(state.commerceBuyerSaves, 1);
        assert.equal(state.commerceBuyerShopClicks, 1, "only an attempted outbound open was recorded");
      }
      assert.deepEqual(failures, []);
      return;
    }

    if (categoryPhotoWall && !collectFilteredCategory) {
      await page.setViewportSize({ width: 360, height: 600 });
      const photoPath = "/isolated-category-wall.png";
      await page.route((url) => url.origin === origin && url.pathname === photoPath, (route) =>
        route.fulfill({ status: 200, contentType: "image/png", body: png }));
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
          !url.searchParams.has("id"), async (route) => {
        const response = await route.fetch();
        const data = await response.json();
        const first = Array.isArray(data) && data.find((row) => row.id === productId);
        if (!first) return route.fulfill({ response, json: data });
        const fixtureRows = Array.from({ length: 12 }, (_, i) => ({
          ...first, id: "63000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
          title: "Fixture wall frame " + i, created_at: "2025-06-01T12:00:00Z",
          image_url: i === 9 ? null : origin + photoPath,
          product_moderation: i === 10 ? { status: "pending" } : i === 11 ? { status: "blurred", is_blurred: true } : null,
        }));
        return route.fulfill({ response, json: [
          ...data.map((row) => ({ ...row, image_url: origin + photoPath, product_moderation: null })), ...fixtureRows,
        ] });
      });
      let anonymousCatalogReads;
      if (appAccountGateSmoke && feedWordmarkScroll) {
        await page.goto(origin);
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(await page.getByRole("tab").count(), 0);
        assert.equal(state.catalogReads, 0);
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await page.waitForURL(origin + "/");
        await page.getByTestId("feed-pinned-wordmark").getByRole("heading", { name: "PENCHANT", exact: true }).waitFor();
        await page.getByRole("button", { name: /^View details for / }).first().waitFor();
        await page.getByRole("button", { name: "Explore categories", exact: true }).click();
        await page.waitForURL(origin + "/categories");
        await page.getByRole("button", { name: "Browse all photos", exact: true }).press("Enter");
        await page.waitForURL(origin + "/category/all");
      } else {
        await signInFromProfile();
        await page.goto(origin + "/category/all");
      }
      const chip = page.getByRole("button", { name: "Filter by brand " + sellerName, exact: true });
      const tile = (title) => page.getByRole("button", { name: "Open " + title, exact: true });
      await tile(fixtureTitle).waitFor();
      await tile("Fixture Trail Hat").waitFor();
      await chip.press("Enter");
      await page.getByTestId("centered-category-selection").getByRole("heading", { name: sellerName, exact: true }).waitFor();
      await tile("Fixture Trail Hat").waitFor({ state: "hidden" });
      const tiles = page.getByTestId("discover-wall-tile");
      assert.equal(await tiles.count(), 10);
      for (const i of [9, 10, 11]) assert.equal(await tile("Fixture wall frame " + i).count(), 0);
      const firstRow = await Promise.all([0, 1, 2, 3].map((i) => tiles.nth(i).boundingBox()));
      assert.ok(firstRow.every(Boolean));
      assert.ok(Math.abs(firstRow[0].y - firstRow[1].y) <= 2 && Math.abs(firstRow[0].y - firstRow[2].y) <= 2);
      assert.ok(firstRow[0].x < firstRow[1].x && firstRow[1].x < firstRow[2].x && firstRow[3].y > firstRow[0].y);
      const categorySurface = page.getByTestId("category-photos-screen");
      assert.equal(await categorySurface.getByRole("button", { name: /^Sort category listings:/ }).count(), 0);
      assert.equal(await categorySurface.getByText("$29.00", { exact: true }).count(), 0);
      assert.equal(await tile(fixtureTitle).getAttribute("aria-describedby"), null);
      await tile(fixtureTitle).locator(`img[src$="${photoPath}"]`).evaluate((image) => image.decode());
      await tile(fixtureTitle).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
      await page.waitForURL(origin + "/category/all");
      await tile(fixtureTitle).and(page.locator(":focus")).waitFor();
      await page.getByRole("button", { name: "All brands", exact: true }).press("Enter");
      await tile("Fixture Trail Hat").waitFor();
      if (appAccountGateSmoke && feedWordmarkScroll) {
        await page.getByRole("button", { name: "Back from category", exact: true }).press("Enter");
        await page.waitForURL(origin + "/categories");
        await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
        await page.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        anonymousCatalogReads = state.catalogReads;
        await page.goto(origin + "/category/all");
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(await tiles.count(), 0);
        assert.equal(state.catalogReads, anonymousCatalogReads);
      }
      assert.equal(state.saveWrites + state.likeWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (centeredCategorySelection) {
      const eligiblePhoto = origin + "/centered-category-collection-fixture.png";
      if (collectFilteredCategory) await page.route(eligiblePhoto,
        (route) => route.fulfill({ contentType:"image/png", body:fixtureAvatarPng }));
      await page.setViewportSize({ width: 340, height: 600 });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
          !url.searchParams.has("id"), async (route) => {
        const original = await route.fetch();
        const received = await original.json();
        const rows = collectFilteredCategory && Array.isArray(received)
          ? received.map((row) => ({ ...row, image_url:eligiblePhoto }))
          : received;
        const first = Array.isArray(rows) && rows.find((row) => row.id === productId);
        if (!first) return route.fulfill({ response: original, json: rows });
        return route.fulfill({ response: original, json: [...rows, ...Array.from({length: 14}, (_, i) => ({
          ...first, id: "62000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
          title: "Synthetic category photo " + i, created_at: "2025-06-01T12:00:00Z",
        }))] });
      });
      if (appAccountGateSmoke && feedWordmarkScroll) {
        await page.goto(origin);
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(await page.getByTestId("feed-pinned-wordmark").count(), 0);
        assert.equal(state.catalogReads, 0);
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/");
        await page.getByTestId("feed-pinned-wordmark").getByRole("heading", { name: "PENCHANT", exact: true }).waitFor();
        await page.getByRole("button", { name: /^View details for / }).first().waitFor();
        await page.getByRole("button", { name: "Explore categories", exact: true }).click();
        await page.waitForURL(origin + "/categories");
        await page.getByRole("button", { name: "Browse all photos", exact: true }).press("Enter");
        await page.waitForURL(origin + "/category/all");
      } else {
        await signInFromProfile();
        await page.goto(origin + "/category/all");
      }
      const selected = page.getByTestId("centered-category-selection");
      const heading = selected.getByRole("heading");
      const initialHeading = await heading.innerText();
      const chip = page.getByRole("button", { name: "Filter by brand " + sellerName, exact: true });
      const first = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
      const alternative = page.getByRole("button", { name: "Open Fixture Trail Hat", exact: true });
      await first.waitFor();
      await alternative.waitFor();
      await chip.press("Enter");
      await selected.getByRole("heading", { name: sellerName, exact: true }).waitFor();
      await chip.and(page.locator(":focus")).waitFor();
      assert.equal(await chip.getAttribute("aria-pressed"), "true");
      const activeStyle = await heading.evaluate((el) => {
        const style = getComputedStyle(el);
        return { align: style.textAlign, size: parseFloat(style.fontSize) };
      });
      assert.equal(activeStyle.align, "center");
      assert.ok(activeStyle.size >= 24);
      assert.equal(await alternative.count(), 0, "only the selected brand's posts are displayed");
      await first.waitFor();
      const back = page.getByRole("button", { name: "Back from category", exact: true });
      const backBefore = await back.boundingBox();
      const titleBefore = await heading.evaluate((node) => node.getBoundingClientRect().top);
      await selected.evaluate((node) => {
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          if (parent.clientHeight > 0 && parent.scrollHeight - parent.clientHeight > 150 &&
              /auto|scroll/.test(getComputedStyle(parent).overflowY)) {
            parent.scrollTop = 145;
            return;
          }
        }
        throw Error("The synthetic category must contain genuinely scrollable photos.");
      });
      await page.waitForFunction((before) => {
        const node = document.querySelector('[data-testid="centered-category-selection"] [role="heading"]');
        return node && node.getBoundingClientRect().top < before - 60;
      }, titleBefore);
      const backAfter = await back.boundingBox();
      assert.ok(backBefore && backAfter && Math.abs(backBefore.y - backAfter.y) <= 2, "the Back control stays available");
      if (collectFilteredCategory) {
        assert.equal(await first.getAttribute("aria-keyshortcuts"),"Shift+F10");
        await first.press("Shift+F10");
        const dialog = page.getByRole("dialog");
        await dialog.getByText("Organize photo",{exact:true}).waitFor();
        await dialog.getByRole("button",{name:"New list for this photo",exact:true}).press("Enter");
        await dialog.getByRole("textbox",{name:"Name for the new private list",exact:true}).fill("Filtered Fixture");
        await dialog.getByRole("button",{name:"Create list and add photo",exact:true}).press("Enter");
        await dialog.getByText("Added to Filtered Fixture.",{exact:true}).waitFor();
        await dialog.getByRole("button",{name:"Done organizing",exact:true}).press("Enter");
        await first.and(page.locator(":focus")).waitFor();
        await selected.getByRole("heading",{name:sellerName,exact:true}).waitFor();
        assert.equal(await chip.getAttribute("aria-pressed"),"true");
        assert.equal(await alternative.count(),0);
      }
      await page.getByRole("button", { name: "All brands", exact: true }).press("Enter");
      await selected.getByRole("heading", { name: initialHeading, exact: true }).waitFor();
      await alternative.waitFor();
      if (collectFilteredCategory) {
        await page.goto(origin + "/profile");
        await page.getByRole("tab",{name:"Collections",exact:true}).press("Enter");
        await page.getByRole("button",{name:"Open private list: Filtered Fixture",exact:true}).press("Enter");
        await first.waitFor();
        assert.equal(await alternative.count(),0,"only the chosen photo was collected");
      }
      assert.equal(state.saveWrites + state.likeWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (process.env.PENCHANT_SMOKE_SEARCH_TAB_WITH_QUERY === "1") {
      await page.setViewportSize({width:350,height:540});
      const typedPhotoWall = process.env.PENCHANT_SMOKE_TYPED_PHOTO_WALL === "1";
      const typedPhotosEmpty = typedPhotoWall && process.env.PENCHANT_SMOKE_TYPED_PHOTOS_EMPTY === "1";
      const dragToList = process.env.PENCHANT_SMOKE_TYPED_WALL_DRAG === "1";
      const cancelDrop = process.env.PENCHANT_SMOKE_TYPED_WALL_CANCEL === "1";
      const keyboardOrganize = process.env.PENCHANT_SMOKE_TYPED_WALL_KEYBOARD_ORGANIZE === "1";
      const photo = origin + "/fixture-search-tab-query.png";
      const mediaBoundary = typedPhotoWall && process.env.PENCHANT_SMOKE_TYPED_PHOTO_MEDIA_BOUNDARY === "1";
      let withheldReads = 0;
      await page.route(photo, (route) => route.fulfill({contentType:"image/png",body:fixtureAvatarPng}));
      state.collectionAdditions = Array.from({length:18}, (_, i) => ({
        id:"62000000-0000-4000-8000-" + String(i+1).padStart(12,"0"),
        title:"Toolcase fixture " + i, brand:"Fixture Workshop", category:"tools",
        price:typedPhotoWall ? "47.95" : null, url:null,
        image_url:typedPhotoWall && i === 17 ? null : photo, user_id:sellerId, created_at:"2026-12-21T07:00:00Z",
        catalog_product_id:null,catalog_variant_id:null,
        product_moderation:{status:"approved",is_hidden:false,is_blurred:false},
      }));
      if (typedPhotosEmpty) state.collectionAdditions.push({
        ...state.collectionAdditions[0],
        id:"62000000-0000-4000-8000-000000000099", title:"Unpicturedwidget", image_url:null,
      });
      if (mediaBoundary) {
        const withheldPaths = new Set(["/fixture-withheld-covered.png","/fixture-withheld-hidden.png","/fixture-withheld-pending.png"]);
        await page.route((u) => u.origin === origin && withheldPaths.has(u.pathname), (route) => {
          withheldReads++;
          return route.abort();
        });
        for (const [name,n,moderation] of [
          ["covered",91,{status:"approved",is_hidden:false,is_blurred:true}],
          ["hidden",92,{status:"hidden",is_hidden:true,is_blurred:false}],
          ["pending",93,{status:"pending",is_hidden:false,is_blurred:false}],
        ]) state.collectionAdditions.push({
          ...state.collectionAdditions[0], id:"62000000-0000-4000-8000-"+String(n).padStart(12,"0"),
          title:"Toolcase withheld " + name, image_url:origin+"/fixture-withheld-"+name+".png",
          product_moderation:moderation,
        });
      }
      await page.goto(origin + (mediaBoundary ? "/sign-in?search=1" : "/sign-in"));
      await page.getByPlaceholder("Email", {exact:true}).fill(testerEmail);
      await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
      await page.getByRole("button", {name:"Sign in",exact:true}).press("Enter");
      if (dragToList || keyboardOrganize) {
        await page.getByRole("tab",{name:/Profile$/}).press("Enter");
        await page.getByRole("tab",{name:"Collections",exact:true}).press("Enter");
        await page.getByRole("button",{name:"New private list",exact:true}).press("Enter");
        await page.getByRole("textbox",{name:"Private list name",exact:true}).fill("Fixture Search List");
        await page.getByRole("button",{name:"Create list",exact:true}).press("Enter");
        await page.getByRole("button",{name:"Open private list: Fixture Search List",exact:true}).waitFor();
      }
      const tab = page.getByRole("tab", {name:/^Search$/});
      if (!mediaBoundary) await tab.press("Enter");
      await page.waitForURL(origin + "/search");
      const search = page.getByPlaceholder("Photos, creators, categories, brands",{exact:true});
      const top = await search.evaluate((input) => input.getBoundingClientRect().top);
      await search.fill("Toolcase");
      const filter = page.getByRole("button",{name:"Filter results to photos",exact:true});
      await filter.press("Enter");
      const first = page.getByRole("button",{name:"Open Toolcase fixture 0",exact:true});
      await first.waitFor();
      if (typedPhotoWall) {
        const wall = page.getByTestId("search-photo-result-wall");
        await wall.waitFor();
        const tiles = wall.getByTestId("discover-wall-tile");
        assert.equal(await tiles.count(),17,"no-image entries must not produce photo tiles");
        const positions = await Promise.all([0,1,2,3].map(i=>tiles.nth(i).boundingBox()));
        assert.equal(positions[0].y,positions[2].y);
        assert.ok(positions[3].y > positions[0].y);
        assert.equal((await wall.innerText()).trim(),"");
        if (mediaBoundary) {
          assert.equal(await page.getByRole("button",{name:/Open Toolcase withheld/}).count(),0);
          assert.equal(withheldReads,0,"filtered photo discovery never requests withheld media");
        }
        assert.equal(await page.getByRole("button",{name:"Sort photo results",exact:true}).count(),0);
        if (keyboardOrganize) {
          assert.equal(await first.getAttribute("aria-keyshortcuts"),"Shift+F10");
          await first.press("Shift+F10");
          await visibleText("Organize photo").waitFor();
          const done = page.getByRole("button",{name:"Done organizing",exact:true});
          await done.and(page.locator(":focus")).waitFor();
          const add = page.getByRole("button",{name:"Add to list: Fixture Search List",exact:true});
          await add.press("Enter");
          await page.getByRole("button",{name:"Remove from list: Fixture Search List",exact:true}).waitFor();
          assert.equal(page.url(),origin + "/search");
          await done.press("Enter");
          await first.and(page.locator(":focus")).waitFor();
          assert.equal(await search.inputValue(),"Toolcase");
        } else if (process.env.PENCHANT_SMOKE_TYPED_WALL_GESTURES === "1") {
          const targetId = "62000000-0000-4000-8000-000000000001";
          let likes = 0;
          await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/product_likes", (route) => {
            if (route.request().method() !== "POST") return route.fallback();
            assert.deepEqual(route.request().postDataJSON(),{user_id:commerceCreatorId,product_id:targetId});
            likes++;
            return route.fulfill({status:201,body:""});
          });
          await first.and(page.getByTestId("discover-double-tap-photo")).waitFor();
          await first.scrollIntoViewIfNeeded();
          const box = await first.boundingBox();
          assert.ok(box && box.width && box.height);
          const point = {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)};
          const cdp = await context.newCDPSession(page);
          const tap = async () => {
            await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
            await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          };
          await tap();
          await tap();
          await visibleText("♥ Liked").waitFor();
          assert.equal(likes,1);
          assert.equal(page.url(),origin + "/search");
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[dragToList ? {...point,id:147} : point]});
          try {
            await visibleText("Organize photo").waitFor({timeout:5500});
            if (dragToList) {
              const add = page.getByRole("button",{name:"Add to list: Fixture Search List",exact:true});
              await add.waitFor();
              const target = await add.boundingBox();
              assert.ok(target);
              await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{
                x:Math.round(target.x+target.width/2),y:Math.round(target.y+target.height/2),id:147,
              }]});
              await page.getByTestId("collection-drag-ghost").waitFor();
            }
          } finally {
            await cdp.send("Input.dispatchTouchEvent",{
              type: cancelDrop ? "touchCancel" : "touchEnd", touchPoints: [],
            });
          }
          if (cancelDrop) {
            await page.getByTestId("collection-drag-ghost").waitFor({state:"hidden"});
            await page.getByRole("button",{name:"Add to list: Fixture Search List",exact:true}).waitFor();
            assert.equal(await visibleText("Added to Fixture Search List.").count(),0);
          } else if (dragToList) await visibleText("Added to Fixture Search List.").waitFor();
          await page.getByRole("button",{name:"Done organizing",exact:true}).press("Enter");
          assert.equal(await search.inputValue(),"Toolcase");
          assert.equal(likes,1);
          assert.equal(state.saveWrites,0);
        }
        await first.press("Enter");
        await page.waitForURL(origin + "/62000000-0000-4000-8000-000000000001");
        await page.getByRole("heading",{name:"Toolcase fixture 0",exact:true}).waitFor();
        await page.getByRole("button",{name:"Back from listing",exact:true}).press("Enter");
        await page.waitForURL(origin + "/search");
        await first.and(page.locator(":focus")).waitFor();
        assert.equal(await search.inputValue(),"Toolcase");
        assert.equal(await filter.getAttribute("aria-pressed"),"true");
      }
      await first.evaluate((node) => {
        for(let p=node.parentElement;p;p=p.parentElement) {
          if(p.scrollHeight > p.clientHeight + 150 && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
            p.scrollTop = 240;
            return;
          }
        }
        throw new Error("Expected a scrollable filtered photo grid.");
      });
      await page.waitForFunction(({label,top}) => {
        const field = [...document.querySelectorAll("input")].find(input=>input.placeholder===label);
        return field && field.getBoundingClientRect().top < top - 30;
      },{label:"Photos, creators, categories, brands",top});
      const catalogReads = state.catalogReads;
      await tab.press("Enter");
      await page.waitForFunction(({label,top}) => {
        const field = [...document.querySelectorAll("input")].find(input=>input.placeholder===label);
        return field && Math.abs(field.getBoundingClientRect().top-top)<=2;
      },{label:"Photos, creators, categories, brands",top});
      assert.equal(await search.inputValue(),"Toolcase");
      assert.equal(await filter.getAttribute("aria-pressed"),"true");
      assert.equal(await first.count(),1);
      assert.equal(state.catalogReads,catalogReads);
      if (typedPhotosEmpty) {
        await search.fill("Unpicturedwidget");
        await visibleText("No photos match “unpicturedwidget”").waitFor();
        assert.equal(await page.getByTestId("search-photo-result-wall").count(),0);
        assert.equal(await page.getByRole("button",{name:"Open Unpicturedwidget",exact:true}).count(),0);
        await page.getByRole("button",{name:"All result types",exact:true}).press("Enter");
        await page.getByRole("button",{name:"Open Unpicturedwidget",exact:true}).waitFor();
        assert.equal(await search.inputValue(),"Unpicturedwidget");
      }
      if (dragToList || keyboardOrganize) {
        // Reload only the Profile route so the retained Search tab cannot
        // satisfy the selector for the stored private collection item.
        await page.goto(origin + "/profile");
        await page.getByRole("tab",{name:"Collections",exact:true}).press("Enter");
        await page.getByRole("button",{name:"Open private list: Fixture Search List",exact:true}).press("Enter");
        const storedPhoto = page.getByRole("button",{name:"Open Toolcase fixture 0",exact:true});
        if (cancelDrop) {
          await visibleText("No available photos in this collection").waitFor();
          assert.equal(await storedPhoto.count(),0,"a canceled touch must leave no membership after reloading");
        } else await storedPhoto.waitFor();
      }
      if (mediaBoundary) assert.equal(withheldReads,0);
      assert.equal(state.saveWrites+state.likeWrites+state.shopClicks,0);
      assert.deepEqual(failures,[]);
      return;
    }

    if (feedWordmarkScroll) {
      await page.setViewportSize({ width: 360, height: 570 });
      const pinnedFeedStatus = process.env.PENCHANT_SMOKE_PINNED_FEED_STATUS === "1";
      let expectedStatusWordmarkY;
      let allowInitialCatalog;
      let allowRetryCatalog;
      if (pinnedFeedStatus) {
        const held = new Promise((resolve) => { allowInitialCatalog = resolve; });
        testContext.after(() => { allowInitialCatalog?.(); allowRetryCatalog?.(); });
        state.failCatalog = true;
        state.beforeCatalogReply = () => held;
      }
      const fixturePhotos = process.env.PENCHANT_SMOKE_FEED_WORDMARK_PHOTOS === "1";
      const retryPinnedPhoto = fixturePhotos && process.env.PENCHANT_SMOKE_PINNED_FEED_PHOTO_RETRY === "1";
      let allowFixturePhoto = !retryPinnedPhoto;
      const liveImage = origin + "/fixture-pinned-feed-photo.png";
      let photoReads = 0;
      let releaseFirstPhoto;
      if (fixturePhotos) {
        const delayed = new Promise((resolve) => { releaseFirstPhoto = resolve; });
        testContext.after(() => releaseFirstPhoto?.());
        await page.route((url) => url.origin === origin && url.pathname === "/fixture-pinned-feed-photo.png", async (route) => {
          photoReads++;
          await delayed;
          if (!allowFixturePhoto) return route.fulfill({status:503,body:"Synthetic thumbnail failure."});
          return route.fulfill({contentType:"image/png",body:fixtureAvatarPng});
        });
      }
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
        !url.searchParams.has("id") && !url.searchParams.has("or"), async (route) => {
        const original = await route.fetch();
        const rows = await original.json();
        const first = Array.isArray(rows) && rows.find((row) => row.id === productId);
        if (!first) return route.fulfill({ response: original, json: rows });
        const withPhoto = (row) => fixturePhotos ? { ...row, image_url:liveImage,
          product_moderation:{status:"approved",is_hidden:false,is_blurred:false} } : row;
        return route.fulfill({ response: original, json: [...rows.map(withPhoto), ...Array.from({length: 12}, (_, i) => ({
          ...withPhoto(first), id: "61000000-0000-4000-8000-" + String(i + 1).padStart(12, "0"),
          title: "Synthetic scrolling feed post " + i, created_at: "2025-06-01T12:00:00Z",
        }))] });
      });
      if (appAccountGateSmoke) {
        await page.goto(origin);
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(await page.getByTestId("feed-pinned-wordmark").count(), 0);
        assert.equal(await page.getByRole("tab").count(), 0);
        assert.equal(state.catalogReads, 0);
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/");
      } else {
        await signInFromProfile();
        await page.goto(origin + "/");
      }
      const pinned = page.getByTestId("feed-pinned-wordmark");
      const assertWordmark = async () => {
        const expected = pinned.getByRole("heading", {name:"PENCHANT",exact:true});
        assert.equal(await expected.count(), 1, "only the pinned wordmark should own the Feed heading");
        assert.equal(await page.getByRole("heading", {name:"PENCHANT",exact:true}).count(), 1);
        const bounds = await expected.boundingBox();
        assert.ok(bounds);
        expectedStatusWordmarkY ??= bounds.y;
        assert.ok(Math.abs(bounds.y - expectedStatusWordmarkY) <= 2, "wordmark must not jump between feed states");
      };
      if (pinnedFeedStatus) {
        await visibleText("Loading feed…").waitFor();
        await assertWordmark();
        allowInitialCatalog();
        await page.getByRole("alert").filter({hasText:"Unable to load feed"}).waitFor();
        await assertWordmark();
        state.failCatalog = false;
        const held = new Promise((resolve) => { allowRetryCatalog = resolve; });
        state.beforeCatalogReply = () => held;
        await page.getByRole("button", {name:"Try again",exact:true}).press("Enter");
        await visibleText("Checking feed…").waitFor();
        await assertWordmark();
        allowRetryCatalog();
      }
      await pinned.getByRole("heading", { name: "PENCHANT", exact: true }).waitFor();
      if (pinnedFeedStatus) await assertWordmark();
      const header = page.getByTestId("scrollable-feed-header");
      const explore = header.getByRole("button", { name: "Explore categories", exact: true });
      const forYou = header.getByRole("tab", { name: "For You feed", exact: true });
      await explore.waitFor();
      await forYou.waitFor();
      await page.getByTestId(`feed-listing-${productId}`).waitFor();
      const before = await pinned.boundingBox();
      assert.ok(before);
      await header.evaluate((node) => {
        for (let p = node.parentElement; p; p = p.parentElement) {
          if (p.scrollHeight > p.clientHeight + 220 && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
            p.scrollTop = 240;
            return;
          }
        }
        throw new Error("Expected a real scrollable Feed from the synthetic fixtures.");
      });
      await page.waitForFunction(() => {
        const bar = document.querySelector('[data-testid="feed-pinned-wordmark"]');
        const details = document.querySelector('[data-testid="scrollable-feed-header"]');
        return bar && details && details.getBoundingClientRect().bottom < bar.getBoundingClientRect().bottom;
      });
      const after = await pinned.boundingBox();
      assert.ok(after && Math.abs(after.y - before.y) <= 2, "the wordmark stays pinned");
      assert.equal(await page.getByRole("heading", { name: "PENCHANT", exact: true }).count(), 1);
      const card = page.getByTestId(`feed-listing-${productId}`);
      if (fixturePhotos) {
        assert.ok(photoReads > 0, "the synthetic thumbnail request is held while the signed-in feed is scrolled");
        releaseFirstPhoto();
        if (retryPinnedPhoto) {
          const retry = card.getByRole("button", {name:"Retry image",exact:true});
          await retry.waitFor();
          const previousReads = state.catalogReads;
          allowFixturePhoto = true;
          await retry.press("Enter");
          await retry.waitFor({state:"hidden"});
          const image = card.locator('img[src*="/fixture-pinned-feed-photo.png"]');
          await image.evaluate((node) => node.decode());
          assert.equal(state.catalogReads,previousReads,"retrying this photo does not reload the feed");
          assert.equal(page.url(),origin + "/");
        } else {
          await page.waitForFunction((uri) => [...document.images].some((image) =>
            image.src === uri && image.complete && image.naturalWidth > 0),liveImage);
        }
        const loaded = await pinned.boundingBox();
        assert.ok(loaded && Math.abs(loaded.y - after.y) <= 2, "late photos cannot displace the pinned wordmark");
        if (!retryPinnedPhoto) assert.ok(await header.evaluate((node) =>
          node.getBoundingClientRect().bottom <
          document.querySelector('[data-testid="feed-pinned-wordmark"]').getBoundingClientRect().bottom));
      }
      if (process.env.PENCHANT_SMOKE_PINNED_FEED_RETURN_TO_TOP === "1") {
        const backToTop = page.getByRole("button", {name:"Back to top of Feed",exact:true});
        const readCount = state.catalogReads;
        await backToTop.press("Enter");
        await forYou.and(page.locator(":focus")).waitFor();
        await page.waitForFunction(() => {
          const header = document.querySelector('[data-testid="scrollable-feed-header"]');
          if (!header) return false;
          for (let p = header.parentElement; p; p = p.parentElement) {
            if (p.scrollHeight > p.clientHeight + 220 && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
              return p.scrollTop < 2;
            }
          }
          return false;
        });
        assert.equal(state.catalogReads,readCount,"return to top does not reload the catalog");
        assert.equal(await forYou.getAttribute("aria-selected"),"true");
        assert.equal(await page.getByRole("heading", {name:"PENCHANT",exact:true}).count(),1);
      }
      const opener = card.getByRole("button", { name: "View details for " + fixtureTitle, exact: true });
      await opener.scrollIntoViewIfNeeded();
      await opener.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
      await page.waitForURL(origin + "/");
      await opener.and(page.locator(":focus")).waitFor();
      await forYou.press("End");
      await header.getByRole("tab", { name: "Following feed", exact: true }).and(page.locator(":focus")).waitFor();
      assert.equal(state.saveWrites + state.likeWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (feedCollectionHold) {
      state.saved = !independentCollections;
      if (feedCollectionOwnerSwitch) state.commerceBuyerSaved = true;
      let withdrawFromDiscovery = false;
      let withdrawnPhotoRechecks = 0;
      const image = origin + "/feed-hold-fixture.png";
      await page.route(image, (route) => route.fulfill({ contentType: "image/png", body: png }));
      await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/products", async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const itemFilter = new URL(route.request().url()).searchParams.get("id") ?? "";
        if (withdrawFromDiscovery && itemFilter.includes(productId)) withdrawnPhotoRechecks += 1;
        const response = await route.fetch();
        const rows = await response.json();
        if (!Array.isArray(rows)) return route.fulfill({ response, json: rows });
        return route.fulfill({ response, json: rows.map((row) => row.id === productId
          ? { ...row, image_url: image, ...(withdrawFromDiscovery && !itemFilter ? {
            product_moderation: { product_id: productId, status: "removed", is_hidden: true, is_blurred: false },
          } : {}) } : row) });
      });
      await page.setViewportSize({ width: 367, height: 720 });
      if ((categoryPhotoGestures || feedDoubleTap || feedCollectionWebDrag) && appAccountGateSmoke) {
        await page.goto(origin);
        await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(await page.getByRole("tab").count(), 0);
        assert.equal(state.catalogReads, 0);
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await page.waitForURL(origin + "/");
      } else {
        await signInFromProfile();
      }
      if (collectionWebDrag) {
        await page.goto(origin + "/profile");
        await page.getByRole("tab", { name: "Collections", exact: true }).tap();
        await page.getByRole("button", { name: "New private list", exact: true }).tap();
        await page.getByRole("textbox", { name: "Private list name", exact: true }).fill("Fixture Drag List");
        await page.getByRole("button", { name: "Create list", exact: true }).tap();
        await page.getByRole("button", { name: "Open private list: Fixture Drag List", exact: true }).waitFor();
      }
      const holdRoute = feedCollectionWebDrag ? "/" : categoryCollectionHold ? "/category/accessories" : discoverCollectionHold ? "/search" : "/";
      if (holdRoute !== "/") await page.goto(origin + holdRoute);
      else await page.getByRole("tab", { name: /Feed$/ }).tap();
      const photo = page.getByRole("button", {
        name: (holdRoute === "/" ? "View details for " : "Open ") + fixtureTitle, exact: true,
      });
      if (categoryPhotoGestures && holdRoute !== "/") await page.getByTestId("discover-wall-tile").filter({ has: photo }).waitFor();
      if (photoKeyboardSurfaces) {
        const dialog = page.getByRole("dialog");
        const done = dialog.getByRole("button",{name:"Done organizing",exact:true});
        const add = dialog.getByRole("button",{name:"Add to list: Fixture Drag List",exact:true});
        const remove = dialog.getByRole("button",{name:"Remove from list: Fixture Drag List",exact:true});
        for (const [path,label,action] of [
          ["/","View details for ","add"],
          ["/category/accessories","Open ","check"],
          ["/search","Open ","remove"],
        ]) {
          if (new URL(page.url()).pathname !== path) await page.goto(origin + path);
          const tile = page.getByRole("button",{name:label+fixtureTitle,exact:true});
          await tile.waitFor();
          assert.equal(await tile.getAttribute("aria-keyshortcuts"),"Shift+F10");
          await tile.press("Shift+F10");
          await dialog.getByText("Organize photo",{exact:true}).waitFor();
          await done.and(page.locator(":focus")).waitFor();
          if (action === "add") await add.press("Enter");
          await remove.waitFor();
          if (action === "remove") { await remove.press("Enter"); await add.waitFor(); }
          await done.press("Enter");
          await tile.and(page.locator(":focus")).waitFor();
          assert.equal(new URL(page.url()).pathname,path);
        }
        await page.goto(origin + "/profile");
        await page.getByRole("tab",{name:"Collections",exact:true}).press("Enter");
        await page.getByRole("button",{name:"Open private list: Fixture Drag List",exact:true}).press("Enter");
        await visibleText("No available photos in this collection").waitFor();
        assert.equal(state.likeWrites + state.saveWrites,0);
        assert.deepEqual(failures,[]);
        return;
      }
      const cdp = await context.newCDPSession(page);
      const dialog = page.getByRole("dialog");
      const hold = async (keepTouch = false) => {
        await photo.waitFor();
        await page.waitForFunction((src) => [...document.images].some((im) =>
          im.src === src && im.complete && im.naturalWidth > 0), image);
        await photo.click({ trial: true });
        const point = await photo.evaluate((tile) => {
          const rect = tile.getBoundingClientRect();
          const left = Math.max(0, rect.left), right = Math.min(innerWidth - 1, rect.right);
          const top = Math.max(0, rect.top), bottom = Math.min(innerHeight - 1, rect.bottom);
          for (const vertical of [0.5, 0.25, 0.75]) {
            for (const horizontal of [0.5, 0.25, 0.75]) {
              const x = Math.round(left + (right - left) * horizontal);
              const y = Math.round(top + (bottom - top) * vertical);
              if (tile.contains(document.elementFromPoint(x, y))) return { x, y };
            }
          }
          return null;
        });
        assert.ok(point, "the collection hold must reach the test photo, not an overlay");
        await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [collectionWebDrag ? { ...point, id: 137 } : point]});
        try { await dialog.getByText(independentCollections ? "Organize photo" : "Organize saved photo", { exact: true }).waitFor({ timeout: 4500 }); }
        finally {
          if (!keepTouch) await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        }
        return point;
      };
      if (discoverWebDoubleTap || feedDoubleTap) {
        await photo.click({ trial: true });
        await photo.and(page.getByTestId(feedDoubleTap ? "feed-double-tap-photo" : "discover-double-tap-photo")).waitFor();
        const target = await photo.boundingBox();
        assert.ok(target?.width && target?.height);
        const x = Math.round(target.x + target.width / 2);
        const y = Math.round(target.y + target.height / 2);
        const fastTouch = async () => {
          await cdp.send("Input.dispatchTouchEvent", {type: "touchStart", touchPoints: [{x, y}]});
          await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        };
        if (process.env.PENCHANT_SMOKE_FEED_TAP_BACKGROUND === "1") {
          // The interruption arrives during the real single-tap delay.
          await fastTouch();
          await page.evaluate(() => window.dispatchEvent(new Event("blur")));
          await page.waitForTimeout(450);
          assert.equal(page.url(),origin + holdRoute,"an interrupted single tap must not open a post");
          assert.equal(state.likeAttempts + state.saveWrites,0);
          await fastTouch();
          await page.waitForURL(origin + "/" + productId);
          assert.equal(state.likeWrites + state.saveWrites,0);
          assert.deepEqual(failures,[]);
          return;
        }
        if (process.env.PENCHANT_SMOKE_DISCOVER_INTERRUPTED_TAP === "1") {
          await fastTouch();
          await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
          await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
          await page.waitForTimeout(450);
          assert.equal(page.url(),origin + holdRoute,"a canceled physical touch must retire pending photo navigation");
          assert.equal(state.likeAttempts + state.saveWrites,0);
          await fastTouch();
          await page.waitForURL(origin + "/" + productId);
          assert.equal(state.likeWrites + state.saveWrites,0);
          assert.deepEqual(failures,[]);
          return;
        }
        // This fixture deliberately refuses the first Like; a double tap
        // must report that and wait for a second deliberate gesture.
        const recoveredLikeRead = page.waitForResponse((response) => response.request().method() === "GET" &&
          new URL(response.url()).pathname === "/rest/v1/product_likes");
        await fastTouch();
        await fastTouch();
        await page.getByText("Like not confirmed", { exact: true }).waitFor();
        await recoveredLikeRead;
        assert.equal(new URL(page.url()).pathname, holdRoute);
        assert.equal(state.likeAttempts, 1);
        assert.equal(state.likeWrites, 0);
        assert.equal(state.liked, false);
        await fastTouch();
        await fastTouch();
        await page.getByText("♥ Liked", { exact: true }).waitFor();
        assert.equal(new URL(page.url()).pathname, holdRoute);
        assert.equal(state.likeWrites, 1);
        assert.equal(state.liked, true);
        await fastTouch();
        await fastTouch();
        await page.getByText("♥ Liked", { exact: true }).waitFor();
        assert.equal(state.likeWrites, 1, "a repeat double tap must not undo a Like");
        assert.equal(state.likeAttempts,2);
        assert.equal(state.saveWrites,0);
        if (!feedGesturesCombined) {
          await hold();
          await dialog.getByRole("button", { name: "Done organizing", exact: true }).tap();
          await dialog.waitFor({ state: "hidden" });
          await photo.tap();
          await page.waitForURL(origin + "/" + productId);
          await page.goto(origin + holdRoute);
          await photo.focus();
          await page.keyboard.press("Enter");
          await page.waitForURL(origin + "/" + productId);
          assert.equal(state.likeWrites, 1);
          assert.equal(state.saveWrites, 0);
          assert.deepEqual(failures, []);
          return;
        }
      }
      if (collectionWebDrag) {
        const add = dialog.getByRole("button", { name: "Add to list: Fixture Drag List", exact: true });
        const done = dialog.getByRole("button", { name: "Done organizing", exact: true });
        const moveToList = async () => {
          const target = await add.boundingBox();
          assert.ok(target?.width && target?.height);
          await cdp.send("Input.dispatchTouchEvent", {type: "touchMove",
            touchPoints: [{x: Math.round(target.x + target.width / 2), y: Math.round(target.y + target.height / 2), id: 137}]});
          await dialog.getByTestId("collection-drag-ghost").waitFor();
        };
        await hold(true);
        await moveToList();
        await cdp.send("Input.dispatchTouchEvent", {type: "touchCancel", touchPoints: []});
        await add.waitFor();
        assert.equal(await dialog.getByText("Added to Fixture Drag List.", { exact: true }).count(), 0);
        await done.tap();
        await dialog.waitFor({ state: "hidden" });
        const heldPoint = await hold(true);
        const outside = await page.evaluate(({ x, y }) => {
          const positions = [[12, 12], [innerWidth - 12, 12], [12, innerHeight - 12],
            [innerWidth - 12, innerHeight - 12]];
          const next = positions.find(([left, top]) => Math.hypot(left - x, top - y) > 60 &&
            !document.elementFromPoint(left, top)?.closest('[id^="collection-drop-"]'));
          return next ? { x: next[0], y: next[1] } : null;
        }, heldPoint);
        assert.ok(outside, "an outside drop must not hit a list");
        await cdp.send("Input.dispatchTouchEvent", {type: "touchMove", touchPoints: [{...outside, id: 137}]});
        await dialog.getByTestId("collection-drag-ghost").waitFor();
        await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        await add.waitFor();
        assert.equal(await dialog.getByText("Added to Fixture Drag List.", { exact: true }).count(), 0);
        await done.tap();
        await dialog.waitFor({ state: "hidden" });
        await hold(true);
        await moveToList();
        await cdp.send("Input.dispatchTouchEvent", {type: "touchEnd", touchPoints: []});
        await dialog.getByRole("button", { name: "Remove from list: Fixture Drag List", exact: true }).waitFor();
        await dialog.getByText("Added to Fixture Drag List.", { exact: true }).waitFor();
        await done.tap();
        await dialog.waitFor({ state: "hidden" });
        await photo.tap();
        await page.waitForURL(origin + "/" + productId);
        await page.goto(origin + "/profile");
        await page.getByRole("tab", { name: "Collections", exact: true }).tap();
        await page.getByRole("button", { name: "Open private list: Fixture Drag List", exact: true }).tap();
        await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        if (process.env.PENCHANT_SMOKE_PRIVATE_COLLECTION_TAB_SCOPE === "1") {
          const notice = "Private collections stay in this browser tab and don’t sync.";
          await visibleText(notice).waitFor();
          const collections = (tab) => tab.getByRole("tab", { name: "Collections", exact: true });
          const list = (tab) => tab.getByRole("button", { name: "Open private list: Fixture Drag List", exact: true });
          await page.reload();
          await collections(page).press("Enter");
          await list(page).press("Enter");
          await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
          const otherTab = await context.newPage();
          try {
            await otherTab.goto(origin + "/profile");
            await collections(otherTab).press("Enter");
            await otherTab.getByText(notice, { exact: true }).waitFor();
            await otherTab.getByText("Hold a photo to add it to a private collection.", { exact: true }).waitFor();
            assert.equal(await list(otherTab).count(), 0, "the same signed-in account cannot read another tab’s private list");
          } finally {
            await otherTab.close();
          }
          await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        }
        if ((categoryPhotoGestures || feedCollectionWebDrag) && appAccountGateSmoke) {
          await page.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
          await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
          const reads = state.catalogReads;
          await page.goto(origin + holdRoute);
          await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
          assert.equal(await photo.count(), 0);
          assert.equal(await page.getByText("Fixture Drag List", { exact: true }).count(), 0);
          assert.equal(state.catalogReads, reads);
        }
        assert.equal(state.saveWrites,0,"a collected photo still is not a Save");
        assert.equal(state.likeWrites,feedGesturesCombined ? 1 : 0);
        if (feedGesturesCombined) {
          assert.equal(state.likeAttempts,2);
          assert.equal(state.liked,true);
        }
        assert.equal(state.saved, false);
        assert.deepEqual(failures, []);
        return;
      }
      await hold();
      assert.equal(new URL(page.url()).pathname, holdRoute,
        "holding does not open the details route");
      const heldPreview = dialog.getByTestId("collection-held-photo-preview");
      await heldPreview.waitFor();
      await page.waitForFunction(({ label, src }) => {
        const dialog = document.querySelector('[role="dialog"]');
        const preview = dialog?.querySelector('[data-testid="collection-held-photo-preview"]');
        const image = preview?.matches("img") ? preview : preview?.querySelector("img");
        return preview?.getAttribute("aria-label") === label && image?.src === src && image.complete && image.naturalWidth > 0;
      }, { label: "Photo selected: " + fixtureTitle, src: image });
      await dialog.getByRole("button", { name: "New list for this photo", exact: true }).tap();
      await dialog.getByRole("textbox", { name: "Name for the new private list", exact: true }).fill("Fixture Feed Collection");
      await dialog.getByRole("button", { name: "Create list and add photo", exact: true }).tap();
      await dialog.getByText("Added to Fixture Feed Collection.", { exact: true }).waitFor();
      if (feedCollectionOwnerSwitch) {
        const control = await context.newPage();
        const signInOnControl = async (email) => {
          await control.goto(origin + "/sign-in");
          await control.getByPlaceholder("Email", { exact: true }).fill(email);
          await control.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await control.getByRole("button", { name: "Sign in", exact: true }).click();
          await control.getByRole("tab", { name: /Feed$/ }).waitFor();
        };
        const signOutOnControl = async () => {
          await control.goto(origin + "/profile");
          await control.getByRole("button", { name: "Sign Out", exact: true }).click();
        };
        try {
          await signOutOnControl();
          await dialog.waitFor({ state: "hidden" });
          await signInOnControl(commerceBuyerEmail);
          await hold();
          await dialog.getByRole("button", { name: "New list for this photo", exact: true }).waitFor();
          assert.equal(await dialog.getByRole("button", { name: /Fixture Feed Collection/ }).count(), 0);
          await dialog.getByRole("button", { name: "New list for this photo", exact: true }).tap();
          await dialog.getByRole("textbox", { name: "Name for the new private list", exact: true }).fill("Second viewer collection");
          await dialog.getByRole("button", { name: "Create list and add photo", exact: true }).tap();
          await dialog.getByText("Added to Second viewer collection.", { exact: true }).waitFor();
          await signOutOnControl();
          await dialog.waitFor({ state: "hidden" });
          await signInOnControl(testerEmail);
          await hold();
          await dialog.getByRole("button", { name: "Remove from list: Fixture Feed Collection", exact: true }).waitFor();
          assert.equal(await dialog.getByRole("button", { name: /Second viewer collection/ }).count(), 0);
        } finally { await control.close(); }
      }
      await dialog.getByRole("button", { name: "Done organizing", exact: true }).tap();
      await dialog.waitFor({ state: "hidden" });
      await photo.tap();
      await page.waitForURL(origin + "/" + productId);
      if (!independentCollections) {
        await page.getByRole("button", { name: "Organize in private lists", exact: true }).tap();
        await page.getByRole("dialog").getByRole("button", { name: "Remove from list: Fixture Feed Collection", exact: true }).waitFor();
      }
      if (profileCollections) {
        if (!independentCollections) await dialog.getByRole("button", { name: "Done organizing", exact: true }).tap();
        await page.goto(origin + "/profile");
        const savedTab = page.getByRole("tab", { name: "Saved", exact: true });
        const collectionsTab = page.getByRole("tab", { name: "Collections", exact: true });
        const thumbnail = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
        await savedTab.waitFor();
        assert.equal(await savedTab.getAttribute("aria-selected"), "true");
        await collectionsTab.tap();
        assert.equal(await collectionsTab.getAttribute("aria-selected"), "true");
        const listName = "Fixture Feed Collection";
        const newName = "Fixture Workshop Photos";
        const openList = (name) => page.getByRole("button", { name: "Open private list: " + name, exact: true });
        await openList(listName).waitFor();
        assert.equal(await thumbnail.count(), 0, "the collections home does not mirror global Saved");
        await openList(listName).tap();
        await thumbnail.waitFor();
        await page.getByRole("button", { name: "Rename this list", exact: true }).tap();
        await page.getByRole("textbox", { name: "Private list name", exact: true }).fill(newName);
        await page.getByRole("button", { name: "Save list name", exact: true }).tap();
        await openList(newName).waitFor();
        await page.reload();
        await savedTab.waitFor();
        await collectionsTab.tap();
        await openList(newName).tap();
        await thumbnail.waitFor();
        await savedTab.tap();
        await page.getByRole("heading", { name: "Saved", exact: true }).waitFor();
        if (independentCollections) {
          assert.equal(state.saved, false);
          await page.getByText("No saved photos yet", { exact: true }).waitFor();
          withdrawFromDiscovery = true;
          await page.reload();
          await collectionsTab.tap();
          await openList(newName).tap();
          await page.getByText("No available photos in this collection", { exact: true }).waitFor();
          assert.equal(await thumbnail.count(), 0);
          assert.equal(withdrawnPhotoRechecks, 0, "a known removed post never enters older public rechecks");
        }
      }
      assert.equal(state.saveWrites + state.likeWrites, 0, "a hold and collection change do not write a Save or Like");
      assert.deepEqual(failures, []);
      return;
    }

    if (taggedComposer === "food-drink-pilot" || taggedComposer === "food-drink-pilot-off") {
      const enabled = taggedComposer === "food-drink-pilot";
      await page.route((u) => u.origin === origin && u.pathname.startsWith("/rest/v1/catalog_"),
        (route) => route.fulfill({ json: [] }));
      let publishWrites = 0;
      await page.route((u) => u.origin === origin && (u.pathname === "/rest/v1/products" ||
        u.pathname.startsWith("/storage/v1/object/")), (route) => {
        if (["POST", "PUT", "PATCH", "DELETE"].includes(route.request().method())) {
          publishWrites++;
          return route.fulfill({ status: 403, json: {} });
        }
        return route.fallback();
      });
      await signInFromProfile();
      await page.getByRole("tab", { name: /Upload$/ }).click();
      const brand = page.getByRole("textbox", { name: "Brand", exact: true });
      const joinedBrandCaption = process.env.PENCHANT_SMOKE_JOINED_BRAND_CAPTION === "1";
      const postTitle = localWebLabelNoMatchViewer ? "A fixture from the workbench" : localWebLabelReview ? "An unchanged fixture caption." :
        joinedBrandCaption ? "Redbull Energy Drink on the workbench." : "Fixture workbench break";
      if (!localWebLabelReview) {
        assert.equal(await page.getByRole("button", {name:"Choose a separate label close-up", exact:true}).count(), 0);
      }
      const postImageBytes = localWebLabelCropMode ? Buffer.from(await page.evaluate((camera) => {
        const c = document.createElement("canvas");
        c.width = 1800; c.height = 880;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "black"; ctx.textAlign = "center"; ctx.font = "bold 118px Arial";
        ctx.fillText(camera ? "CANON" : "RED BULL", 500, 275);
        ctx.fillText(camera ? "EOS R10" : "ENERGY DRINK", 500, 420);
        ctx.fillText(camera ? "SONY" : "NIKE", 1460, 380);
        return c.toDataURL("image/jpeg", 0.92).split(",")[1];
      }, localWebLabelElectronics), "base64") : replacementJpeg;
      const publishPhotoOnlyFromUnrecognizedLabel = async (originalPhoto, returningViewer) => {
      const requests = { image:0, post:0 };
      let imageLocator;
      let viewImageReads = 0;
      if (returningViewer) await page.route((url) => url.href === imageLocator &&
        url.origin === origin && url.hostname === "127.0.0.1", (route) => {
          assert.equal(route.request().method(), "GET");
          viewImageReads++;
          return route.fulfill({contentType:"image/png",body:originalPhoto});
        });
      await page.route((u) => u.origin === origin && u.pathname.startsWith("/storage/v1/object/product-images/"),
        (route) => {
          const request = route.request();
          if (request.method() !== "POST") return route.fallback();
          assert.equal(request.headers()["content-type"], "image/png");
          assert.deepEqual(request.postDataBuffer(), originalPhoto);
          const key = new URL(request.url()).pathname.split("/object/")[1];
          assert.match(key, /^product-images\/.+[.]png$/);
          imageLocator = origin + "/storage/v1/object/public/" + key;
          requests.image++;
          return route.fulfill({ status:200, json:{ Key:key } });
        });
      await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/products", (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const row = route.request().postDataJSON();
        assert.equal(row.user_id, commerceCreatorId);
        assert.equal(row.title, postTitle);
        assert.equal(row.image_url, imageLocator);
        assert.equal(row.category, "uncategorized");
        assert.equal(row.brand, "");
        for (const field of ["url", "price", "catalog_product_id", "catalog_variant_id"]) {
          assert.equal(row[field] ?? null, null);
        }
        requests.post++;
        if (returningViewer) {
          state.collectionAdditions = [{ ...row, id:publishedSellerListingId,
            created_at:"2026-12-21T08:00:00Z",product_moderation:{ status:"approved",is_hidden:false,is_blurred:false } }];
        }
        return route.fulfill({status:201,json:{id:publishedSellerListingId,catalog_product_id:null,catalog_variant_id:null}});
      });
      await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/product_moderation",
        (route) => route.request().method() === "POST" ? route.fulfill({status:201,body:""}) : route.fallback());
      await page.route((u) => u.origin === origin && u.pathname === "/functions/v1/moderate-product-image",
        (route) => route.fulfill({json:{synthetic:true}}));
      assert.deepEqual(requests,{image:0,post:0});
      await page.getByRole("button", {name:"Publish to Feed",exact:true}).press("Enter");
      await visibleText("Post saved.").waitFor();
      await page.getByRole("button", {name:"View your post",exact:true}).waitFor();
      assert.deepEqual(requests,{image:1,post:1});
      assert.equal(publishWrites,0);
      if (returningViewer) {
        await page.getByRole("tab", {name:/Profile$/}).click();
        await page.getByRole("button", {name:"Sign Out",exact:true}).click();
        await page.goto(origin + "/sign-in");
        await page.getByPlaceholder("Email", {exact:true}).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
        await page.getByRole("button", {name:"Sign in",exact:true}).click();
        await page.getByRole("tab", {name:/Search$/}).click();
        await page.getByPlaceholder("Photos, creators, categories, brands", {exact:true}).fill("workbench");
        const searched = page.getByRole("button", {name:"Open " + postTitle,exact:true});
        await searched.press("Enter");
        await page.waitForURL(origin + "/" + publishedSellerListingId);
        await page.getByRole("heading", {name:postTitle,exact:true}).waitFor();
        await page.waitForFunction((uri) => [...document.images].some((img) =>
          img.src === uri && img.complete && img.naturalWidth > 0),imageLocator);
        for (const name of ["Show tagged product","Open Link","Edit Post"]) {
          assert.equal(await page.getByRole("button", {name,exact:true}).count(),0);
        }
        assert.equal(state.commerceBuyerSignIns,1);
        assert.ok(viewImageReads > 0, "the viewer loaded the exact published fixture photo");
        assert.deepEqual(requests,{image:1,post:1});
      }
      assert.deepEqual(failures,[]);
      };
      if (localWebLabelReview) {
        const [postChooser] = await Promise.all([page.waitForEvent("filechooser"),
          page.getByRole("button", { name: "Photo Library", exact: true }).click()]);
        await postChooser.setFiles(localWebLabelPublish || localWebLabelCropMode
          ? { name: "fixture-post-workbench.jpg", mimeType: "image/jpeg", buffer: postImageBytes }
          : { name: "fixture-main-post.png", mimeType: "image/png", buffer: fixtureAvatarPng });
        await visibleText("Photo Ready").waitFor();
        const caption = page.getByPlaceholder("e.g. The lamp over my workbench", { exact: true });
        await caption.fill(postTitle);
        const apply = page.getByRole("button", { name: "Use label suggestion", exact: true });
        assert.equal(state.syntheticLocalLabelRequests?.length ?? 0, 0, "choosing the main photo must not load the label reader");
        if (localWebLabelCropMode) {
          await page.getByRole("button", { name: "Crop a label from this photo", exact: true }).click();
          const crop = page.getByRole("region", { name: "Crop a label from the post photo", exact: true });
          const dimension = (name) => crop.getByRole("spinbutton", { name: "Crop " + name, exact: true });
          if (process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_TOUCH === "1") {
            const cdp = await context.newCDPSession(page);
            const image = crop.getByRole("img", { name: "Your post photo with the selected label crop", exact: true });
            const frameByTouch = async (cancel = false) => {
              await image.scrollIntoViewIfNeeded();
              const box = await image.boundingBox();
              assert.ok(box && box.width > 100 && box.height > 45, "crop image has a touchable area");
              const point = (fx, fy) => ({x: Math.round(box.x+box.width*fx), y: Math.round(box.y+box.height*fy), id:91});
              await cdp.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[point(.02,.04)]});
              await cdp.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[point(.28,.34)]});
              await cdp.send("Input.dispatchTouchEvent", {type:"touchMove", touchPoints:[point(.60,.88)]});
              await cdp.send("Input.dispatchTouchEvent", {type:cancel?"touchCancel":"touchEnd", touchPoints:[]});
            };
            await frameByTouch(true);
            assert.equal(await dimension("width").inputValue(), "80", "cancelling the gesture must not move the frame");
            await frameByTouch();
            assert.ok(Number(await dimension("width").inputValue()) >= 56 && Number(await dimension("width").inputValue()) <= 60);
            assert.equal(state.syntheticLocalLabelRequests?.length ?? 0, 0, "touch framing must not start OCR");
            let started, release;
            const seen = new Promise((resolve) => { started = resolve; });
            const resume = new Promise((resolve) => { release = resolve; });
            testContext.after(() => release());
            state.syntheticLocalLabelHold = { started, release:resume };
            await crop.getByRole("button", {name:"Read this label crop privately", exact:true}).tap();
            await seen;
            const [replace] = await Promise.all([page.waitForEvent("filechooser"),
              page.getByRole("button", {name:"Change photo", exact:true}).click()]);
            const nextPhoto = Buffer.from(await page.evaluate(() => {
              const c = document.createElement("canvas");
              c.width = 1800; c.height = 880;
              const ctx = c.getContext("2d");
              ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);
              ctx.fillStyle = "black"; ctx.textAlign = "center"; ctx.font = "bold 118px Arial";
              ctx.fillText("CANON", 500, 275); ctx.fillText("EOS R10", 500, 420); ctx.fillText("SONY", 1460, 380);
              return c.toDataURL("image/jpeg",0.92).split(",")[1];
            }),"base64");
            assert.notDeepEqual(nextPhoto, postImageBytes);
            await replace.setFiles({name:"fixture-new-label.jpg",mimeType:"image/jpeg",buffer:nextPhoto});
            await crop.waitFor({state:"hidden"});
            release();
            assert.equal(await apply.count(), 0);
            assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
            assert.equal(await brand.inputValue(), "");
            await page.getByRole("button", {name:"Crop a label from this photo", exact:true}).tap();
            await frameByTouch();
            await crop.getByRole("button", {name:"Read this label crop privately", exact:true}).tap();
            await visibleText("Suggested from the label: EOS R10 · Electronics. No product link will be added.").waitFor();
            assert.equal(await visibleText("Suggested from the label: Red Bull Energy Drink · Food & Drink. No product link will be added.").count(),0);
            assert.equal(await brand.inputValue(), "");
            await apply.tap();
            assert.equal(await brand.inputValue(), "Canon");
            assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
            assert.equal(publishWrites, 0);
            assert.deepEqual(failures, []);
            return;
          }
          await dimension("left").fill("0");
          await dimension("top").fill("0");
          await dimension("width").fill("100");
          await dimension("height").fill("100");
          assert.equal(state.syntheticLocalLabelRequests?.length ?? 0, 0, "framing doesn't read text automatically");
          await crop.getByRole("button", { name: "Read this label crop privately", exact: true }).click();
          await visibleText("No supported product label was recognized. Your photo and caption are unchanged.").waitFor();
          assert.equal(await apply.count(), 0, "the full synthetic photo shows two competing brands");
          await dimension("width").fill("60");
          await crop.getByRole("button", { name: "Read this label crop privately", exact: true }).click();
          if (localWebLabelElectronics) await visibleText("Suggested from the label: EOS R10 · Electronics. No product link will be added.").waitFor();
        } else {
          const labelFile = page.getByLabel("Separate product label file", { exact: true });
          const makeLabel = async (lines) => Buffer.from(await page.evaluate((words) => {
            const c = document.createElement("canvas");
            c.width = 1080; c.height = 800;
            const ctx = c.getContext("2d");
            ctx.fillStyle = "white"; ctx.fillRect(0, 0, c.width, c.height);
            ctx.fillStyle = "black"; ctx.textAlign = "center"; ctx.font = "bold 105px Arial";
            words.forEach((line, index) => ctx.fillText(line, 540, 254 + 126 * index));
            return c.toDataURL("image/png").split(",")[1];
          }, lines), "base64");
          const competingLabel = await makeLabel(["RED BULL", "ENERGY DRINK", "NIKE"]);
          const readyLabel = await makeLabel(["RED BULL", "ENERGY DRINK"]);
          if (localWebLabelNoMatchViewer) {
            const unknownLabel = await makeLabel(["UNMARKED", "WORKBENCH FIXTURE"]);
            await labelFile.setInputFiles({name:"fixture-unknown-label.png", mimeType:"image/png", buffer:unknownLabel});
            await page.getByRole("button",{name:"Read label privately",exact:true}).click();
            await visibleText("No supported product label was recognized. Your photo and caption are unchanged.").waitFor();
            assert.equal(await apply.count(),0);
            assert.equal(await brand.inputValue(),"");
            assert.equal(await caption.inputValue(),postTitle);
            assert.ok(state.syntheticLocalLabelRequests?.some((path) => path.endsWith("/eng.traineddata.gz")));
            await publishPhotoOnlyFromUnrecognizedLabel(fixtureAvatarPng,true);
            return;
          }

          if (localWebLabelElectronics) {
            const mixed = await makeLabel(["SONY", "ILCE-7M4", "CANON"]);
            await labelFile.setInputFiles({name:"fixture-mixed-model.jpg.png", mimeType:"image/png", buffer:mixed});
            await page.getByRole("button", {name:"Read label privately", exact:true}).click();
            await visibleText("No supported product label was recognized. Your photo and caption are unchanged.").waitFor();
            assert.equal(await brand.inputValue(), "");
            const sony = await makeLabel(["SONY", "ILCE-7M4"]);
            await labelFile.setInputFiles({name:"fixture-model-label.png", mimeType:"image/png", buffer:sony});
            await page.getByRole("button", {name:"Read label privately", exact:true}).click();
            await visibleText("Suggested from the label: Alpha 7 IV · Electronics. No product link will be added.").waitFor();
            assert.equal(await brand.inputValue(), "", "a model match remains a proposal");
            await page.getByRole("button", {name:"Use label suggestion", exact:true}).click();
            assert.equal(await brand.inputValue(), "Sony");
            await visibleText("Electronics · Filled from the product").waitFor();
            await visibleText("Photo Ready").waitFor();
            await visibleText("This starter suggestion fills the category but doesn’t link a catalog product.").waitFor();
            assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
            assert.equal(publishWrites, 0);
            assert.deepEqual(failures, []);
            return;
          }
          if (process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_TIMEOUT === "1") {
            let started, release;
            const seen = new Promise((resolve) => { started = resolve; });
            const resume = new Promise((resolve) => { release = resolve; });
            testContext.after(() => release());
            state.syntheticLocalLabelHold = { started, release:resume };
            await labelFile.setInputFiles({name:"fixture-slow-label.png",mimeType:"image/png",buffer:readyLabel});
            const begin = performance.now();
            await page.getByRole("button",{name:"Read label privately",exact:true}).click();
            await seen;
            await visibleText("Reading the selected label on this device…").waitFor();
            assert.equal(await caption.inputValue(),"An unchanged fixture caption.");
            assert.equal(await brand.inputValue(),"");
            await visibleText("The local label reader is unavailable. You can type a brand or leave product details blank.").waitFor({timeout:25_000});
            assert.ok(performance.now()-begin >= 13_000, "fallback followed the reader deadline, not fast failure");
            assert.equal(await apply.count(),0);
            await brand.fill("Nike");
            release();
            assert.equal(await brand.inputValue(),"Nike");
            assert.equal(await caption.inputValue(),"An unchanged fixture caption.");
            await visibleText("Photo Ready").waitFor();
            assert.equal(publishWrites,0);
            assert.deepEqual(failures,[]);
            return;
          }
          if (localWebLabelMissingAssets) {
            await labelFile.setInputFiles({ name: "fixture-missing-engine.png", mimeType: "image/png", buffer: readyLabel });
            await page.getByRole("button", { name: "Read label privately", exact: true }).click();
            await visibleText("The local label reader is unavailable. You can type a brand or leave product details blank.").waitFor();
            assert.equal(await page.getByRole("button", { name: "Use label suggestion", exact: true }).count(), 0);
            await brand.fill("Nike");
            assert.equal(await brand.inputValue(), "Nike");
            assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
            await visibleText("Photo Ready").waitFor();
            assert.equal(publishWrites, 0);
            assert.deepEqual(failures, []);
            return;
          }
          if (process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_RETIRE === "1") {
            let started, resolveHeld;
            const seen = new Promise((resolve) => { started = resolve; });
            const release = new Promise((resolve) => { resolveHeld = resolve; });
            testContext.after(() => resolveHeld());
            state.syntheticLocalLabelHold = { started, release };
            await labelFile.setInputFiles({ name: "fixture-retired-label.png", mimeType: "image/png", buffer: readyLabel });
            await page.getByRole("button", { name: "Read label privately", exact: true }).click();
            await seen;
            await page.getByRole("button", { name: "Clear label close-up", exact: true }).click();
            resolveHeld();
            assert.equal(await brand.inputValue(), "");
            assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
            assert.equal(await page.getByRole("button", {name:"Use label suggestion",exact:true}).count(), 0);
            assert.equal(await visibleText("Reading the selected label on this device…").count(), 0);
            assert.equal(publishWrites, 0);
          }
          const assetsBeforePicking = state.syntheticLocalLabelRequests?.length ?? 0;
          await labelFile.setInputFiles({ name: "fixture-competing-label.png", mimeType: "image/png", buffer: competingLabel });
          assert.equal(state.syntheticLocalLabelRequests?.length ?? 0, assetsBeforePicking,
            "choosing the close-up must not automatically scan");
          await page.getByRole("button", { name: "Read label privately", exact: true }).click();
          await visibleText("No supported product label was recognized. Your photo and caption are unchanged.").waitFor();
          assert.equal(await apply.count(), 0);
          assert.equal(await brand.inputValue(), "");
          await labelFile.setInputFiles({ name: "fixture-printed-label.png", mimeType: "image/png", buffer: readyLabel });
          await page.getByRole("button", { name: "Read label privately", exact: true }).click();
        }
        await apply.waitFor();
        assert.equal(await brand.inputValue(), "", "recognition alone must not fill any field");
        if (process.env.PENCHANT_SMOKE_LOCAL_WEB_LABEL_RETIRE === "1") {
          await brand.fill("Nike");
          await apply.waitFor({ state: "hidden" });
          assert.equal(await brand.inputValue(), "Nike", "a manual brand edit retires the old review");
          assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
          assert.equal(publishWrites, 0);
          assert.deepEqual(failures, []);
          return;
        }
        assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
        assert.equal(publishWrites, 0);
        await apply.click();
        assert.equal(await brand.inputValue(), localWebLabelElectronics ? "Canon" : "Red Bull");
        await visibleText((localWebLabelElectronics ? "Electronics" : "Food & Drink") + " · Filled from the product").waitFor();
        await visibleText("Photo Ready").waitFor();
        assert.equal(await caption.inputValue(), "An unchanged fixture caption.");
        assert.ok(state.syntheticLocalLabelRequests?.some((path) => path.endsWith("/eng.traineddata.gz")));
        assert.equal(publishWrites, 0);
        if (!localWebLabelPublish) {
          assert.deepEqual(failures, []);
          return;
        }
      } else if (joinedBrandCaption) {
        const caption = page.getByPlaceholder("e.g. The lamp over my workbench", {exact:true});
        const proposal = page.getByRole("button", {name:"Use caption suggestion: Red Bull, Red Bull Energy Drink", exact:true});
        if (captionAfterUnreadableBarcode) {
          const [chooser] = await Promise.all([page.waitForEvent("filechooser"),
            page.getByRole("button", {name:"Photo Library", exact:true}).click()]);
          await chooser.setFiles({ name:"fixture-no-code.png", mimeType:"image/png", buffer:fixtureAvatarPng });
          await visibleText("Photo Ready").waitFor();
          const report = page.getByRole("button", {name:"Report a barcode problem privately",exact:true});
          assert.equal(await report.count(), 0);
          if (unreadableBarcodeLedger) await caption.fill("Private local fixture caption");
          await page.getByRole("button", {name:"Look up a product by barcode",exact:true}).press("Enter");
          await visibleText("No readable product barcode found. You can enter the brand yourself or skip product details.").waitFor();
          assert.equal(await brand.inputValue(), "");
          assert.equal(await proposal.count(), 0);
          if (unreadableBarcodeLedger) {
            let ledgerWrites = 0;
            await page.route((u) => u.origin === origin &&
              /\/rest\/v1\/rpc\/(?:new_ledger_request_id|accept_ledger_feedback)$/.test(u.pathname), (route) => {
                ledgerWrites++;
                return route.abort();
              });
            await report.press("Enter");
            const dialog = page.getByRole("heading", {name:"PENCHANT Ledger",exact:true});
            await dialog.waitFor();
            await visibleText("Feedback about: Posting and editing").waitFor();
            const feedback = page.getByRole("textbox", {name:"Your feedback",exact:true});
            assert.equal(await feedback.inputValue(), "");
            assert.equal(await caption.inputValue(), "Private local fixture caption", "opening Ledger must not edit the local caption");
            assert.equal(ledgerWrites,0);
            await page.getByRole("button", {name:"Close",exact:true}).press("Enter");
            await dialog.waitFor({state:"hidden"});
            await report.and(page.locator(":focus")).waitFor();
            assert.equal(await caption.inputValue(),"Private local fixture caption");
            await visibleText("Photo Ready").waitFor();
            assert.equal(ledgerWrites,0);
            if (process.env.PENCHANT_SMOKE_BARCODE_LEDGER_SEND === "1") {
              const db = await openFeedbackLedgerFixture();
              testContext.after(() => db.close());
              const note = "The front label did not have a barcode.";
              const separateSymptoms = process.env.PENCHANT_SMOKE_LEDGER_PHOTO_SYMPTOMS === "1";
              const notes = separateSymptoms ? [note, "No supported brand label was recognized.", "Photo storage rejected the upload."] : [note];
              let activeNote = note;
              let receiptId;
              let feedbackCalls = 0;
              await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/rpc/new_ledger_request_id", async (route) => {
                assert.equal(route.request().method(),"POST");
                const {rows} = await asLedgerViewer(db, commerceCreatorId, "select public.new_ledger_request_id() as id");
                receiptId = rows[0].id;
                return route.fulfill({json:receiptId});
              });
              await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/rpc/accept_ledger_feedback", async (route) => {
                assert.equal(route.request().method(),"POST");
                assert.ok(receiptId);
                const body = route.request().postDataJSON();
                assert.deepEqual(body,{p_request_id:receiptId,p_surface:"post",p_kind:"blocked",p_body:activeNote});
                feedbackCalls++;
                const {rows} = await asLedgerViewer(db, commerceCreatorId,
                  "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted",
                  [body.p_request_id,body.p_surface,body.p_kind,body.p_body]);
                return route.fulfill({json:rows[0].accepted});
              });
              await report.press("Enter");
              await dialog.waitFor();
              assert.equal(await feedback.inputValue(),"");
              await page.getByRole("button", {name:"I got stuck",exact:true}).press("Enter");
              await feedback.fill(note);
              assert.equal(receiptId,undefined);
              assert.equal((await readOperatorLedger(db)).length,0);
              await page.getByRole("button", {name:"Send privately",exact:true}).press("Enter");
              await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
              for (const following of notes.slice(1)) {
                await page.getByRole("button", {name:"Close",exact:true}).press("Enter");
                await dialog.waitFor({state:"hidden"});
                await report.press("Enter");
                await dialog.waitFor();
                assert.equal(await feedback.inputValue(),"");
                activeNote = following;
                await page.getByRole("button", {name:"I got stuck",exact:true}).press("Enter");
                await feedback.fill(following);
                await page.getByRole("button", {name:"Send privately",exact:true}).press("Enter");
                await visibleText("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
              }
              const rows = await readOperatorLedger(db);
              assert.equal(rows.length,notes.length);
              assert.deepEqual(rows.map(r=>[r.surface,r.kind,r.body]).sort(),
                notes.map(text=>["post","blocked",text]).sort());
              await assert.rejects(asLedgerViewer(db,commerceBuyerId,"select body from public.feedback_ledger"),/permission denied/i);
              if (process.env.PENCHANT_SMOKE_BARCODE_LEDGER_OPERATOR_BRIEF === "1") {
                const receipts = rows.map((row) => ({ ...row, created_at:new Date(row.created_at).toISOString() }));
                const digest = summarizeLedger(receipts,{expected:notes.length});
                const wanted = separateSymptoms
                  ? ["post-barcode-not-visible","post-photo-label-unrecognized","post-photo-transfer-rejected"]
                  : ["post-barcode-not-visible"];
                assert.deepEqual(digest.sectionTopicMentions.filter(({topic})=>wanted.includes(topic))
                  .map(({surface,topic,count})=>[surface,topic,count]).sort(),
                  wanted.map(topic=>["post",topic,1]).sort());
                const cli = fileURLToPath(new URL("./summarize-feedback-ledger.mjs",import.meta.url));
                const out = spawnSync(process.execPath,[cli,"--expected",String(notes.length),"--format","markdown"],
                  {input:JSON.stringify(receipts),encoding:"utf8"});
                assert.equal(out.status,0,out.stderr);
                assert.match(out.stdout,/No visible barcode in the photo: .*optional product details/i);
                assert.doesNotMatch(out.stdout,/Private local fixture caption|Barcode catalog check unavailable|No readable barcode/);
                if (separateSymptoms) {
                  assert.match(out.stdout,/Brand label not recognized in the photo: .*manual brand entry/i);
                  assert.match(out.stdout,/Photo upload rejected: .*no post was saved/i);
                }
                for (const row of rows) {
                  assert.ok(!out.stdout.includes(row.body));
                  assert.ok(!out.stdout.includes(row.id));
                }
              }
              assert.equal(feedbackCalls,notes.length);
              assert.equal(ledgerWrites,0);
              await page.getByRole("button", {name:"Close",exact:true}).press("Enter");
              await dialog.waitFor({state:"hidden"});
              await report.and(page.locator(":focus")).waitFor();
              assert.equal(await caption.inputValue(),"Private local fixture caption");
            }
          }
        }
        if (captionAfterUnreadableBarcode && process.env.PENCHANT_SMOKE_PUBLISH_AFTER_UNREADABLE_BARCODE === "1") {
          // Even a valid optional caption suggestion may be skipped. A photo
          // with an unreadable code can be shared without a product or link.
          await caption.fill(postTitle);
          await proposal.waitFor();
          assert.equal(await brand.inputValue(), "");
          await publishPhotoOnlyFromUnrecognizedLabel(fixtureAvatarPng, unreadablePhotoOnlyViewer);
          return;
        }
        await caption.fill("Redbull");
        assert.equal(await proposal.count(), 0, "brand-only captions do not guess an exact product");
        if (captionAfterUnreadableBarcode) {
          await brand.fill("My manual brand");
          await caption.fill(postTitle);
          assert.equal(await brand.inputValue(), "My manual brand");
          assert.equal(await proposal.count(), 0, "a photo or caption hint cannot replace a typed brand");
          await brand.fill("");
        } else await caption.fill(postTitle);
        await proposal.waitFor();
        assert.equal(await brand.inputValue(), "", "a suggestion does not silently modify the draft");
        await proposal.press("Enter");
        assert.equal(await brand.inputValue(), "Red Bull");
        assert.equal(await caption.inputValue(), postTitle);
        await visibleText("Food & Drink · Filled from the product").waitFor();
        await visibleText("This starter suggestion fills the category but doesn’t link a catalog product.").waitFor();
        assert.equal(publishWrites, 0);
        if (captionAfterUnreadableBarcode) await visibleText("Photo Ready").waitFor();
        if (!foodDrinkPublish) {
          assert.deepEqual(failures, []);
          return;
        }
      } else {
        await brand.fill("Redbull");
        const pick = page.getByRole("button", { name: "Brand suggestion: Red Bull", exact: true });
        if (enabled) {
          await pick.waitFor();
          await brand.fill("Red Bull");
          await pick.click();
          const suggest = page.getByRole("button", { name: /^Product suggestion:/ });
          await page.getByRole("button", { name: "Product suggestion: Red Bull Energy Drink", exact: true }).waitFor();
          assert.equal(await suggest.count(), 1);
          await suggest.first().click();
          await page.getByText("Food & Drink · Filled from the product", { exact: true }).waitFor();
          await page.getByText("This starter suggestion fills the category but doesn’t link a catalog product.", { exact: true }).waitFor();
        } else {
          await page.getByText("Can’t find it? Keep what you typed. You can still post without a product.", { exact: true }).waitFor();
          assert.equal(await pick.count(), 0);
        }
      }
      let uploads = 0;
      let saves = 0;
      let storedLocator;
      if (foodDrinkPublish) {
        assert.equal(publishWrites, 0, "selecting metadata never publishes");
        await page.route((u) => u.origin === origin && u.pathname.startsWith("/storage/v1/object/"),
          (route) => {
            const req = route.request();
            const path = new URL(req.url()).pathname;
            if (req.method() === "GET" && req.url() === storedLocator) {
              return route.fulfill({ contentType: "image/jpeg", body: postImageBytes });
            }
            assert.equal(req.method(), "POST");
            assert.match(path, new RegExp("^/storage/v1/object/product-images/" + commerceCreatorId + "/.+[.]jpg$"));
            assert.deepEqual(req.postDataBuffer(), postImageBytes, "only the original post photo goes to Storage");
            uploads++;
            storedLocator = origin + path.replace("/object/", "/object/public/");
            return route.fulfill({ json: { Key: path.split("/object/")[1] } });
          });
        await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/products", (route) => {
          if (route.request().method() !== "POST") return route.fallback();
          const row = route.request().postDataJSON();
          assert.equal(row.user_id, commerceCreatorId);
          assert.equal(row.title, postTitle);
          assert.equal(row.brand, "Red Bull");
          assert.equal(row.category, "food-drink");
          assert.equal(row.image_url, storedLocator);
          for (const field of ["url", "price", "catalog_product_id", "catalog_variant_id"]) {
            assert.equal(row[field] ?? null, null, "starter suggestion never invents " + field);
          }
          saves++;
          state.collectionAdditions = [{ ...row, id: foodDrinkPostId, created_at: "2026-12-21T08:00:00Z",
            product_moderation: { status: "approved", is_hidden: false, is_blurred: false } }];
          return route.fulfill({status: 201, json: {id: foodDrinkPostId, catalog_product_id: null, catalog_variant_id: null}});
        });
        await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/product_moderation",
          (route) => route.request().method() === "POST" ? route.fulfill({ status: 201, body: "" }) : route.fallback());
        await page.route((u) => u.origin === origin && u.pathname === "/functions/v1/moderate-product-image",
          (route) => route.fulfill({ json: { synthetic: true } }));
        if (!localWebLabelPublish) {
          await page.getByPlaceholder("e.g. The lamp over my workbench", { exact: true }).fill(postTitle);
          const [chooser] = await Promise.all([page.waitForEvent("filechooser"),
            page.getByRole("button", { name: "Photo Library", exact: true }).click()]);
          await chooser.setFiles({ name: "fixture.jpg", mimeType: "image/jpeg", buffer: replacementJpeg });
          await visibleText("Photo Ready").waitFor();
        }
        assert.deepEqual([uploads, saves], [0, 0], "the photo is still local before explicit publish");
        await page.getByRole("button", { name: "Publish to Feed", exact: true }).click();
        await page.getByText("Post saved.", { exact: true }).waitFor();
        assert.deepEqual([uploads, saves], [1, 1]);
      }
      if (returningFoodViewer) {
        const approved = state.collectionAdditions[0];
        state.collectionAdditions.push({
          ...approved,
          id: foodDrinkPendingId,
          title: "Pending fixture break",
          product_moderation: { status: "pending", is_hidden: false, is_blurred: false },
        }, {
          ...approved,
          id: "9e000000-0000-4000-8000-000000000003",
          title: "Hidden fixture break",
          product_moderation: { status: "hidden", is_hidden: true, is_blurred: false },
        });
        if (foodDrinkDirectReview) {
          await page.goto(origin + "/" + foodDrinkPendingId);
          await page.getByText("Pending fixture break", { exact: true }).filter({ visible: true }).first().waitFor();
          await page.goto(origin + "/profile");
        } else {
          await page.getByRole("tab", { name: /Profile$/ }).click();
        }
        await page.getByRole("button", { name: "Sign Out", exact: true }).click();
        await page.goto(origin + "/sign-in");
        await page.getByPlaceholder("Email", {exact: true}).fill(commerceBuyerEmail);
        await page.getByPlaceholder("Password", {exact: true}).fill(testerPassword);
        await page.getByRole("button", {name: "Sign in", exact: true}).click();
        await page.getByRole("tab", { name: /Feed$/ }).waitFor();
      }
      await page.getByRole("tab", { name: /^Categories$/ }).click();
      await page.getByPlaceholder("Search categories & departments...", { exact: true }).fill("Food");
      const food = page.getByRole("button", { name: "Browse Food & Drink category", exact: true });
      if (enabled) {
        await food.click();
        await page.waitForURL(origin + "/category/food-drink");
        await page.getByRole("heading", { name: /food & drink/i }).first().waitFor();
        if (foodDrinkPublish) {
          const tile = page.getByRole("button", { name: "Open " + postTitle, exact: true });
          await tile.waitFor();
          if (returningFoodViewer) {
            assert.equal(state.commerceBuyerSignIns, 1);
            assert.equal(await page.getByRole("button", { name: /^Open (Pending|Hidden) fixture break$/ }).count(), 0);
          }
          assert.equal(await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).count(), 0);
          await tile.click();
          await page.waitForURL(origin + "/" + foodDrinkPostId);
          await page.getByText(postTitle, { exact: true }).filter({ visible: true }).first().waitFor();
          await page.getByText("Category: Food & Drink", { exact: true }).filter({ visible: true }).waitFor();
          if (joinedBrandCaption || localWebLabelPublish) {
            assert.equal(new URL(storedLocator).hostname, "127.0.0.1",
              "only the deliberately public synthetic local fixture is used in this path");
            await page.waitForFunction((uri) =>
              [...document.images].some((img) => img.src === uri && img.complete && img.naturalWidth > 0),
              storedLocator);
            assert.equal(await page.getByRole("button", {name:"Edit Post",exact:true}).count(), 0);
          } else {
            await page.getByText("Private photo unavailable", { exact: true }).filter({ visible: true }).first().waitFor();
          }
          assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
          assert.deepEqual([uploads, saves], [1, 1], "browsing never republishes");
          if (returningFoodViewer && process.env.PENCHANT_SMOKE_FOOD_DRINK_DISCOVERY_BOUNDARY === "1") {
            await page.goto(origin + "/");
            await page.getByText(postTitle, { exact: true }).filter({ visible: true }).first().waitFor();
            assert.equal(await page.getByText(/^(Pending|Hidden) fixture break$/).filter({ visible: true }).count(), 0);
            await page.getByRole("tab", { name: /Search$/ }).click();
            const query = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
            const queryText = localWebLabelPublish ? "unchanged fixture" : joinedBrandCaption ? "workbench" : "break";
            await query.fill(queryText);
            await page.getByRole("button", { name: "Filter results to photos", exact: true }).click();
            await tile.waitFor();
            assert.equal(await page.getByRole("button", { name: /^Open (Pending|Hidden) fixture break$/ }).count(), 0);
            if (joinedBrandCaption || localWebLabelPublish) {
              await tile.press("Enter");
              await page.waitForURL(origin + "/" + foodDrinkPostId);
              await page.getByRole("heading", { name:postTitle, exact:true }).waitFor();
              assert.equal(await page.getByRole("button", {name:"Open Link",exact:true}).count(),0);
              await page.getByRole("button", {name:"Back from listing",exact:true}).press("Enter");
              await page.waitForURL(origin + "/search");
              assert.equal(await query.inputValue(), queryText);
              await tile.waitFor();
              assert.deepEqual([uploads, saves, state.commerceBuyerSaves, state.shopClicks], [1,1,0,0]);
            }
          }
        }
      } else {
        await page.getByText("No categories match “Food”", { exact: true }).waitFor();
        assert.equal(await food.count(), 0);
      }
      if (foodDrinkDirectReview) {
        await page.goto(origin + "/" + foodDrinkPendingId);
        await page.getByText("Photo unavailable", { exact: true }).filter({ visible: true }).waitFor();
        assert.equal(await page.getByText("Pending fixture break", { exact: true }).filter({ visible: true }).count(), 0);
      }
      assert.equal(publishWrites, 0, "catalog suggestions do not post");
      assert.equal(state.shopClicks, 0, "catalog suggestions do not create retailer links");
      assert.deepEqual(failures, []);
      return;
    }

    if (taggedComposer) {
      await signInFromProfile();
      if (taggedComposer === "caption-edit") await exerciseTaggedCaptionEdit({ page, origin });
      else await exerciseTaggedComposer({ page, origin, mode: taggedComposer });
      if (starterLedgerSessionSmoke || ["photo-scan-boundary", "separate-label-session-boundary"].includes(taggedComposer)) {
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.commerceBuyerSaveAttempts, 0);
        assert.equal(state.shopClicks, 0);
      }
      if (starterCappedViewerSmoke || ["photo-barcode-viewer", "photo-barcode-label-retry-viewer", "photo-barcode-label-retry-source", "photo-barcode-label-retry-size-viewer", "photo-barcode-label-retry-size-touch", "unlisted-photo-only-viewer", "unlisted-photo-category-viewer"].includes(taggedComposer)) {
        assert.equal(state.commerceBuyerSignIns, withdrawCappedSourceSmoke ? 2 : process.env.PENCHANT_SMOKE_GUEST_TAG_SOURCE === "guest" ? 0 : 1);
        const galleryCollection = process.env.PENCHANT_SMOKE_GUEST_TAG_COLLECT === "1";
        const blockedGalleryReturn = process.env.PENCHANT_SMOKE_GUEST_TAG_RETURN_BLOCKED === "1" || Boolean(process.env.PENCHANT_SMOKE_GUEST_TAG_SOURCE);
        assert.equal(state.commerceBuyerSaveAttempts, galleryCollection || blockedGalleryReturn ? 0 : 2);
        assert.equal(state.commerceBuyerSaves, galleryCollection || blockedGalleryReturn ? 0 : 1);
        if (galleryCollection || blockedGalleryReturn) {
          assert.equal(state.additionalBuyerSaveWrites, galleryCollection ? 1 : 0);
          assert.equal(state.commerceBuyerShopClicks, 0);
        } else assert.equal(state.commerceBuyerShopClicks, (taggedComposer === "photo-barcode-label-retry-source" &&
          process.env.PENCHANT_SMOKE_STUDIO_EDIT_SOURCE !== "remove") ||
          process.env.PENCHANT_SMOKE_STUDIO_SOURCE_RECOVERY === "correct" ||
          !!process.env.PENCHANT_SMOKE_STUDIO_ATTACH_LATER ||
          process.env.PENCHANT_SMOKE_STUDIO_STARTER_CAPPED_SOURCE === "1" ? 1 : 0);
      }
      assert.equal(state.signIns, withdrawCappedSourceSmoke ? 2 : 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerPublishSmoke || pendingPhotoPublishSmoke || studioPublishProgress) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const switchStudioAccount = sellerReceiptAccountSwitchSmoke || studioReviewAccountSwitch ? async (release, { titleInput, postTitle }) => {
        const authTab = await context.newPage();
        try {
          await authTab.goto(origin + "/profile");
          await authTab.getByText(testerEmail, { exact: true }).waitFor();
          await authTab.getByText("Sign Out", { exact: true }).click();
          await visibleText("Sign in to share something you own.").waitFor();
          await titleInput.waitFor({ state: "hidden" });
          await authTab.getByText("Sign In", { exact: true }).click();
          await authTab.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
          await authTab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await authTab.getByRole("button", { name: "Sign in", exact: true }).click();
          await authTab.getByText(commerceBuyerEmail, { exact: true }).waitFor();
          await titleInput.waitFor();
          await visibleText("Choose a Photo").waitFor();
          await titleInput.fill("Second account's unsent draft");
          await titleInput.focus();
          await release();
          // Let response processing and a subsequent render finish before reading local state.
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.equal(page.url(), origin + "/upload");
          assert.equal(await titleInput.inputValue(), "Second account's unsent draft");
          assert.equal(await titleInput.evaluate((node) => node === document.activeElement), true);
          assert.equal(await visibleText(postTitle).count(), 0);
          assert.equal(await visibleText("Found your earlier post. Nothing was posted again.").count(), 0);
          assert.equal(await visibleText("Checking photo review…").count(), 0);
          assert.equal(await page.getByRole("button", { name: /Find this post|View earlier post|Check my posts/ }).count(), 0);
          assert.equal(state.signIns, 1);
          assert.equal(state.commerceBuyerSignIns, 1);
        } finally {
          await authTab.close();
        }
      } : null;
      const exercisePendingPhoto = pendingPhotoPublishSmoke ? async ({ titleInput, publish }) => {
        const change = page.getByRole("button", { name: "Change photo", exact: true });
        const keep = page.getByRole("button", { name: "Keep current draft", exact: true });
        const preview = page.locator('img[src^="blob:"]').filter({ visible: true }).first();
        const image = await preview.getAttribute("src");
        const title = await titleInput.inputValue();
        const open = () => Promise.all([page.waitForEvent("filechooser"), change.press("Enter")]).then(([chooser]) => chooser);
        const first = await open();
        await keep.waitFor();
        await visibleText("Finish choosing a photo before publishing, or keep this draft as it is.").waitFor();
        assert.equal(await publish.isDisabled(), true);
        await publish.evaluate((node) => node.click());
        await keep.press("Enter");
        await visibleText("Kept your current photo.").waitFor();
        await change.and(page.locator(":focus")).waitFor();
        assert.equal(await publish.isEnabled(), true);

        const second = await open();
        await keep.waitFor();
        await first.setFiles({ name: "abandoned.png", mimeType: "image/png", buffer: fixtureAvatarPng });
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await publish.isDisabled(), true, "a stale completion cannot settle the current chooser");
        assert.equal(await preview.getAttribute("src"), image, "the old draft photo was intentionally retained");
        await second.element().evaluate((input) => input.dispatchEvent(new Event("cancel")));
        await keep.waitFor({ state: "hidden" });
        await visibleText("Photo Ready").waitFor();
        assert.equal(await publish.isEnabled(), true);
        assert.equal(await titleInput.inputValue(), title);
        assert.equal(await preview.getAttribute("src"), image);
        if (pickerNavigationBoundary) {
          const lateAfterLeaving = await open();
          await keep.waitFor();
          await page.getByRole("tab", { name: /Feed$/ }).press("Enter");
          await page.waitForURL(origin + "/");
          await page.getByRole("tab", { name: /Upload$/ }).press("Enter");
          await page.waitForURL(origin + "/upload");
          await visibleText("Photo selection ended when you left Studio. Your draft is still here.").waitFor();
          await keep.waitFor({ state: "hidden" });
          await lateAfterLeaving.setFiles({ name: "late-after-feed.png", mimeType: "image/png", buffer: fixtureAvatarPng });
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.equal(await preview.getAttribute("src"), image);
          assert.equal(await titleInput.inputValue(), title);
          assert.equal(await publish.isEnabled(), true);
        }
      } : null;
      await exerciseSellerListing({ page, origin, moderationUnavailable: true, omitBrand: true,
        verifyEarlierReceipt: sellerReceiptRecoverySmoke || sellerReceiptAccountSwitchSmoke,
        switchRecoveryAccount: sellerReceiptAccountSwitchSmoke ? switchStudioAccount : null,
        switchReviewAccount: studioReviewAccountSwitch ? switchStudioAccount : null,
        exercisePendingPhoto, assertPublishProgress: studioPublishProgress });
      if (sellerReceiptAccountSwitchSmoke || pendingPhotoPublishSmoke || studioPublishProgress || studioReviewAccountSwitch) {
        assert.deepEqual(failures, []);
        return;
      }
      await exerciseCatalogReview({ page, origin });
      assert.deepEqual(failures, []);
      return;
    }
    if (draftAccountBoundary) {
      const button = (name) => page.getByRole("button", { name, exact: true });
      const title = page.getByRole("textbox", { name: "Post title", exact: true });
      const caption = page.getByRole("textbox", { name: "Photo caption", exact: true });
      const open = (name) => Promise.all([page.waitForEvent("filechooser"), button(name).press("Enter")]).then(([picker]) => picker);
      const cancel = async (name) => {
        const picker = await open(name);
        await picker.element().evaluate((input) => input.dispatchEvent(new Event("cancel")));
      };
      const uploadPath = "/storage/v1/object/product-images/";
      const postedId = "00000000-0000-4000-8000-000000000095";
      const calls = { uploadOwners: [], posts: [], queue: 0, review: 0 };
      let hold;
      const held = new Promise((resolve) => { hold = resolve; });
      let start;
      const firstUpload = new Promise((resolve) => { start = resolve; });
      let imageOfSecond;
      const uploadRoute = async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (route.request().method() !== "POST") return route.fallback();
        const owner = path.slice(uploadPath.length).split("/")[0];
        calls.uploadOwners.push(owner);
        const object = path.slice(uploadPath.length);
        if (owner === commerceCreatorId) {
          assert.deepEqual(route.request().postDataBuffer(), png);
          start();
          await held;
        } else {
          assert.equal(owner, commerceBuyerId);
          assert.deepEqual(route.request().postDataBuffer(), fixtureAvatarPng);
          imageOfSecond = origin + "/storage/v1/object/public/product-images/" + object;
        }
        return route.fulfill({ status: 200, json: { Key: "product-images/" + object } });
      };
      const mutations = async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        const path = new URL(route.request().url()).pathname;
        const row = route.request().postDataJSON();
        if (path === "/rest/v1/products") {
          calls.posts.push(row);
          return route.fulfill({ status: 201, json: { id: postedId, catalog_product_id: null, catalog_variant_id: null } });
        }
        if (path === "/rest/v1/product_moderation") {
          assert.equal(row.product_id, postedId);
          calls.queue++;
          return route.fulfill({ status: 201 });
        }
        assert.equal(row.productId, postedId);
        assert.equal(row.imageUrl, imageOfSecond);
        calls.review++;
        return route.fulfill({ status: 200, json: { ok: true } });
      };
      await page.route((url) => url.origin === origin && url.pathname.startsWith(uploadPath), uploadRoute);
      await page.route((url) => url.origin === origin && ["/rest/v1/products", "/rest/v1/product_moderation",
        "/functions/v1/moderate-product-image"].includes(url.pathname), mutations);
      await page.route((url) => url.origin === origin && url.pathname.startsWith("/storage/v1/object/public/product-images/"),
        (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
      await signInFromProfile();
      await page.setViewportSize({ width: 320, height: 620 });
      await page.goto(origin + "/upload");
      await title.fill("First creator’s private workbench");
      await caption.fill("The first draft must not move to anyone else.");
      await button("Category: Home").press("Enter");

      await cancel("Photo Library");
      await visibleText("No photo selected. Your draft is still here.").waitFor();
      await button("Publish to Feed").press("Enter");
      await visibleText("Check the highlighted fields before publishing.").waitFor();
      assert.deepEqual(calls.uploadOwners, []);
      assert.deepEqual(calls.posts, []);

      await (await open("Photo Library")).setFiles({ name: "old.png", mimeType: "image/png", buffer: png });
      await visibleText("Photo Ready").waitFor();
      await cancel("Change photo");
      await visibleText("Kept your current photo.").waitFor();
      assert.equal(await title.inputValue(), "First creator’s private workbench");
      await button("Publish to Feed").press("Enter");
      await firstUpload;

      const auth = await context.newPage();
      try {
        await auth.goto(origin + "/profile");
        await auth.getByText(testerEmail, { exact: true }).waitFor();
        await auth.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
        await visibleText("Sign in to share something you own.").waitFor();
        await auth.getByRole("button", { name: "Sign In", exact: true }).press("Enter");
        await auth.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await auth.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await auth.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await auth.getByText(commerceBuyerEmail, { exact: true }).waitFor();
        await title.waitFor();
        assert.equal(await title.inputValue(), "");
        assert.equal(await caption.inputValue(), "");
        assert.equal(await visibleText("Photo Ready").count(), 0);
        await title.fill("Second creator’s lamp");
        await caption.fill("A separate photo and caption.");
        await button("Category: Home").press("Enter");

        const oldResponse = page.waitForResponse((res) => new URL(res.url()).pathname.startsWith(uploadPath + commerceCreatorId + "/"));
        hold();
        assert.equal((await oldResponse).status(), 200);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await title.inputValue(), "Second creator’s lamp");
        assert.equal(await visibleText("Photo Ready").count(), 0);
        assert.deepEqual(calls.posts, [], "the old photo upload acknowledgement cannot insert a post");
        assert.equal(calls.queue + calls.review, 0);

        await (await open("Photo Library")).setFiles({ name: "new.png", mimeType: "image/png", buffer: fixtureAvatarPng });
        await visibleText("Photo Ready").waitFor();
        const review = page.waitForResponse((r) => new URL(r.url()).pathname === "/functions/v1/moderate-product-image");
        await button("Publish to Feed").press("Enter");
        assert.equal((await review).status(), 200);
        await visibleText("Post saved.").waitFor();
        assert.deepEqual(calls.uploadOwners, [commerceCreatorId, commerceBuyerId]);
        assert.deepEqual(calls.posts, [{ title: "Second creator’s lamp", caption: "A separate photo and caption.",
          user_id: commerceBuyerId, brand: "", price: null, url: null, category: "home", image_url: imageOfSecond,
          catalog_product_id: null, catalog_variant_id: null }]);
        assert.equal(calls.queue, 1);
        assert.equal(calls.review, 1);
        assert.equal(state.signIns, 1);
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(page.url(), origin + "/upload");
        assert.deepEqual(failures, []);
      } finally {
        hold();
        await auth.close();
      }
      return;
    }
    if (uploadValidationSmoke) {
      const writes = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (request.method() === "POST" &&
          (url.pathname === "/rest/v1/products" || url.pathname.startsWith("/storage/v1/object/"))) writes.push(url.pathname);
      });
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.goto(origin + "/upload");
      const title = page.getByRole("textbox", { name: "Post title", exact: true });
      const price = page.getByRole("textbox", { name: "Price (USD)", exact: true });
      const link = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
      const optional = page.getByRole("button", { name: "More details (optional)", exact: true });
      const photo = page.getByRole("button", { name: "Photo Library", exact: true });
      const publish = page.getByRole("button", { name: "Publish to Feed", exact: true });
      const fashion = page.getByRole("button", { name: "Category: Fashion", exact: true });
      const description = (control) => control.evaluate((node) =>
        document.getElementById(node.getAttribute("aria-describedby") ?? "")?.textContent);
      assert.equal(await title.getAttribute("aria-required"), "true");
      assert.equal(await optional.getAttribute("aria-expanded"), "false");
      assert.equal(await price.count(), 0);
      assert.equal(await link.count(), 0);
      const target = await optional.getAttribute("aria-controls");
      assert.ok(target && await page.evaluate((id) => !!document.getElementById(id), target));
      const blocksUnload = () => page.evaluate(() =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
      assert.equal(await blocksUnload(), false, "untouched upload does not warn");
      await title.fill("Unfinished listing");
      assert.equal(await blocksUnload(), true, "a text draft warns before unload");
      await title.click();
      const browserWarning = page.waitForEvent("dialog");
      await page.evaluate(() => { setTimeout(() => window.location.reload(), 0); });
      const dialog = await browserWarning;
      assert.equal(dialog.type(), "beforeunload");
      await dialog.dismiss();
      assert.equal(await title.inputValue(), "Unfinished listing");
      await title.fill("");
      assert.equal(await fashion.getAttribute("aria-pressed"), "false");
      assert.equal(await blocksUnload(), false, "clearing the draft removes the warning");
      await fashion.click();
      assert.equal(await blocksUnload(), true, "an explicit category is part of the draft");
      await optional.press("Enter");
      await price.fill("not a price");
      await link.fill("mailto:fixture@example.invalid");
      await optional.press("Enter");
      await visibleText("Optional details are kept in your draft.").waitFor();
      assert.equal(await price.count(), 0);
      await publish.press("Enter");
      await price.waitFor();
      assert.equal(await optional.getAttribute("aria-expanded"), "true", "a validation error opens the hidden fields");
      await page.getByRole("alert").filter({ hasText: "Check the highlighted fields before publishing." }).waitFor();
      assert.equal(await photo.evaluate((node) => node === document.activeElement), true);
      assert.equal(await description(title), "Post title is required.");
      assert.equal(await description(price), "Enter a price like 29.99, or leave it blank.");
      assert.equal(await description(link), "Enter an HTTP(S) store link, like brand.com/product.");
      assert.match(await description(photo), /Choose or take a photo first/);
      for (const control of [title, price, link]) assert.equal(await control.getAttribute("aria-invalid"), "true");
      await title.fill("Fixture Studio Lamp");
      assert.equal(await title.getAttribute("aria-invalid"), "false");
      assert.equal(await title.getAttribute("aria-describedby"), null);
      assert.equal(await price.inputValue(), "not a price");
      assert.equal(await price.getAttribute("aria-invalid"), "true");
      await price.fill("29.99");
      await link.fill("");
      await publish.click();
      assert.equal(await link.getAttribute("aria-invalid"), "false");
      assert.match(await description(photo), /Choose or take a photo first/);
      assert.equal(await title.inputValue(), "Fixture Studio Lamp");
      const suggestion = page.getByRole("button", { name: "Brand suggestion: Nike", exact: true });
      const alternateBrand = page.getByRole("button", { name: "Brand suggestion: Salomon", exact: true });
      const brandField = page.getByRole("textbox", { name: "Brand", exact: true });
      const other = page.getByRole("button", { name: "Category: Other", exact: true });
      for (const control of [suggestion, fashion, other, photo]) {
        await control.scrollIntoViewIfNeeded();
        const box = await control.boundingBox();
        assert.ok(box && box.height >= 44 && box.width >= 44, "each control keeps a distinct 44 px target");
      }
      assert.equal(await brandField.inputValue(), "");
      assert.notEqual(await brandField.getAttribute("aria-required"), "true");
      assert.equal(await suggestion.getAttribute("aria-pressed"), "false");
      assert.equal(await alternateBrand.getAttribute("aria-pressed"), "false");
      assert.equal(await page.getByRole("button", { name: "Brand suggestion: PENCHANT", exact: true }).count(), 0);
      await suggestion.focus();
      await suggestion.press("Enter");
      assert.equal(await suggestion.getAttribute("aria-pressed"), "true");
      assert.equal(await alternateBrand.getAttribute("aria-pressed"), "false");
      assert.equal(await page.getByRole("textbox", { name: "Brand", exact: true }).inputValue(), "Nike");
      assert.equal(await fashion.getAttribute("aria-pressed"), "true");
      await other.focus();
      await other.press("Enter");
      assert.equal(await other.getAttribute("aria-pressed"), "true");
      assert.equal(await fashion.getAttribute("aria-pressed"), "false");
      const custom = page.getByRole("textbox", { name: "Custom category", exact: true });
      await publish.click();
      assert.equal(await description(custom), "Please choose or specify a category.");
      await custom.fill("Fixture decor");
      assert.equal(await custom.getAttribute("aria-describedby"), null);
      await fashion.click();
      assert.equal(await custom.count(), 0);
      assert.equal(await fashion.getAttribute("aria-pressed"), "true");
      assert.equal(await title.inputValue(), "Fixture Studio Lamp");
      const openPicker = async (control) => (await Promise.all([
        page.waitForEvent("filechooser"), control.press("Enter"),
      ]))[0];
      const cancelPicker = async (control) => {
        const chooser = await openPicker(control);
        await chooser.element().evaluate((input) => input.dispatchEvent(new Event("cancel")));
      };
      await cancelPicker(photo);
      await visibleText("No photo selected. Your draft is still here.").waitFor();
      assert.match(await description(photo), /Choose or take a photo first/);
      assert.equal(await title.inputValue(), "Fixture Studio Lamp");
      const chooser = await openPicker(photo);
      await chooser.setFiles({ name: "listing.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await visibleText("Photo Ready").waitFor();
      const changePhoto = page.getByRole("button", { name: "Change photo", exact: true });
      await cancelPicker(changePhoto);
      await visibleText("Kept your current photo.").waitFor();
      await visibleText("Photo Ready").waitFor();
      const preview = page.locator('img[src^="blob:"]').filter({ visible: true }).first();
      const originalPhoto = await preview.getAttribute("src");
      const unsupported = await openPicker(changePhoto);
      await unsupported.setFiles({ name: "unsupported.svg", mimeType: "image/svg+xml",
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><path d="M0 0h1v1H0z"/></svg>') });
      await page.getByRole("alert").filter({ hasText: "Your current photo was kept." }).waitFor();
      assert.equal(await preview.getAttribute("src"), originalPhoto, "invalid replacement cannot replace the preview");
      assert.equal(await title.inputValue(), "Fixture Studio Lamp");
      assert.deepEqual(writes, [], "choosing and canceling photos do not write remotely");
      const askDiscard = page.getByRole("button", { name: "Discard this local draft", exact: true });
      const keep = page.getByRole("button", { name: "Keep this draft", exact: true });
      const discard = page.getByRole("button", { name: "Discard draft", exact: true });
      await askDiscard.press("Enter");
      await keep.waitFor();
      assert.equal(await keep.evaluate((node) => node === document.activeElement), true);
      await keep.press("Enter");
      assert.equal(await askDiscard.evaluate((node) => node === document.activeElement), true);
      assert.equal(await title.inputValue(), "Fixture Studio Lamp");
      assert.equal(await blocksUnload(), true);
      // The browser fixture can hold a picker result while the draft is
      // cleared. No late preview or write should recreate that draft.
      const delayedPicker = await openPicker(changePhoto);
      await askDiscard.press("Enter");
      await discard.press("Enter");
      await askDiscard.waitFor({ state: "detached" });
      await delayedPicker.setFiles({ name: "late-photo.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await page.getByTestId("file-input").waitFor({ state: "detached" });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await visibleText("Photo Ready").count(), 0);
      assert.equal(await title.inputValue(), "");
      assert.equal(await optional.getAttribute("aria-expanded"), "false");
      assert.equal(await photo.evaluate((node) => node === document.activeElement), true);
      await optional.press("Enter");
      assert.equal(await price.inputValue(), "");
      assert.equal(await link.inputValue(), "");
      assert.equal(await page.getByRole("textbox", { name: "Brand", exact: true }).inputValue(), "");
      await optional.press("Enter");
      assert.equal(await blocksUnload(), false);
      assert.deepEqual(writes, []);
      assert.deepEqual(failures, []);
      return;
    }
    if (stagingGuestListingSmoke) {
      const listingUrl = origin + "/" + productId;
      state.failCatalog = true;
      await page.goto(listingUrl);
      const retry = page.getByRole("button", { name: "Retry listing", exact: true });
      await retry.waitFor();
      assert.equal(await page.getByRole("button", { name: "Sign in", exact: true }).count(), 0);

      state.failCatalog = false;
      state.denyGuestCatalog = true;
      await retry.click();
      await page.getByRole("alert").filter({ hasText: "Sign in to view this Staging listing" }).waitFor();
      assert.equal(await retry.count(), 0);
      assert.equal(await page.getByRole("button", { name: "Save product", exact: true }).count(), 0);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("listing") === productId);
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(listingUrl);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      await page.getByRole("button", { name: "Save product", exact: true }).waitFor();
      assert.equal(state.saveWrites, 0, "sign-in must not save the listing automatically");
      assert.deepEqual(failures, []);
      return;
    }
    if (stagingSetupAccountBoundary) {
      state.denyGuestCatalog = true;
      state.strictOnboardingProductMinimum = true;
      if (stagingSetupMediaAccountBoundary) {
        state.blockedSetupMediaPath = [...commercePhotos.keys()][4];
        assert.ok(state.blockedSetupMediaPath);
      }
      const button = (name) => page.getByRole("button", { name, exact: true });
      const form = () => page.getByRole("heading", { name: "What are you into?", exact: true });
      const next = button("Continue to product picks");
      const cards = () => page.getByRole("button", { name: /^Select Fixture / });
      const marked = () => page.getByRole("button", { name: /^Deselect Fixture / });
      const openSetup = async (email) => {
        await page.goto(origin + "/sign-in?search=1");
        await page.getByPlaceholder("Email", { exact: true }).fill(email);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await button("Sign in").press("Enter");
        await page.waitForURL(origin + "/onboarding?search=1");
      };
      const chooseCategories = async () => {
        await form().waitFor();
        assert.equal(await page.getByRole("button", { name: /^Deselect / }).count(), 0);
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().press("Enter");
        await next.press("Enter");
        await cards().first().waitFor();
      };
      await openSetup(testerEmail);
      await chooseCategories();
      for (let i = 0; i < 4; i++) await cards().first().press("Enter");
      assert.equal(await marked().count(), 4);
      const firstDraft = structuredClone(state.onboardingProgress);
      assert.equal(firstDraft.status, "in_progress");
      assert.deepEqual(firstDraft.selected_product_ids, []);
      const docStart = await page.evaluate(() => performance.timeOrigin);
      let releaseOldImage;
      try {
        if (stagingSetupMediaAccountBoundary) {
          const unavailable = button("Photo unavailable: Fixture Onboarding Extra 3");
          await unavailable.waitFor();
          const released = new Promise((resolve) => { releaseOldImage = resolve; });
          let began;
          const requested = new Promise((resolve) => { began = resolve; });
          state.holdSetupMediaReply = () => { began(); return released; };
          await button("Retry unavailable photos").press("Enter");
          await requested;
          await visibleText("Retrying unavailable photos…").waitFor();
        }
        await button("Sign out").press("Enter");
        await page.waitForURL(origin + "/");
        if (stagingSetupMediaAccountBoundary) {
          await visibleText("Sign in to browse Staging").waitFor();
          await button("Sign in").press("Enter");
          await page.waitForURL(origin + "/sign-in");
          await page.getByPlaceholder("Email", { exact: true }).fill(returnOtherCreatorEmail);
          await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await button("Sign in").press("Enter");
          await page.waitForURL((url) => url.pathname === "/onboarding");
        } else {
          await openSetup(returnOtherCreatorEmail);
        }
        await chooseCategories();
      } finally {
        releaseOldImage?.();
      }
      if (stagingSetupMediaAccountBoundary) {
        assert.equal(await page.evaluate(() => performance.timeOrigin), docStart, "account switch stays in the same app document");
        const unavailable = button("Photo unavailable: Fixture Onboarding Extra 3");
        await unavailable.waitFor();
        assert.equal(await marked().count(), 0);
        const retry = button("Retry unavailable photos");
        const path = state.blockedSetupMediaPath;
        const waitForImage = () => page.waitForResponse((reply) => new URL(reply.url()).pathname === path);
        const firstRetry = waitForImage();
        await retry.press("Enter");
        assert.equal((await firstRetry).status(), 503);
        await unavailable.waitFor();
        await retry.waitFor();
        assert.equal(await marked().count(), 0, "both attempts are local to the current viewer");
        assert.equal(state.onboardingCompletionAttempts, 0);
        state.blockedSetupMediaPath = null;
        const secondRetry = waitForImage();
        await retry.press("Enter");
        assert.equal((await secondRetry).status(), 200);
        await cards().nth(4).waitFor();
        assert.equal(await retry.count(), 0, "an earlier viewer’s attempt does not exhaust the new viewer’s budget");
      }
      assert.equal(await marked().count(), 0);
      assert.equal(state.secondSetupProgress.user_id, sellerId);
      assert.deepEqual(state.onboardingProgress, firstDraft);
      for (let i = 0; i < 5; i++) await cards().first().press("Enter");
      await button("Continue to summary").press("Enter");
      await button("Enter PENCHANT").press("Enter");
      await page.waitForURL(origin + (stagingSetupMediaAccountBoundary ? "/" : "/search"));
      if (stagingSetupMediaAccountBoundary) assert.equal(state.settledOldSetupMedia, true);
      assert.equal(state.secondSetupProgress.status, "completed");
      assert.deepEqual(state.onboardingProgress, firstDraft);
      assert.equal(state.secondSetupSignIns, 1);
      await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
      await button("Sign Out").press("Enter");
      await button("Sign In").waitFor();
      await openSetup(testerEmail);
      await cards().first().waitFor();
      assert.equal(await marked().count(), 0, "a different account cannot populate first viewer’s draft");
      assert.deepEqual(state.onboardingProgress, firstDraft);
      assert.equal(state.signIns, 2);
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.saveWrites + state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (stagingGuestSearchSmoke) {
      if (stagingLedgerNarrowSetup) await page.setViewportSize({ width: 320, height: 530 });
      const setupLedgerWrites = [];
      const ledgerHeading = page.getByRole("heading", { name: "PENCHANT Ledger", exact: true });
      const ledgerInput = page.getByRole("textbox", { name: "Your feedback", exact: true });
      if (stagingLedgerGuestSetup) {
        await page.route((url) => url.origin === origin && /^\/rest\/v1\/rpc\/(new_ledger_request_id|accept_ledger_feedback)$/.test(url.pathname), (route) => {
          setupLedgerWrites.push(route.request().method());
          return route.fulfill({ status: 400, json: { message: "No unsolicited feedback is expected" } });
        });
      }
      let releaseSpare;
      const sparePhotoId = "00000000-0000-4000-8000-000000001503";
      if (stagingSparePhotoHeld) {
        state.slowSpareReply = new Promise((resolve) => { releaseSpare = resolve; });
        state.collectionAdditions = [{
          id: sparePhotoId, title: "Workshop spare picture", category: "home", brand: null, price: null,
          url: null, image_url: origin + "/fixture-slow-spare-photo.png", user_id: sellerId,
          product_moderation: { status: "approved", is_hidden: false, is_blurred: false },
        }];
      }
      state.denyGuestCatalog = true;
      if (guestOnboardingReturnSmoke) state.strictOnboardingProductMinimum = true;
      if (stagingSparseGateSmoke) state.sparseSetupPhotos = true;
      if (stagingReviewedGateSmoke) state.withheldFifthSetupPhoto = "pending";
      await page.goto(origin + "/search");
      const gate = page.getByRole("alert").filter({ hasText: "Sign in to search Staging photos" });
      await gate.waitFor();
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill("guest-only lamp term");
      await page.getByRole("button", { name: "Filter results to photos", exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Retry photo search", exact: true }).count(), 0);
      if (stagingLedgerGuestSetup) {
        await page.getByRole("button", { name: "Ledger", exact: true }).press("Enter");
        await ledgerHeading.waitFor();
        assert.equal(await ledgerInput.count(), 0);
        const guestSignIn = page.getByRole("button", { name: "Sign in to send feedback", exact: true });
        if (stagingLedgerNarrowSetup) {
          await guestSignIn.scrollIntoViewIfNeeded();
          const tap = await guestSignIn.boundingBox();
          assert.ok(tap && tap.width >= 44 && tap.height >= 44 && tap.x >= 0 && tap.x + tap.width <= 320,
            "the guest sign-in control is reachable and fits the narrow viewport");
          await guestSignIn.tap();
        } else await guestSignIn.press("Enter");
      } else await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
      await page.waitForURL(origin + "/sign-in?search=1");
      await visibleText("After signing in, you’ll return to Search.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (guestOnboardingReturnSmoke) {
        await page.waitForURL(origin + "/onboarding?search=1");
        if (stagingLedgerGuestSetup) {
          assert.equal(await ledgerHeading.count(), 0);
          assert.deepEqual(setupLedgerWrites, []);
        }
        await visibleText("What are you into?").waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        const candidates = page.getByRole("button", { name: /^Select Fixture / });
        const summary = page.getByRole("button", { name: "Continue to summary", exact: true });
        const photoCount = (count) => page.waitForFunction((total) =>
          new Set([...document.images].filter((image) => image.src.includes("/fixture-commerce/") &&
            image.complete && image.naturalWidth === 320 && image.naturalHeight === 400).map((image) => image.src)).size === total, count);
        const tooFew = page.getByRole("alert").filter({ hasText: "Setup needs 5 eligible photos." });
        if (stagingSparseGateSmoke || stagingReviewedGateSmoke) {
          await tooFew.waitFor();
          await candidates.nth(3).waitFor();
          assert.equal(await candidates.count(), 4);
          await photoCount(4);
          assert.equal(await summary.isDisabled(), true);
        } else if (stagingFirstViewSmoke) await photoCount(5);
        if (stagePhotoOnlySetup) {
          // Decoded DOM images and React's load acknowledgement are distinct.
          await candidates.nth(4).waitFor();
          assert.equal(await candidates.count(), 5);
          assert.equal(await candidates.getByText("PENCHANT", { exact: true }).count(), 0, "don’t invent a brand for an unbranded photo");
        } else if (stagingFirstViewSmoke) {
          await candidates.getByText("Fixture Outfitters", { exact: true }).first().waitFor();
        }
        if (stagingSparePhotoHeld) {
          const waiting = page.getByRole("button", { name: "Loading photo: Workshop spare picture", exact: true });
          await waiting.waitFor();
          assert.equal(await waiting.isDisabled(), true);
          assert.ok(state.sparePhotoReads > 0);
          assert.equal(state.sparePhotoReleased, undefined);
        }
        const chosen = page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true });
        const allChosen = page.getByRole("button", { name: /^Deselect Fixture / });
        const refreshedPicks = page.getByRole("button", { name: "Refresh photo picks", exact: true });
        if (stagingCurrentPicksSmoke) {
          await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).press("Enter");
          for (let i = 1; i < 4; i++) await candidates.first().press("Enter");
          await chosen.waitFor();
          assert.equal(await allChosen.count(), 4);
          assert.deepEqual(state.onboardingProgress.selected_product_ids, [], "picks are still local to the open step");
          const currentDocument = await page.evaluate(() => performance.timeOrigin);
          state.fillOnboardingCatalog = true;
          await refreshedPicks.press("Enter");
          await page.getByRole("button", { name: /^Select New Setup Fixture / }).first().waitFor();
          await refreshedPicks.and(page.locator(":focus")).waitFor();
          assert.equal(await page.evaluate(() => performance.timeOrigin), currentDocument);
          await chosen.waitFor();
          assert.equal(await allChosen.count(), 4);
          state.withdrawSetupPhotoId = productId;
          await refreshedPicks.press("Enter");
          await refreshedPicks.and(page.locator(":focus")).waitFor();
          await chosen.waitFor({ state: "hidden" });
          assert.equal(await allChosen.count(), 3);
          assert.equal(await summary.isDisabled(), true);
          assert.equal(state.saveWrites, 0);
          state.fillOnboardingCatalog = false;
          state.withdrawSetupPhotoId = null;
          await refreshedPicks.press("Enter");
          await photoCount(5);
          await chosen.waitFor();
          assert.equal(await allChosen.count(), 4);
        } else {
          for (let i = 0; i < 4; i++) await candidates.first().press("Enter");
        }
        assert.equal(await summary.isDisabled(), true);
        assert.equal(state.onboardingCompletionAttempts, 0);
        if (stagingSparseGateSmoke || stagingReviewedGateSmoke) {
          assert.equal(await page.getByRole("button", { name: /^Deselect Fixture / }).count(), 4);
          if (stagingReviewedGateSmoke) {
            state.withheldFifthSetupPhoto = "covered";
            const checked = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/products");
            await page.getByRole("button", { name: "Check for photos", exact: true }).press("Enter");
            assert.equal((await checked).status(), 200);
            await tooFew.waitFor();
            assert.equal(await page.getByRole("button", { name: /^Deselect Fixture / }).count(), 4);
            assert.equal(await summary.isDisabled(), true);
          }
          state.withheldFifthSetupPhoto = null;
          state.sparseSetupPhotos = false;
          await page.getByRole("button", { name: "Check for photos", exact: true }).press("Enter");
          await photoCount(5);
          await tooFew.waitFor({ state: "hidden" });
          assert.equal(await page.getByRole("button", { name: /^Deselect Fixture / }).count(), 4);
          assert.equal(await summary.isDisabled(), true, "only an intentional fifth pick can advance");
        }
        await candidates.first().press("Enter");
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        if (stagePhotoOnlySetup) {
          await visibleText("5 photos").waitFor();
          assert.equal(await visibleText("BRANDS THAT CAUGHT YOUR EYE").count(), 0);
        }
        const enter = page.getByRole("button", { name: "Enter PENCHANT", exact: true });
        if (stagingPhotoReviewRace) {
          const reads = state.catalogReads;
          state.withdrawDuringSetupCompletion = true;
          await enter.press("Enter");
          await tooFew.waitFor();
          await visibleText("Review your photo choices before finishing setup.").waitFor();
          assert.ok(state.catalogReads > reads, "a rejected completion rereads availability automatically");
          assert.equal(state.onboardingCompletionAttempts, 1);
          assert.equal(state.onboardingCompletions, 0);
          assert.equal(await page.getByRole("button", { name: /^Deselect Fixture / }).count(), 4);
          assert.equal(await summary.isDisabled(), true);
          assert.equal(state.saveWrites + state.shopClicks, 0);
          state.withheldFifthSetupPhoto = null;
          await page.getByRole("button", { name: "Check for photos", exact: true }).press("Enter");
          await photoCount(5);
          await tooFew.waitFor({ state: "hidden" });
          assert.equal(state.onboardingCompletionAttempts, 1, "catalog recovery doesn't complete setup by itself");
          await summary.press("Enter");
          await enter.waitFor();
          assert.equal(state.onboardingCompletionAttempts, 1, "review doesn't automatically replay completion");
        }
        await enter.press("Enter");
      }
      await page.waitForURL(origin + "/search");
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      if (stagingSparePhotoHeld) {
        assert.equal(state.sparePhotoReleased, undefined, "five loaded selections do not wait for the extra thumbnail");
        assert.equal(state.onboardingProgress.selected_product_ids.includes(sparePhotoId), false);
        releaseSpare();
      }
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await gate.waitFor({ state: "hidden" });
      assert.equal(await search.inputValue(), "");
      assert.equal(state.saveWrites, 0);
      if (stagingLedgerGuestSetup) {
        assert.equal(await ledgerHeading.count(), 0);
        assert.deepEqual(setupLedgerWrites, []);
        await page.getByRole("button", { name: "Ledger", exact: true }).press("Enter");
        await visibleText("Feedback about: Search").waitFor();
        assert.equal(await ledgerInput.inputValue(), "");
        const close = page.getByRole("button", { name: "Close", exact: true });
        if (stagingLedgerNarrowSetup) {
          const send = page.getByRole("button", { name: "Send privately", exact: true });
          for (const control of [send, close]) {
            await control.scrollIntoViewIfNeeded();
            const tap = await control.boundingBox();
            assert.ok(tap && tap.width >= 44 && tap.height >= 44 && tap.x >= 0 && tap.x + tap.width <= 320);
          }
          const draft = ("The fixture loading control was hard to find. ").repeat(15).trim();
          await ledgerInput.fill(draft);
          await page.setViewportSize({ width: 320, height: 310 });
          await close.scrollIntoViewIfNeeded();
          await close.tap();
          const keep = page.getByRole("button", { name: "Keep editing", exact: true });
          await keep.scrollIntoViewIfNeeded();
          const keepBounds = await keep.boundingBox();
          assert.ok(keepBounds && keepBounds.width >= 44 && keepBounds.height >= 44 &&
            keepBounds.x >= 0 && keepBounds.x + keepBounds.width <= 320);
          await keep.tap();
          assert.equal(await ledgerInput.inputValue(), draft);
          await close.scrollIntoViewIfNeeded();
          await close.tap();
          await page.getByRole("button", { name: "Discard draft", exact: true }).tap();
          await page.setViewportSize({ width: 320, height: 530 });
        } else await close.press("Enter");
        await ledgerHeading.waitFor({ state: "hidden" });
        assert.deepEqual(setupLedgerWrites, []);
      }
      if (stagingFirstViewSmoke) {
        assert.equal(state.onboardingCompletionAttempts, stagingPhotoReviewRace ? 2 : 1);
        assert.equal(state.onboardingProgress.selected_product_ids.length, 5);
        await search.fill(fixtureTitle);
        await page.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
        const photo = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
        await photo.press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
        await page.waitForFunction(() => [...document.images].some((image) =>
          image.src.includes("/fixture-commerce/") && image.complete && image.naturalWidth === 320));
        assert.equal(state.saveWrites, 0, "setup selections and opening a photo do not Save it");
        if (stagePhotoOnlySetup) {
          assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
          assert.equal(await page.getByRole("button", { name: /^Browse brand:/ }).count(), 0);
        }
        const [saved] = await Promise.all([
          page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/product_saves" &&
            reply.request().method() === "POST"),
          page.getByRole("button", { name: "Save product", exact: true }).press("Enter"),
        ]);
        assert.equal(saved.status(), 201);
        await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
        await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await page.waitForURL(origin + "/profile");
        const savedPhoto = page.getByRole("button", { name: `Remove ${fixtureTitle} from Saved`, exact: true });
        await savedPhoto.waitFor();
        await page.reload();
        await savedPhoto.waitFor();
        assert.equal(state.saveWrites, 1, "reopening does not replay the Save");
        assert.equal(state.signIns, 1, "reopening uses the existing session");
        assert.equal(state.shopClicks, 0, "setting up or finding a photo never opens a retailer");
      }
      assert.deepEqual(setupLedgerWrites, []);
      assert.deepEqual(failures, []);
      return;
    }
    if (stagingGuestFeedSmoke) {
      state.denyGuestCatalog = true;
      if (stagingGuestFollowingReturn) state.followingSeller = true;
      await page.goto(origin);
      await page.getByRole("alert").filter({ hasText: "Sign in to browse Staging" }).waitFor();
      if (stagingGuestFollowingReturn) {
        await page.getByRole("tab", { name: "Following feed", exact: true }).press("Enter");
      }
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + (stagingGuestFollowingReturn ? "/sign-in?following=1" : "/sign-in"));
      if (stagingGuestFollowingReturn) await visibleText("After signing in, you’ll return to Following.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + (stagingGuestFollowingReturn ? "/?following=1" : "/"));
      await visibleText(fixtureTitle).waitFor();
      if (stagingGuestFollowingReturn) {
        const following = page.getByRole("tab", { name: "Following feed", exact: true });
        assert.equal(await following.getAttribute("aria-selected"), "true");
        assert.equal(await visibleText(otherFixtureTitle).count(), 0, "Following does not fall back to unrelated posts");
        await page.reload();
        await visibleText(fixtureTitle).waitFor();
        assert.equal(await following.getAttribute("aria-selected"), "true");
        assert.equal(state.followWrites, 0);
      }
      assert.equal(await visibleText("Sign in to browse Staging").count(), 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (stagingIndicatorSmoke) {
      await page.goto(origin);
      await visibleText("Staging test build").waitFor();
      await visibleText("Started from 0123456789ab").waitFor();
      await page.goto(origin + "/sign-in");
      await visibleText("Staging test build").waitFor();
      await visibleText("Started from 0123456789ab").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).waitFor();
      await page.goto(origin + "/upload");
      await visibleText("Staging test build").waitFor();
      await visibleText("Started from 0123456789ab").waitFor();
      assert.deepEqual(failures, []);
      return;
    }
    if (departmentReturnSmoke) {
      const directory = origin + "/categories";
      await page.setViewportSize({ width: 320, height: 600 });
      await page.goto(directory);
      const categoriesHeading = page.getByRole("heading", { name: "CATEGORIES", exact: true, level: 1 });
      await categoriesHeading.waitFor();
      const fashion = page.getByRole("button", { name: "Browse Fashion category", exact: true });
      const shoes = page.getByRole("button", { name: "Browse Shoes category", exact: true });
      const size = async (control) => {
        await control.waitFor();
        const box = await control.boundingBox();
        assert.ok(box);
        return box;
      };
      const narrow = await size(fashion);
      const second = await size(shoes);
      assert.ok(narrow.width >= 270 && second.y >= narrow.y + narrow.height, "narrow cards use one column");
      await fashion.getByText("Fashion", { exact: true }).evaluate((node) => { node.style.fontSize = "42px"; });
      const largeTitle = await size(fashion.getByText("Fashion", { exact: true }));
      const largeCard = await size(fashion);
      assert.ok(largeTitle.y + largeTitle.height <= largeCard.y + largeCard.height, "larger text fits inside the card");
      await page.setViewportSize({ width: 760, height: 700 });
      await page.waitForFunction(() => {
        const controls = document.querySelectorAll('[aria-label="Browse Fashion category"], [aria-label="Browse Shoes category"]');
        return controls.length === 2 && controls[0].getBoundingClientRect().y === controls[1].getBoundingClientRect().y;
      });
      await page.setViewportSize({ width: 320, height: 600 });
      const filter = page.getByPlaceholder("Search categories & departments...", { exact: true });
      await filter.fill("  jéwelry  ");
      const tile = page.getByRole("button", { name: "Browse Accessories category", exact: true });
      const viewAll = page.getByRole("button", { name: "Browse all photos", exact: true });
      const allTarget = await size(viewAll);
      assert.ok(allTarget.width >= 44 && allTarget.height >= 44 && allTarget.x + allTarget.width <= 320);
      for (const [control, path] of [[tile, "/category/accessories"], [viewAll, "/category/all"]]) {
        const target = await control.getAttribute("id");
        assert.ok(target);
        await control.press("Enter");
        await page.waitForURL(origin + path);
        await page.getByRole("button", { name: "Back from category", exact: true }).press("Enter");
        await page.waitForURL(directory);
        await page.waitForFunction((id) => document.activeElement?.id === id, target);
        assert.equal(await filter.inputValue(), "  jéwelry  ");
      }
      assert.equal(await page.getByRole("button", { name: "Browse Electronics category", exact: true }).count(), 0);
      await page.getByRole("button", { name: "Clear search text", exact: true }).press("Enter");
      assert.equal(await filter.inputValue(), "");
      assert.equal(await filter.evaluate((node) => node === document.activeElement), true);
      await filter.fill("missing-department-472");
      const clearFilter = page.getByRole("button", { name: "Clear Filter", exact: true });
      const clearTarget = await clearFilter.boundingBox();
      assert.ok(clearTarget && clearTarget.height >= 44);
      await clearFilter.press("Enter");
      await page.getByRole("button", { name: "Browse Electronics category", exact: true }).waitFor();
      assert.equal(await filter.inputValue(), "");
      assert.equal(await filter.evaluate((node) => node === document.activeElement), true);
      const emptyDepartment = origin + "/category/automotive";
      await page.goto(emptyDepartment);
      await page.getByRole("heading", { name: "AUTOMOTIVE", level: 1, exact: true }).waitFor();
      await visibleText("No Automotive posts yet").waitFor();
      const browseAll = page.getByRole("button", { name: "Browse all photos", exact: true });
      const browseTarget = await size(browseAll);
      assert.ok(browseTarget.width >= 44 && browseTarget.height >= 44);
      const browseId = await browseAll.getAttribute("id");
      assert.ok(browseId);
      await browseAll.press("Enter");
      await page.waitForURL(origin + "/category/all");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      const backFromAll = page.getByRole("button", { name: "Back from category", exact: true });
      assert.ok((await size(backFromAll)).height >= 44);
      await backFromAll.press("Enter");
      await page.waitForURL(emptyDepartment);
      await page.waitForFunction((id) => document.activeElement?.id === id, browseId);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (searchMissingReturnSmoke) {
      await page.setViewportSize({ width: 320, height: 580 });
      await signInFromProfile();
      await page.getByRole("tab", { name: /Search$/ }).click();
      await page.waitForURL(origin + "/search");
      const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      const products = page.getByRole("button", { name: "Filter results to photos", exact: true });
      const listing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const remaining = page.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true });
      await search.fill("Fixture Trail");
      await products.press("Enter");
      const priceOrder = page.getByRole("button", { name: "Sort photo results: Price: low to high", exact: true });
      await priceOrder.press("Enter");
      assert.equal(await priceOrder.getAttribute("aria-pressed"), "true");
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "View creator profile", exact: true }).press("Enter");
      await page.waitForURL(origin + "/seller/" + sellerId);
      await page.getByRole("button", { name: "Block creator", exact: true }).press("Enter");
      await visibleText("Creator blocked. Their posts are hidden for you.").waitFor();
      await page.getByRole("button", { name: "Back from creator", exact: true }).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await visibleText("Photo unavailable").waitFor();
      assert.equal(await page.getByRole("button", { name: "Open store link", exact: true }).count(), 0);
      const unavailableBack = page.getByRole("button", { name: "Back from listing", exact: true });
      await page.waitForFunction((id) => document.activeElement?.id === id, await unavailableBack.getAttribute("id"));
      if (searchMissingActionSmoke) {
        await page.getByRole("button", { name: "Find another photo", exact: true }).press("Enter");
      } else {
        await unavailableBack.press("Enter");
      }
      await page.waitForURL(origin + "/search");
      await remaining.waitFor();
      assert.equal(await listing.count(), 0);
      assert.equal(await search.inputValue(), "Fixture Trail", "returning must preserve the original search text");
      assert.equal(await products.getAttribute("aria-pressed"), "true");
      await page.waitForFunction(() => document.activeElement?.tagName === "INPUT", undefined, { timeout: 4000 });
      assert.equal(await search.evaluate((field) => field === document.activeElement), true,
        "keyboard Back must land on the search field if the original result disappeared");

      // The fallback must not break ordinary Back to a result that survives.
      const remainingId = await remaining.getAttribute("id");
      await remaining.press("Enter");
      await page.waitForURL(origin + "/" + otherProductId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
      await page.waitForURL(origin + "/search");
      await page.waitForFunction((id) => document.activeElement?.id === id, remainingId);
      assert.equal(await search.inputValue(), "Fixture Trail");
      await page.getByRole("tab", { name: /Profile$/ }).click();
      const manage = page.getByRole("button", { name: `Manage block for ${sellerName}`, exact: true });
      const sellerBack = page.getByRole("button", { name: "Back from creator", exact: true });
      // Profile was visited earlier as well. Wait for this tab activation before
      // exercising the keyboard target rather than pressing a stale screen.
      await page.waitForURL(origin + "/profile");
      await manage.scrollIntoViewIfNeeded();
      await manage.focus();
      assert.equal(await manage.evaluate((element) => document.activeElement === element), true);
      await manage.press("Enter");
      await page.waitForURL(origin + "/seller/" + sellerId);
      await sellerBack.press("Enter");
      await page.waitForURL(origin + "/profile");
      await manage.waitFor();
      await page.waitForFunction((label) => document.activeElement?.getAttribute("aria-label") === label,
        `Manage block for ${sellerName}`, { timeout: 4000 });
      await manage.press("Enter");
      await page.waitForURL(origin + "/seller/" + sellerId);
      await page.getByRole("button", { name: "Unblock creator", exact: true }).press("Enter");
      await listing.waitFor();
      await sellerBack.press("Enter");
      await page.waitForURL(origin + "/profile");
      await manage.waitFor({ state: "detached" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Recently Viewed",
        undefined, { timeout: 4000 });
      await page.getByRole("tab", { name: /Search$/ }).click();
      await page.waitForURL(origin + "/search");
      await listing.waitFor();
      assert.equal(await search.inputValue(), "Fixture Trail");
      assert.equal(await products.getAttribute("aria-pressed"), "true");
      assert.equal(await priceOrder.getAttribute("aria-pressed"), "true", "unblocking restores the chosen sort");
      assert.equal(state.blockWrites, 1);
      assert.equal(state.unblockWrites, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.followWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerMissingActionSmoke) {
      await page.setViewportSize({ width: 320, height: 580 });
      await page.goto(origin + "/search");
      const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      const sellers = page.getByRole("button", { name: "Filter results to creators", exact: true });
      const row = page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true });
      const another = page.getByRole("button", { name: "Open creator Fixture Supply", exact: true });
      await search.fill("Fixture");
      await sellers.press("Enter");
      await row.waitFor();
      await another.waitFor();

      // Model a stale result: the seller has gone by the time the profile loads.
      await page.route((url) => url.origin === origin &&
        ["/rest/v1/user_profiles", "/rest/v1/products"].includes(url.pathname) &&
        url.searchParams.get("user_id") === `eq.${sellerId}`, (route) => route.fulfill({ json: [] }));
      const sourceId = await row.getAttribute("id");
      await row.press("Enter");
      await page.waitForURL(origin + "/seller/" + sellerId);
      await page.getByRole("alert").filter({ hasText: "Creator not found" }).waitFor();
      await page.getByRole("button", { name: "Go to Search", exact: true }).press("Enter");
      await page.waitForURL(origin + "/search");
      await search.waitFor();
      assert.equal(await search.inputValue(), "Fixture", "the seller shortcut should preserve the original query");
      assert.equal(await sellers.getAttribute("aria-pressed"), "true");
      await another.waitFor();
      await page.waitForFunction((id) => document.activeElement?.id === id, sourceId);
      const cold = await context.newPage();
      try {
        await cold.setViewportSize({ width: 320, height: 580 });
        cold.on("pageerror", (error) => failures.push(error.message));
        await cold.goto(origin + "/seller/" + missingSellerId);
        await cold.getByRole("alert").filter({ hasText: "Creator not found" }).waitFor();
        await cold.getByRole("button", { name: "Go to Search", exact: true }).press("Enter");
        await cold.waitForURL(origin + "/search");
        const coldSearch = cold.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
        await coldSearch.waitFor();
        assert.equal(await coldSearch.inputValue(), "");
        await cold.getByText("EXPLORE", { exact: true }).waitFor();
        await coldSearch.fill(fixtureTitle);
        await cold.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      } finally {
        await cold.close();
      }
      assert.equal(state.followWrites, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (searchBrowseReturnSmoke) {
      await page.goto(origin + "/search");
      await page.setViewportSize({ width: 320, height: 640 });
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      const roundTrip = async ({ filter, text, label, type }) => {
        const selected = page.getByRole("button", { name: `Filter results to ${filter}`, exact: true });
        await search.fill(text);
        await selected.click();
        const result = page.getByRole("button", { name: label, exact: true });
        const id = await result.getAttribute("id");
        assert.ok(id);
        await result.press("Enter");
        await page.waitForURL((url) => url.pathname.startsWith(`/${type}/`));
        await page.getByRole("button", { name: `Back from ${type === "seller" ? "creator" : type}`, exact: true }).press("Enter");
        await page.waitForURL(origin + "/search");
        await page.waitForFunction((target) => document.activeElement?.id === target, id);
        assert.equal(await selected.getAttribute("aria-pressed"), "true");
        assert.equal(await search.inputValue(), text);
      };
      await roundTrip({ filter: "categories", text: "jewelry", label: "Browse category: Accessories", type: "category" });
      await roundTrip({ filter: "brands", text: "Fixture", label: `Browse brand: ${sellerName}`, type: "brand" });
      await roundTrip({ filter: "creators", text: "Fixture", label: `Open creator ${sellerName}`, type: "seller" });
      assert.equal(state.followWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (replacedGridPhotoRace) {
      const previousImage = origin + "/fixture-grid-old.png";
      const replacementImage = origin + "/fixture-grid-current.png";
      let replaced = false;
      let holdOldRetry = false;
      let observeRetry;
      let releaseRetry;
      let settleRetry;
      const retryObserved = new Promise((resolve) => { observeRetry = resolve; });
      const retryGate = new Promise((resolve) => { releaseRetry = resolve; });
      const oldSettled = new Promise((resolve) => { settleRetry = resolve; });
      await page.route(previousImage, async (route) => {
        const retrying = holdOldRetry;
        if (retrying) {
          observeRetry();
          await retryGate;
        }
        try {
          await route.fulfill({ status: 503, headers: { "Cache-Control": "no-store" }, body: "Synthetic old image unavailable" });
          if (retrying) settleRetry("returned");
        } catch (error) {
          if (!retrying || !replaced) throw error;
          settleRetry("superseded");
        }
      });
      await page.route(replacementImage, (route) =>
        route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        const rows = await response.json();
        return route.fulfill({ response, json: rows.map((row) => row.id === productId ? {
          ...row, image_url: replaced ? replacementImage : previousImage,
          product_moderation: { status: "approved", is_blurred: false, is_hidden: false },
        } : row) });
      });
      try {
        await page.goto(origin + "/search");
        const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
        await search.fill(fixtureTitle);
        const photos = page.getByRole("button", { name: "Filter results to photos", exact: true });
        await photos.press("Enter");
        const card = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
        const retry = page.getByRole("button", { name: `Retry photo for ${fixtureTitle}`, exact: true });
        await card.getByText("Couldn’t load this photo.", { exact: true }).waitFor();
        holdOldRetry = true;
        await retry.press("Enter");
        await retryObserved;
        await retry.waitFor();
        replaced = true;
        await page.getByRole("button", { name: "Refresh photo results", exact: true }).press("Enter");
        const replacement = card.locator('img[src$="/fixture-grid-current.png"]');
        await replacement.evaluate((image) => image.decode());
        await search.and(page.locator(":focus")).waitFor();
        releaseRetry();
        assert.ok(["returned", "superseded"].includes(await oldSettled));
        await replacement.evaluate((image) => image.decode());
        assert.equal(await retry.count(), 0);
        assert.equal(await card.getByText("Couldn’t load this photo.", { exact: true }).count(), 0);
        assert.equal(await search.inputValue(), fixtureTitle);
        assert.equal(await photos.getAttribute("aria-pressed"), "true");
        assert.equal(await search.evaluate((field) => field === document.activeElement), true);
        assert.equal(page.url(), origin + "/search");
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        releaseRetry();
      }
      return;
    }

    if (searchFreshAccountBoundary) {
      await signInFromProfile();
      await page.goto(origin + "/search");
      const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      const original = "Unindexed Chalkline";
      await search.fill(original);
      await search.press("Enter");
      await visibleText(`No results for “${original.toLowerCase()}”`).waitFor();
      const authTab = await context.newPage();
      const catalog = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      let release;
      let observed;
      let holdNext = false;
      const gate = new Promise((resolve) => { release = resolve; });
      const started = new Promise((resolve) => { observed = resolve; });
      const holdOriginalReply = async (route) => {
        if (!holdNext || route.request().method() !== "GET") return route.fallback();
        holdNext = false;
        const response = await route.fetch({ maxRedirects: 0 });
        assert.equal(response.status(), 200);
        const photos = await response.json();
        assert.match(route.request().headers().authorization ?? "", /local-fixture-not-a-signature$/);
        observed(route.request());
        await gate;
        return route.fulfill({ response, json: photos.filter((photo) => photo.id === productId) });
      };
      await page.route(catalog, holdOriginalReply);
      try {
        await authTab.goto(origin + "/profile");
        await authTab.getByText(testerEmail, { exact: true }).waitFor();
        holdNext = true;
        await page.getByRole("button", { name: "Check for new photos", exact: true }).press("Enter");
        const stale = await started;
        const received = page.waitForResponse((response) => response.request() === stale);
        await visibleText("Checking photo results…").waitFor();
        await authTab.getByRole("button", { name: "Sign Out", exact: true }).click();
        await authTab.getByText("You’re not signed in.", { exact: true }).waitFor();
        await page.waitForFunction(() => document.querySelector('[placeholder="Photos, creators, categories, brands"]')?.value === "");
        assert.equal(await page.getByRole("button", { name: `Use recent search: ${original}`, exact: true }).count(), 0);
        await authTab.getByText("Sign In", { exact: true }).click();
        await authTab.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await authTab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await authTab.getByRole("button", { name: "Sign in", exact: true }).click();
        await authTab.getByText(commerceBuyerEmail, { exact: true }).waitFor();
        await search.fill(otherFixtureTitle);
        const photos = page.getByRole("button", { name: "Filter results to photos", exact: true });
        await photos.press("Enter");
        const tile = page.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true });
        await tile.and(page.locator(":visible")).waitFor();
        await photos.focus();
        release();
        const response = await received;
        assert.equal(response.status(), 200);
        assert.deepEqual((await response.json()).map((row) => row.id), [productId]);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await tile.waitFor();
        assert.equal(await photos.getAttribute("aria-pressed"), "true");
        assert.equal(await photos.evaluate((button) => button === document.activeElement), true);
        assert.equal(await search.inputValue(), otherFixtureTitle);
        assert.equal(await visibleText(original).count(), 0);
        assert.equal(state.signIns, 1);
        assert.equal(state.commerceBuyerSignIns, 1);
        assert.equal(state.saveWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(catalog, holdOriginalReply);
        await authTab.close();
      }
      return;
    }

    if (searchFreshPhotosSmoke) {
      state.emptyCatalog = true;
      await page.goto(origin + "/search");
      const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      const products = page.getByRole("button", { name: "Filter results to photos", exact: true });
      await search.fill(fixtureTitle);
      await products.press("Enter");
      await visibleText("No photos are available to you right now.").waitFor();
      const check = page.getByRole("button", { name: "Check for new photos", exact: true });
      const retry = page.getByRole("button", { name: "Retry photo search", exact: true });
      const unavailable = page.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." });
      const before = await page.evaluate(() => performance.timeOrigin);
      state.failCatalog = true;
      const readCount = state.catalogReads;
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      state.beforeCatalogReply = () => gate;
      try {
        await check.press("Enter");
        await visibleText("Checking photo results…").waitFor();
        assert.equal(await visibleText("No photos are available to you right now.").count(), 0);
        await retry.evaluate((button) => { button.click(); button.click(); });
      } finally {
        release();
        delete state.beforeCatalogReply;
      }
      await unavailable.waitFor();
      await retry.and(page.locator(":focus")).waitFor();
      assert.equal(state.catalogReads, readCount + 1, "checking cannot run twice while a read is pending");
      assert.equal(await products.getAttribute("aria-pressed"), "true");
      assert.equal(await search.inputValue(), fixtureTitle);
      state.failCatalog = false;
      state.emptyCatalog = false;
      await retry.press("Enter");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await search.and(page.locator(":focus")).waitFor();
      assert.equal(await products.getAttribute("aria-pressed"), "true");
      assert.equal(await search.inputValue(), fixtureTitle);
      assert.equal(await page.evaluate(() => performance.timeOrigin), before, "this stays in Search");
      assert.equal(state.shopClicks, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (searchRecoverySmoke) {
      state.failCatalog = true;
      await page.goto(origin + "/search");
      const unavailable = page.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." });
      await unavailable.waitFor();
      await visibleText("EXPLORE").waitFor({ state: "hidden" });
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill("jewelry");
      await page.getByRole("button", { name: "Filter results to categories", exact: true }).click();
      await visibleText("Accessories").waitFor();
      await unavailable.waitFor({ state: "hidden" });

      await search.fill("Fixture Trail Pack");
      await page.getByRole("button", { name: "Filter results to photos", exact: true }).click();
      await unavailable.waitFor();
      assert.equal(await visibleText("No photos match “fixture trail pack”").count(), 0);
      const retry = page.getByRole("button", { name: "Retry photo search", exact: true });
      let releaseCatalog;
      const catalogGate = new Promise((resolve) => { releaseCatalog = resolve; });
      state.beforeCatalogReply = () => catalogGate;
      try {
        await retry.press("Enter");
        await visibleText("Checking photo results…").waitFor();
        assert.equal(await retry.getAttribute("aria-busy"), "true");
        assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      } finally {
        delete state.beforeCatalogReply;
        releaseCatalog();
      }
      await unavailable.waitFor();
      assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      state.failCatalog = false;
      const readsBeforeRetry = state.catalogReads;
      await retry.press("Enter");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await retry.waitFor({ state: "hidden" });
      assert.equal(await search.inputValue(), "Fixture Trail Pack");
      assert.equal(await search.evaluate((field) => field === document.activeElement), true);
      assert.equal(await page.getByRole("button", { name: "Filter results to photos", exact: true }).getAttribute("aria-pressed"), "true");
      assert.ok(state.catalogReads > readsBeforeRetry);
      assert.deepEqual(failures, []);
      return;
    }
    if (historyBlockReturn) {
      const button = (name) => page.getByRole("button", { name, exact: true });
      const history = origin + "/recently-viewed";
      const profile = origin + "/profile";
      const historyKey = `penchant.recently-viewed.v1.${commerceCreatorId}`;
      const first = button(`Open ${fixtureTitle}`);
      const second = button(`Open ${otherFixtureTitle}`);
      const gotoViewedPhoto = async (id) => {
        await page.goto(origin + "/" + id);
        await page.locator('img[src$="/fixture-history-photo.png"]').first().evaluate((image) => image.decode());
        await page.waitForFunction(({ key, id }) =>
          JSON.parse(localStorage.getItem(key) || "{}").ids?.includes(id), { key: historyKey, id });
      };
      await signInFromProfile();
      await page.goto(history);
      await button("Turn on history").press("Enter");
      await visibleText("Nothing to show yet").waitFor();
      await gotoViewedPhoto(otherProductId);
      await gotoViewedPhoto(productId);
      const save = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/rest/v1/product_saves" && response.request().method() === "POST");
      await button("Save product").press("Enter");
      assert.equal((await save).status(), 201);
      await button("Remove saved product").waitFor();
      await button("View creator profile").press("Enter");
      await button("Block creator").press("Enter");
      await visibleText("Creator blocked. Their posts are hidden for you.").waitFor();

      await page.goto(history);
      const unavailable = visibleText("Some viewed photos aren’t available.");
      await unavailable.waitFor();
      await second.waitFor();
      assert.equal(await first.count(), 0);
      const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}").ids, historyKey);
      assert.deepEqual(stored, [productId, otherProductId], "block is a display rule, not a history clear");
      await page.goto(origin + "/" + productId);
      await visibleText("Photo unavailable").waitFor();
      assert.equal(await button("Open Link").count(), 0, "a blocked direct photo must not reveal the optional source");
      await page.goto(profile);
      const savedUnavailable = visibleText("Your saved photos aren’t available");
      await savedUnavailable.waitFor();
      assert.equal(await first.count(), 0);
      assert.equal(state.saved, true);

      await button(`Manage block for ${sellerName}`).press("Enter");
      state.failNextBlockChange = true;
      await button("Unblock creator").press("Enter");
      await visibleText("Couldn’t unblock this creator. Try again.").waitFor();
      assert.equal(state.blocked, true);
      assert.equal(await first.count(), 0);
      await button("Unblock creator").press("Enter");
      await first.waitFor();
      await page.goto(history);
      await first.waitFor();
      await second.waitFor();
      assert.equal(await unavailable.count(), 0);
      await page.goto(profile);
      await first.waitFor();
      assert.equal(await savedUnavailable.count(), 0);
      assert.equal(state.saveWrites, 1);
      assert.equal(state.blockWrites, 1);
      assert.equal(state.unblockWrites, 1);
      assert.equal(state.shopClicks + state.followWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (historyLoadedPhoto) {
      const button = (name) => page.getByRole("button", { name, exact: true });
      const history = origin + "/recently-viewed";
      const listing = origin + "/" + productId;
      const photo = button(`Open ${fixtureTitle}`);
      const historyKey = `penchant.recently-viewed.v1.${commerceCreatorId}`;
      const viewedIds = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || "{}").ids || [], historyKey);
      const visibleImage = (suffix) => page.locator(`img[src$="${suffix}"]`).first();
      await signInFromProfile();
      await page.goto(history);
      await button("Turn on history").press("Enter");
      await visibleText("Nothing to show yet").waitFor();
      assert.ok(await page.evaluate((key) => localStorage.getItem(key + ".permission"), historyKey),
        "the test must inspect the signed-in account’s opt-in");
      await page.goto(listing);
      await visibleText("No Image").waitFor();
      assert.deepEqual(await viewedIds(), [], "a photo-less listing is not a viewed photo");

      state.moderationPhotoVersion = 1;
      await page.goto(listing);
      await visibleText("Sensitive content").waitFor();
      assert.deepEqual(state.moderationPhotoReads, [], "a covered photo is not requested by entering details");
      await button("View anyway").press("Enter");
      await visibleImage("/fixture-moderation-1.png").evaluate((image) => image.decode());
      assert.deepEqual(await viewedIds(), [], "an explicit reveal is not stored in public photo history");
      await page.goto(history);
      await visibleText("Nothing to show yet").waitFor();
      assert.equal(await photo.count(), 0);

      state.moderationPhotoVersion = 0;
      state.retryPhotoEnabled = true;
      state.retryPhotoFailures = 100;
      await page.goto(listing);
      const retry = button("Retry photo");
      await retry.waitFor();
      assert.deepEqual(await viewedIds(), [], "loading the text details does not create a photo entry");
      state.retryPhotoFailures = state.retryPhotoReads;
      await retry.press("Enter");
      await visibleImage("/fixture-image-retry.png").evaluate((image) => image.decode());
      await page.waitForFunction(({ key, id }) =>
        JSON.parse(localStorage.getItem(key) || "{}").ids?.includes(id), { key: historyKey, id: productId });
      assert.deepEqual(await viewedIds(), [productId]);
      await page.goto(history);
      await photo.waitFor();

      state.moderationPhotoVersion = 2;
      await page.reload();
      await visibleText("Your viewed photos aren’t available").waitFor();
      assert.equal(await photo.count(), 0);
      assert.notDeepEqual(state.moderationPhotoReads, []);
      assert.equal(state.moderationPhotoReads.includes("/fixture-moderation-2.png"), false);
      assert.deepEqual(await viewedIds(), [productId], "temporary moderation does not silently clear local history");

      state.moderationPhotoVersion = 0;
      await page.reload();
      await photo.waitFor();
      assert.equal(state.saveWrites + state.followWrites + state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (historyAccountSwitchSmoke) {
      const historyUrl = origin + "/recently-viewed";
      const optIn = page.getByRole("button", { name: "Turn on history", exact: true });
      const historyRow = (title) => page.getByRole("button", { name: `Open ${title}`, exact: true });
      const firstPhoto = historyRow(fixtureTitle);
      const secondPhoto = historyRow(otherFixtureTitle);
      const signedOut = visibleText("Sign in to use Recently Viewed.");
      const historySearch = page.getByRole("textbox", { name: "Search recently viewed photos", exact: true });
      const signIn = async (email) => {
        await page.getByRole("button", { name: "Sign In", exact: true }).press("Enter");
        await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("history") === "1");
        await page.getByPlaceholder("Email", { exact: true }).fill(email);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await page.waitForURL(historyUrl);
      };
      const signOut = async () => {
        await page.goto(origin + "/profile");
        await page.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
        await visibleText("You’re not signed in.").waitFor();
        await page.goto(historyUrl);
        await signedOut.waitFor();
        assert.equal(await firstPhoto.count(), 0);
        assert.equal(await secondPhoto.count(), 0);
        assert.equal(await historySearch.count(), 0, "a signed-out viewer cannot see the last account’s search");
      };
      await page.goto(historyUrl);
      await signedOut.waitFor();
      await signIn(testerEmail);
      await optIn.press("Enter");
      await visibleText("Nothing to show yet").waitFor();
      await page.goto(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      await page.goto(historyUrl);
      await firstPhoto.waitFor();
      await historySearch.fill("pack");
      await firstPhoto.waitFor();
      assert.equal(await secondPhoto.count(), 0);
      await signOut();
      await signIn(commerceBuyerEmail);
      await optIn.waitFor();
      assert.equal(await firstPhoto.count(), 0, "the first account's local history is not consumed by another account");
      assert.equal(await secondPhoto.count(), 0);
      await page.goto(origin + "/" + otherProductId);
      await page.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
      await page.goto(historyUrl);
      await optIn.press("Enter");
      await visibleText("Nothing to show yet").waitFor();
      assert.equal(await secondPhoto.count(), 0, "opt-in must not backfill photos opened while history was off");
      await page.goto(origin + "/" + otherProductId);
      await page.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
      await page.goto(historyUrl);
      await secondPhoto.waitFor();
      assert.equal(await historySearch.inputValue(), "");
      assert.equal(await firstPhoto.count(), 0);
      await page.getByRole("button", { name: "Turn off and clear", exact: true }).press("Enter");
      await optIn.waitFor();
      assert.equal(await secondPhoto.count(), 0);
      await signOut();
      await signIn(testerEmail);
      await firstPhoto.waitFor();
      assert.equal(await historySearch.inputValue(), "", "history search is not stored as browsing history");
      assert.equal(await secondPhoto.count(), 0, "clearing history as the second viewer must not affect the first");
      assert.equal(state.signIns, 2);
      assert.equal(state.commerceBuyerSignIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.commerceBuyerSaveAttempts, 0);
      assert.equal(state.commerceBuyerShopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (recentlyViewedSmoke) {
      await page.goto(origin + "/recently-viewed");
      await visibleText("Sign in to use Recently Viewed.").waitFor();
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("history") === "1");
      await visibleText("After signing in, you’ll return to Recently Viewed.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (guestOnboardingReturnSmoke) {
        await page.waitForURL((url) => url.pathname === "/onboarding" && url.searchParams.get("history") === "1");
        await visibleText("What are you into?").waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      }
      await page.waitForURL(origin + "/recently-viewed");
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      await page.getByRole("button", { name: "Turn on history", exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Turn off and clear", exact: true }).count(), 0);
      const browseFeed = page.getByRole("button", { name: "Browse Feed", exact: true });
      assert.equal(await browseFeed.count(), 0, "the disabled feature keeps its opt-in screen");
      await page.goto(origin);
      const viewItem = async (title, id) => {
        await page.getByRole("button", { name: `View details for ${title}`, exact: true }).click();
        await page.waitForURL(origin + "/" + id);
        await visibleText(title).waitFor();
        await page.getByRole("button", { name: "Back from listing", exact: true }).click();
        await page.waitForURL(origin + "/");
      };
      const openHistory = async () => {
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await page.getByRole("button", { name: "Recently Viewed", exact: true }).click();
        await page.waitForURL(origin + "/recently-viewed");
      };
      await viewItem(fixtureTitle, productId);
      await openHistory();
      await page.getByRole("button", { name: "Turn on history", exact: true }).click();
      await visibleText("Nothing to show yet").waitFor();
      await page.setViewportSize({ width: 320, height: 520 });
      await browseFeed.getByText("Browse Feed", { exact: true }).evaluate((label) => { label.style.fontSize = "22px"; });
      const feedTarget = await browseFeed.boundingBox();
      assert.ok(feedTarget && feedTarget.width >= 44 && feedTarget.height >= 44);
      assert.ok(feedTarget.x >= 0 && feedTarget.x + feedTarget.width <= 320);
      await browseFeed.click();
      await page.waitForURL(origin + "/");
      await viewItem(fixtureTitle, productId);
      await viewItem(otherFixtureTitle, otherProductId);
      await openHistory();
      const row = (title) => page.getByRole("button", { name: `Open ${title}`, exact: true });
      await row(fixtureTitle).waitFor();
      const rows = await page.getByRole("button", { name: /^Open Fixture Trail/ }).all();
      assert.equal(await rows[0].getAttribute("aria-label"), `Open ${otherFixtureTitle}`, "latest listing first");
      if (!historyRecoverySmoke) {
        const latest = row(otherFixtureTitle);
        await latest.press("Enter");
        await page.waitForURL(origin + "/" + otherProductId);
        await page.getByRole("button", { name: "Back from listing", exact: true }).click();
        await page.waitForURL(origin + "/recently-viewed");
        await page.waitForFunction((id) => document.activeElement?.id === id, await latest.getAttribute("id"));
        assert.equal(await latest.evaluate((node) => node === document.activeElement), true);
      }
      await page.reload();
      await row(otherFixtureTitle).waitFor();
      await row(fixtureTitle).waitFor();

      if (historyRecoverySmoke) {
        const key = "penchant.recently-viewed.v1.00000000-0000-4000-8000-000000000001";
        const failNextRemoval = () => page.evaluate((historyKey) => {
          const original = Storage.prototype.removeItem;
          Storage.prototype.removeItem = function (key) {
            if (key === historyKey) {
              Storage.prototype.removeItem = original;
              throw new Error("Synthetic local history cleanup failure");
            }
            return original.call(this, key);
          };
        }, key);
        const readStored = (name) => page.evaluate((key) => localStorage.getItem(key), name);

        await failNextRemoval();
        await page.getByRole("button", { name: "Clear history", exact: true }).click();
        await page.getByRole("button", { name: "Confirm clear history", exact: true }).click();
        await page.getByRole("alert").filter({ hasText: "Couldn’t finish clearing history" }).waitFor();
        await row(fixtureTitle).waitFor({ state: "hidden" });
        await row(otherFixtureTitle).waitFor({ state: "hidden" });
        await visibleText("Nothing to show yet").waitFor();
        assert.ok(await readStored(key + ".permission"), "clear keeps consent enabled");
        assert.ok(await readStored(key), "synthetic storage error leaves old data to retry");
        await page.getByRole("button", { name: "Retry clearing history", exact: true }).click();
        await visibleText("History cleared on this device.").waitFor();
        assert.equal(await readStored(key), null);
        await browseFeed.click();
        await page.waitForURL(origin + "/");
        await viewItem(fixtureTitle, productId);
        await openHistory();
        await row(fixtureTitle).waitFor();

        await failNextRemoval();
        await page.getByRole("button", { name: "Turn off and clear", exact: true }).click();
        await page.getByRole("alert").filter({ hasText: "Couldn’t finish turning off and clearing history" }).waitFor();
        await page.getByRole("button", { name: "Turn on history", exact: true }).waitFor();
        await row(fixtureTitle).waitFor({ state: "hidden" });
        assert.equal(await readStored(key + ".permission"), null, "disable already revoked consent");
        assert.ok(await readStored(key), "cleanup still needs an explicit retry");
        await page.getByRole("button", { name: "Retry turning off and clearing history", exact: true }).click();
        await visibleText("History turned off and cleared on this device.").waitFor();
        assert.equal(await readStored(key), null);
        await page.reload();
        await page.getByRole("button", { name: "Turn on history", exact: true }).waitFor();
        assert.equal(await row(fixtureTitle).count(), 0);
        assert.equal(state.saveWrites, 0);
        assert.deepEqual(failures, []);
        return;
      }

      if (historyTabClearSmoke) {
        const otherTab = await context.newPage();
        try {
          const timeOrigin = await page.evaluate(() => performance.timeOrigin);
          const firstRow = row(fixtureTitle);
          const secondRow = row(otherFixtureTitle);
          const historySearch = page.getByRole("textbox", { name: "Search recently viewed photos", exact: true });
          await historySearch.fill("pack");
          await firstRow.waitFor();
          assert.equal(await secondRow.count(), 0);
          await otherTab.goto(origin + "/recently-viewed");
          await otherTab.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
          await page.getByRole("button", { name: "Clear history", exact: true }).press("Enter");
          const firstConfirm = page.getByRole("button", { name: "Confirm clear history", exact: true });
          await firstConfirm.waitFor();
          await page.getByRole("button", { name: "Keep history", exact: true }).and(page.locator(":focus")).waitFor();
          await otherTab.getByRole("button", { name: "Clear history", exact: true }).press("Enter");
          await otherTab.getByRole("button", { name: "Confirm clear history", exact: true }).press("Enter");
          await otherTab.getByText("History cleared on this device.", { exact: true }).waitFor();
          await visibleText("Nothing to show yet").waitFor();
          assert.equal(await firstRow.count(), 0);
          assert.equal(await secondRow.count(), 0);
          assert.equal(await historySearch.count(), 0);
          assert.equal(await firstConfirm.count(), 0, "an old confirmation cannot clear newer viewing history");
          await page.getByRole("button", { name: "Back from Recently Viewed", exact: true }).and(page.locator(":focus")).waitFor();

          await otherTab.goto(origin + "/" + productId);
          await otherTab.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
          await firstRow.waitFor();
          assert.equal(await historySearch.inputValue(), "", "a different tab clearing history also clears the ephemeral filter");
          await historySearch.fill("pack");
          await otherTab.goto(origin + "/recently-viewed");
          await otherTab.getByRole("button", { name: "Turn off and clear", exact: true }).press("Enter");
          const optIn = page.getByRole("button", { name: "Turn on history", exact: true });
          await optIn.waitFor();
          await otherTab.goto(origin + "/" + otherProductId);
          await otherTab.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
          await optIn.press("Enter");
          await visibleText("Nothing to show yet").waitFor();
          assert.equal(await firstRow.count(), 0);
          assert.equal(await secondRow.count(), 0);
          assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin);
          assert.equal(state.saveWrites, 0);
          assert.equal(state.shopClicks, 0);
          assert.deepEqual(failures, []);
        } finally {
          await otherTab.close();
        }
        return;
      }

      // Simulate the same account blocking a seller on another device.
      state.blocked = true;
      await page.reload();
      await row(otherFixtureTitle).waitFor();
      assert.equal(await row(fixtureTitle).count(), 0, "blocked seller must not show in local history");
      if (historyUnavailableSmoke) {
        const partial = visibleText("Some viewed photos aren’t available.");
        const all = visibleText("Your viewed photos aren’t available");
        const genuinelyEmpty = visibleText("Nothing to show yet");
        await partial.waitFor();
        state.hiddenCatalog = true;
        await page.reload();
        await all.waitFor();
        assert.equal(await partial.count(), 0);
        assert.equal(await row(fixtureTitle).count(), 0);
        assert.equal(await row(otherFixtureTitle).count(), 0);
        assert.equal(await genuinelyEmpty.count(), 0);
        await page.getByRole("button", { name: "Clear history", exact: true }).press("Enter");
        await page.getByRole("button", { name: "Confirm clear history", exact: true }).press("Enter");
        await genuinelyEmpty.waitFor();
        assert.equal(await all.count(), 0, "clearing history changes this to a genuinely empty state");
        state.hiddenCatalog = false;
        state.blocked = false;
        await page.reload();
        await genuinelyEmpty.waitFor();
        assert.equal(await row(fixtureTitle).count(), 0);
        assert.equal(await row(otherFixtureTitle).count(), 0, "restored visibility does not restore cleared history");
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      state.failCatalog = true;
      await page.reload();
      const retry = page.getByRole("button", { name: "Retry products", exact: true });
      await retry.waitFor();
      assert.equal(await browseFeed.count(), 0, "an outage must not look like empty history");
      const localHistoryKey = "penchant.recently-viewed.v1.00000000-0000-4000-8000-000000000001";
      const storedHistory = await page.evaluate((key) => localStorage.getItem(key), localHistoryKey);
      assert.ok(storedHistory);
      const historyAlert = page.getByRole("alert").filter({ hasText: "Couldn’t load products right now." });
      let release;
      const pending = new Promise((resolve) => { release = resolve; });
      state.beforeCatalogReply = () => pending;
      try {
        await retry.press("Enter");
        await visibleText("Retrying products…").waitFor();
        assert.equal(await retry.getAttribute("aria-busy"), "true");
        assert.equal(await retry.evaluate((control) => control === document.activeElement), true);
      } finally {
        delete state.beforeCatalogReply;
        release();
      }
      await historyAlert.waitFor();
      assert.equal(await retry.evaluate((control) => control === document.activeElement), true);
      state.failCatalog = false;
      await retry.press("Enter");
      await row(otherFixtureTitle).waitFor();
      await retry.waitFor({ state: "hidden" });
      const back = page.getByRole("button", { name: "Back from Recently Viewed", exact: true });
      // A recovered result has a usable search field. Back remains the fallback
      // for an empty result and the focus return after explicitly clearing.
      await page.getByPlaceholder("Search recently viewed photos", { exact: true }).and(page.locator(":focus")).waitFor();
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), localHistoryKey), storedHistory);
      assert.equal(await row(fixtureTitle).count(), 0);
      const clearHistory = page.getByRole("button", { name: "Clear history", exact: true });
      const keepHistory = page.getByRole("button", { name: "Keep history", exact: true });
      const confirmClear = page.getByRole("button", { name: "Confirm clear history", exact: true });
      await clearHistory.press("Enter");
      await page.getByRole("heading", { name: "Clear Recently Viewed?", exact: true }).waitFor();
      assert.equal(await keepHistory.evaluate((control) => control === document.activeElement), true);
      await keepHistory.press("Enter");
      assert.equal(await clearHistory.evaluate((control) => control === document.activeElement), true);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), localHistoryKey), storedHistory);
      await row(otherFixtureTitle).waitFor();
      await clearHistory.press("Enter");
      await confirmClear.press("Enter");
      await visibleText("Nothing to show yet").waitFor();
      assert.equal(await back.evaluate((control) => control === document.activeElement), true);
      await browseFeed.waitFor();
      await page.getByRole("button", { name: "Turn off and clear", exact: true }).click();
      await page.getByRole("button", { name: "Turn on history", exact: true }).waitFor();
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (savedOrderSmoke) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tab", { name: /Profile$/ }).click();
      await page.waitForURL(origin + "/profile");
      const rows = page.getByRole("button", { name: /^Open Fixture Trail/ });
      await rows.nth(1).waitFor();
      const expected = [`Open ${otherFixtureTitle}`, `Open ${fixtureTitle}`];
      const labels = () => rows.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
      assert.deepEqual(await labels(), expected);
      await page.getByPlaceholder("Search Saved", { exact: true }).fill("Trail");
      assert.deepEqual(await labels(), expected);
      const newest = page.getByRole("button", { name: "Sort Saved: Recently saved", exact: true });
      await page.getByLabel("2 of 2 saved photos", { exact: true }).waitFor();
      const high = page.getByRole("button", { name: "Sort Saved: Price: high to low", exact: true });
      const low = page.getByRole("button", { name: "Sort Saved: Price: low to high", exact: true });
      assert.equal(await newest.getAttribute("aria-pressed"), "true");
      await high.click();
      assert.equal(await high.getAttribute("aria-pressed"), "true");
      assert.equal(await newest.getAttribute("aria-pressed"), "false");
      assert.deepEqual(await labels(), [...expected].reverse());
      await low.click();
      assert.equal(await low.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await labels(), expected);

      const all = page.getByRole("button", { name: "All saved", exact: true });
      const category = page.getByRole("button", { name: "Saved category: Home", exact: true });
      const clear = page.getByRole("button", { name: "Clear saved search", exact: true });
      for (const target of [clear, all, category, newest]) {
        await target.scrollIntoViewIfNeeded();
        const box = await target.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, "Saved controls need full-size targets");
        assert.ok(box.x >= 0 && box.x + box.width <= 320, "Saved controls fit a narrow viewport");
      }
      assert.equal(await all.getAttribute("aria-pressed"), "true");
      await category.focus();
      await category.press("Enter");
      assert.equal(await category.getAttribute("aria-pressed"), "true");
      assert.equal(await all.getAttribute("aria-pressed"), "false");
      assert.deepEqual(await labels(), [`Open ${otherFixtureTitle}`]);
      const filteredCount = page.getByLabel("1 of 2 saved photos", { exact: true });
      assert.equal(await filteredCount.getAttribute("aria-live"), "polite");
      const listing = page.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true });
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + otherProductId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/profile");
      await page.waitForFunction((id) => document.activeElement?.id === id, await listing.getAttribute("id"));
      assert.equal(await listing.evaluate((node) => node === document.activeElement), true);
      assert.equal(await page.getByPlaceholder("Search Saved", { exact: true }).inputValue(), "Trail");
      assert.equal(await category.getAttribute("aria-pressed"), "true");
      assert.equal(await low.getAttribute("aria-pressed"), "true");
      await clear.focus();
      await clear.press("Enter");
      assert.equal(await page.getByPlaceholder("Search Saved", { exact: true }).inputValue(), "");
      assert.equal(await category.getAttribute("aria-pressed"), "true", "clear search keeps the category");
      assert.equal(await low.getAttribute("aria-pressed"), "true", "clear search keeps the sort");
      const savedInput = page.getByPlaceholder("Search Saved", { exact: true });
      const filters = page.getByRole("button", { name: "Clear saved filters", exact: true });
      assert.equal(await savedInput.evaluate((field) => field === document.activeElement), true);
      await filters.press("Enter");
      assert.equal(await savedInput.evaluate((field) => field === document.activeElement), true);
      await category.click();
      await savedInput.fill("no-saved-matches");
      await visibleText("No matches in Saved").waitFor();
      await filters.press("Enter");
      assert.equal(await savedInput.inputValue(), "");
      assert.equal(await savedInput.evaluate((field) => field === document.activeElement), true);
      assert.equal(await all.getAttribute("aria-pressed"), "true");
      assert.equal(await low.getAttribute("aria-pressed"), "true", "clear filters keeps the sort");
      assert.deepEqual(await labels(), expected);
      await page.reload();
      await rows.nth(1).waitFor();
      assert.deepEqual(await labels(), expected);
      // A collection of photos with no prices still has a normal recent order.
      state.savedOrderWithoutPrices = true;
      await page.reload();
      await rows.nth(1).waitFor();
      await page.getByRole("textbox", { name: "Search saved photos", exact: true }).waitFor();
      assert.equal(await newest.count(), 0, "unpriced collections do not present a price-sort menu");
      assert.equal(await page.getByText("Price not listed", { exact: true }).count(), 0);
      assert.deepEqual(await labels(), expected);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (savedEmptySmoke) {
      await signInFromProfile();
      await visibleText("No saved photos yet").waitFor();
      await page.getByRole("button", { name: "Browse Feed", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true }).waitFor();
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (brandEncodingSmoke) {
      const [cafe, studio] = literalBrandFixtures;
      const brandUrl = (brand) => origin + "/brand/" + encodeURIComponent(brand);
      const listing = (title) => page.getByRole("button", { name: `Open ${title}`, exact: true });
      await page.setViewportSize({ width: 320, height: 530 });
      await page.goto(origin + "/search");
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill("cafe field");
      await visibleText("BRANDS").waitFor();
      await page.getByRole("button", { name: `Browse brand: ${cafe.brand}`, exact: true }).click();
      await page.waitForURL((url) => url.origin === origin && decodeURIComponent(url.pathname) === "/brand/" + cafe.brand);
      await listing(cafe.title).waitFor();
      await page.reload();
      await listing(cafe.title).waitFor();
      await page.goto(brandUrl(studio.brand));
      await page.getByRole("heading", { name: studio.brand, exact: true }).waitFor();
      await listing(studio.title).click();
      await page.waitForURL(origin + "/" + studio.id);
      const detailBrand = page.getByRole("button", { name: `Browse brand: ${studio.brand}`, exact: true });
      await detailBrand.scrollIntoViewIfNeeded();
      const box = await detailBrand.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
      const detailBrandId = await detailBrand.getAttribute("id");
      assert.ok(detailBrandId);
      await detailBrand.press("Enter");
      await page.waitForURL(brandUrl(studio.brand));
      await page.getByRole("heading", { name: studio.brand, exact: true }).waitFor();
      await listing(studio.title).waitFor();
      await page.getByRole("button", { name: "Back from brand", exact: true }).click();
      await page.waitForURL(origin + "/" + studio.id);
      await detailBrand.waitFor();
      await page.waitForFunction((targetId) => document.activeElement?.id === targetId, detailBrandId);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (searchFollowSmoke) {
      await signInFromProfile();
      await page.getByRole("tab", { name: /Search$/ }).click();
      await page.waitForURL(origin + "/search");
      const input = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await input.fill("Outfitters");
      await page.getByRole("button", { name: "Filter results to creators", exact: true }).click();
      const follow = page.getByRole("button", { name: `Follow ${sellerName}`, exact: true });
      const failure = page.getByRole("alert").filter({ hasText: "Couldn’t follow this seller. Try again." });
      await follow.click();
      await failure.waitFor();
      assert.equal(state.followWrites, 0);
      const [retry] = await Promise.all([
        page.waitForResponse((response) => response.url() === origin + "/rest/v1/user_follows" &&
          response.request().method() === "POST"),
        follow.click(),
      ]);
      assert.equal(retry.status(), 201);
      await page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).waitFor();
      await failure.waitFor({ state: "hidden" });
      assert.equal(state.followAttempts, 2);
      assert.equal(state.followWrites, 1);
      assert.equal(await input.inputValue(), "Outfitters");

      await page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).click();
      await follow.waitFor();
      await page.getByRole("button", { name: "Clear search", exact: true }).click();
      await visibleText("CREATORS TO FOLLOW").waitFor();
      await follow.waitFor();
      const followUrl = origin + "/rest/v1/user_follows";
      let releaseFollow;
      const hold = new Promise((resolve) => { releaseFollow = resolve; });
      await page.route(followUrl, async (route) => {
        if (route.request().method() === "POST") await hold;
        await route.continue();
      });
      try {
        await follow.focus();
        await follow.press("Enter");
        await page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true }).waitFor();
        assert.equal(await follow.getAttribute("aria-disabled"), "true", "keep the recommendation visible while saving");
        releaseFollow();
        const confirmation = page.getByRole("status").filter({ hasText: `Now following ${sellerName}.` });
        await confirmation.waitFor();
        assert.equal(await follow.count(), 0);
        assert.equal(await confirmation.evaluate((node) => node === document.activeElement), true);
        assert.equal(state.followWrites, 2);
      } finally {
        releaseFollow();
        await page.unroute(followUrl);
      }
      await input.fill("Outfitters");
      const [unfollow] = await Promise.all([
        page.waitForResponse((response) => response.url().startsWith(followUrl + "?") && response.request().method() === "DELETE"),
        page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).click(),
      ]);
      assert.equal(unfollow.status(), 204);
      await follow.waitFor();
      await page.getByRole("button", { name: "Clear search", exact: true }).click();
      await visibleText("CREATORS TO FOLLOW").waitFor();
      assert.equal(await page.getByRole("status").filter({ hasText: `Now following ${sellerName}.` }).count(), 0);
      assert.equal(state.unfollowWrites, 2);
      assert.deepEqual(failures, []);
      return;
    }
    if (signOutRetrySmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const upload = page.getByRole("tab", { name: /Upload$/ });
      const profile = page.getByRole("tab", { name: /Profile$/ });
      const title = page.getByRole("textbox", { name: "Post title", exact: true });
      const blocksUnload = () => page.evaluate(() =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
      await upload.click();
      await title.fill("Unpublished local seller draft");
      assert.equal(await blocksUnload(), true);
      await profile.click();
      await visibleText(testerEmail).waitFor();
      const signOut = page.getByRole("button", { name: "Sign Out", exact: true });
      const waitForLogout = () => page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/auth/v1/logout" && response.request().method() === "POST");
      state.failNextLogout = true;
      const [failed] = await Promise.all([waitForLogout(), signOut.evaluate((button) => {
        button.click();
        button.click();
      })]);
      assert.equal(failed.status(), 503);
      await visibleText("Couldn’t sign out. You’re still signed in. Try again.").waitFor();
      assert.equal(await visibleText("You’re not signed in.").count(), 0);
      assert.equal(state.logoutAttempts, 1);
      await upload.click();
      assert.equal(await title.inputValue(), "Unpublished local seller draft");
      assert.equal(await blocksUnload(), true, "a failed sign-out must not discard the local draft");
      await profile.click();
      await signOut.waitFor();

      const [success] = await Promise.all([waitForLogout(), signOut.click()]);
      assert.equal(success.status(), 204);
      await visibleText("You’re not signed in.").waitFor();
      assert.equal(await visibleText(testerEmail).count(), 0);
      assert.equal(state.logoutAttempts, 2);
      await upload.click();
      const uploadGate = visibleText("Sign in to share something you own.");
      await uploadGate.waitFor();
      assert.equal(await title.count(), 0);
      assert.equal(await blocksUnload(), false, "signed-out form must not inherit the previous draft");
      await page.goto(origin + "/sign-in?upload=1");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await title.waitFor();
      assert.equal(await title.inputValue(), "", "signing in again begins a fresh draft");
      assert.equal(await blocksUnload(), false);
      assert.deepEqual(failures, []);
      return;
    }

    if (authShortViewportSmoke) {
      await page.setViewportSize({ width: 320, height: 265 });
      await page.goto(origin + "/sign-in?listing=" + productId);
      const heading = page.getByText("Sign in", { exact: true }).first();
      const button = page.getByRole("button", { name: "Sign in", exact: true });
      const switchMode = page.getByText("Need an account? Sign up", { exact: true });
      const reachable = async (control, name) => {
        await control.scrollIntoViewIfNeeded({ timeout: 5000 });
        const rect = await control.boundingBox();
        assert.ok(rect && rect.y >= -1 && rect.y + rect.height <= 266,
          `${name} must be fully reachable in a short portrait viewport, got ${JSON.stringify(rect)}`);
      };
      await reachable(heading, "heading");
      await reachable(switchMode, "mode switch");
      await button.click();
      const alert = page.getByRole("alert").filter({ hasText: "Enter your email and password." });
      await reachable(alert, "validation message");
      await reachable(page.getByPlaceholder("Password", { exact: true }), "password");
      await reachable(button, "submit");
      await reachable(switchMode, "mode switch after validation");
      assert.equal(state.signIns, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (signupConfirmationSmoke) {
      state.singleListingOnboarding = true;
      state.strictOnboardingProductMinimum = true;
      let signupRequests = 0;
      await page.route((url) => url.origin === origin && url.pathname === "/auth/v1/signup", async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(route.request().method(), "POST");
        assert.equal(body.email, testerEmail);
        assert.equal(body.password, testerPassword);
        signupRequests++;
        if (signupRequests === 1) {
          await route.fulfill({ status: 503, json: { error_code: "unexpected_failure", msg: "Synthetic signup interruption" } });
        } else {
          await route.fulfill({ status: 200, json: {
            id: sellerId, email: testerEmail, aud: "authenticated",
            app_metadata: { provider: "email" }, user_metadata: {}, identities: [],
          } });
        }
      });
      await page.goto(origin + "/sign-in?listing=" + productId);
      await visibleText("Need an account? Sign up").click();
      const email = page.getByPlaceholder("Email", { exact: true });
      const password = page.getByPlaceholder("Password", { exact: true });
      const signup = page.getByRole("button", { name: "Sign up", exact: true });
      const notice = page.getByRole("status").filter({ hasText: "Check your email" });
      await email.fill(testerEmail);
      await password.fill(testerPassword);
      await signup.click();
      await page.getByRole("alert").filter({ hasText: "couldn’t reach the sign-in service" }).waitFor();
      assert.equal(await email.inputValue(), testerEmail);
      assert.equal(await notice.count(), 0);
      await signup.click();
      await notice.waitFor({ timeout: 5000 });
      await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
      assert.equal(await email.inputValue(), testerEmail);
      assert.equal(await password.inputValue(), "");
      assert.equal(new URL(page.url()).searchParams.get("listing"), productId);
      assert.equal(signupRequests, 2);
      assert.equal(state.signIns, 0, "a confirmation-required signup is not authenticated");
      await password.fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      const firstSetup = (url) =>
        url.pathname === "/onboarding" && url.searchParams.get("listing") === productId;
      await page.waitForURL(firstSetup);
      await page.reload();
      await page.waitForURL(firstSetup);
      await visibleText("What are you into?").waitFor();
      assert.equal(state.saveWrites, 0);
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
      await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
      assert.equal(await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).count(), 0);
      await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
      await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "Setup needs 5 available products." }).waitFor({ timeout: 5000 });
      const retained = page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true });
      await retained.waitFor();
      assert.equal(state.onboardingCompletions, 0);
      assert.equal(state.onboardingCompletionAttempts, 1);
      assert.equal(state.saveWrites, 0);
      assert.ok(firstSetup(new URL(page.url())));
      state.singleListingOnboarding = false;
      await page.getByRole("button", { name: "Check for products", exact: true }).click();
      const remaining = page.getByRole("button", { name: /^Select Fixture / });
      await remaining.nth(3).waitFor();
      await retained.waitFor();
      for (let i = 0; i < 4; i++) await remaining.first().click();
      await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
      await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.onboardingCompletionAttempts, 2);
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    // Synthetic paged media follows the same loopback URL contract as
    // real Discover images. It is never fetched from a remote host.
    const pagedFixturePhoto = origin + "/fixture-paged-discover-photo.png";
    await page.route(pagedFixturePhoto, (route) => route.fulfill({contentType:"image/png",body:png}));
    if (process.env.PENCHANT_SMOKE_DISCOVER_WALL_OWNER_AUTOPAGE === "1") {
      const wall = page.getByTestId("paged-discover-wall");
      const oldTitle = "Delayed photo for the former viewer";
      const newTitle = "Fresh photo for the returning viewer";
      const button = (target, name) => target.getByRole("button", { name, exact: true });
      const row = (id, title, visible) => ({
        id, title, category: "Fashion", brand: "Fixture Fabric", user_id: sellerId,
        created_at: "2026-12-21T08:00:00.011112Z",
        image_url: visible ? pagedFixturePhoto : null,
        product_moderation: visible ? null : { status: "hidden", is_hidden: true, is_blurred: false },
      });
      let announceHeld, releaseHeld, markSettled;
      const enteredHeldPage = new Promise((resolve) => { announceHeld = resolve; });
      const holdOldPage = new Promise((resolve) => { releaseHeld = resolve; });
      const oldPageSettled = new Promise((resolve) => { markSettled = resolve; });
      let oldPages = 0;
      const reads = [];
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
        url.searchParams.get("order") === "created_at.desc,id.desc", async (route) => {
        const request = route.request();
        assert.equal(request.method(), "GET");
        const auth = request.headers().authorization;
        assert.match(auth ?? "", /^Bearer (?!offline-test-only$).+/);
        const owner = JSON.parse(Buffer.from(auth.split(".")[1], "base64url")).sub;
        const cursor = new URL(request.url()).searchParams.get("or");
        reads.push({owner,cursor});
        if (owner === commerceBuyerId) {
          assert.equal(cursor, null, "a new viewer starts at the first page");
          return route.fulfill({ json: [row("91000000-0000-4000-8000-000000000001", newTitle, true)] });
        }
        const pass = ++oldPages;
        if (pass > 1) assert.ok(cursor, "filtered rows still advance the old viewer's cursor");
        if (pass <= 2) return route.fulfill({ json: Array.from({length:121}, (_, i) => row(
          "92000000-0000-4000-8000-" + String(500 - (pass - 1) * 120 - i).padStart(12, "0"),
          "Filtered synthetic photo", false,
        )) });
        assert.equal(pass, 3, "only the bounded automatic budget is used");
        announceHeld();
        await holdOldPage;
        try {
          await route.fulfill({ json: [row("92000000-0000-4000-8000-000000000001",oldTitle,true)] }).catch(()=>{});
        } finally { markSettled(); }
      });
      const control = await context.newPage();
      const signIn = async (target, email) => {
        await target.goto(origin + "/sign-in");
        await target.getByPlaceholder("Email", {exact:true}).fill(email);
        await target.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
        await button(target,"Sign in").press("Enter");
        await target.getByRole("tab", {name:/Search$/}).waitFor();
      };
      try {
        await signIn(page, testerEmail);
        await page.getByRole("tab", {name:/Search$/}).press("Enter");
        await enteredHeldPage;
        await control.goto(origin + "/profile");
        await button(control,"Sign Out").press("Enter");
        await control.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
        assert.equal(reads.length, 3, "signed-out discovery does not page");
        await signIn(control,commerceBuyerEmail);
        if (new URL(page.url()).pathname !== "/search") await page.getByRole("tab", {name:/Search$/}).press("Enter");
        const newPhoto = wall.getByRole("button", { name: "Open " + newTitle, exact: true });
        await newPhoto.waitFor();
        releaseHeld();
        await oldPageSettled;
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await wall.getByRole("button", { name: "Open " + oldTitle, exact: true }).count(),0);
        assert.equal(await wall.getByRole("button", { name: "Open Filtered synthetic photo", exact: true }).count(),0);
        assert.equal(reads.length,4);
        assert.equal(reads[3].owner,commerceBuyerId);
        assert.equal(state.saveWrites + state.commerceBuyerSaveAttempts + state.likeWrites,0);
        assert.deepEqual(failures,[]);
      } finally { releaseHeld(); await control.close(); }
      return;
    }

    if (process.env.PENCHANT_SMOKE_PAGED_DISCOVER_SWITCH === "1") {
      const row = (id, title) => ({
        id, title, category:"Fashion",brand:"Fixture Fabric",user_id:sellerId,
        created_at:"2026-12-21T08:00:00.011112Z",image_url:pagedFixturePhoto,
        product_moderation:null,
      });
      let hold, started, completed;
      const oldRequestStarted = new Promise((resolve) => { started=resolve; });
      const oldCanFinish = new Promise((resolve) => { hold=resolve; });
      const oldCompleted = new Promise((resolve) => { completed=resolve; });
      const oldTitle = "Old account delayed discovery";
      const newTitle = "New account renewed discovery";
      const reads = [];
      await page.route((u)=>u.origin===origin && u.pathname==="/rest/v1/products" &&
        u.searchParams.get("order")==="created_at.desc,id.desc", async (route) => {
        const req=route.request();
        assert.equal(req.method(),"GET");
        const auth=req.headers().authorization;
        const owner=JSON.parse(Buffer.from(auth.split(".")[1],"base64url")).sub;
        reads.push(owner);
        assert.equal(new URL(req.url()).searchParams.get("or"),null,"each account starts from the first page");
        if(owner===commerceBuyerId) return route.fulfill({json:[row("91000000-0000-4000-8000-000000000001",newTitle)]});
        started();
        await oldCanFinish;
        try {
          return await route.fulfill({json:[row("92000000-0000-4000-8000-000000000001",oldTitle)]}).catch(()=>{});
        } finally { completed(); }
      });
      const control = await context.newPage();
      const signIn = async (target, email) => {
        await target.getByPlaceholder("Email",{exact:true}).fill(email);
        await target.getByPlaceholder("Password",{exact:true}).fill(testerPassword);
        await target.getByRole("button",{name:"Sign in",exact:true}).click();
      };
      try {
        await page.goto(origin+"/sign-in");
        await signIn(page,testerEmail);
        await page.getByRole("tab",{name:/Search$/}).click();
        const more=page.getByRole("button",{name:"Load more discoveries",exact:true});
        await more.click();
        await oldRequestStarted;
        await control.goto(origin+"/profile");
        await control.getByRole("button",{name:"Sign Out",exact:true}).click();
        await more.waitFor({state:"hidden"});
        await control.goto(origin+"/sign-in");
        await signIn(control,commerceBuyerEmail);
        await more.waitFor();
        await more.click();
        await page.getByRole("button",{name:"Open "+newTitle,exact:true}).waitFor();
        hold();
        await oldCompleted;
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        assert.equal(await page.getByRole("button",{name:"Open "+oldTitle,exact:true}).count(),0);
        assert.equal(reads.length,2);
        assert.notEqual(reads[0],commerceBuyerId);
        assert.equal(reads[1],commerceBuyerId);
        assert.equal(state.saveWrites,0);
        assert.deepEqual(failures,[]);
      } finally { hold(); await control.close(); }
      return;
    }

    if (process.env.PENCHANT_SMOKE_DISCOVER_SETUP_DETAIL_RETURN === "1") {
      const id = "94000000-0000-4000-8000-000000000009";
      const photoName = "Older photo from the signed-in Discover wall";
      const actors = [];
      const withReadRetry = process.env.PENCHANT_SMOKE_DISCOVER_SETUP_DETAIL_RETRY === "1";
      let attemptsAfterSetup = 0;
      const button = (name) => page.getByRole("button", { name, exact:true });
      const gate = page.getByRole("heading", { name: "PENCHANT · Account required", exact:true });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
          url.searchParams.get("id") === "eq." + id, async (route) => {
        assert.equal(route.request().method(), "GET");
        const header = route.request().headers().authorization ?? "";
        if (!header || header === "Bearer offline-test-only") {
          actors.push("public");
          return route.fulfill({ status:403, json:[] });
        }
        const actor = JSON.parse(Buffer.from(header.split(".")[1], "base64url")).sub;
        actors.push(actor);
        if (state.onboardingCompletions > 0 && ++attemptsAfterSetup === 1 && withReadRetry) {
          return route.fulfill({ status: 503, json: { code: "synthetic_detail_read_interruption" } });
        }
        return route.fulfill({ json:[{
          id, title:photoName, category:"Fashion", brand:"Fixture Fabric", user_id:sellerId,
          image_url:pagedFixturePhoto, product_moderation:null,
        }] });
      });
      await page.goto(origin + "/sign-in?listing=" + id + "&fromDiscover=1");
      await gate.waitFor();
      await page.reload();
      await gate.waitFor();
      assert.deepEqual(actors, [], "the protected photo is never read while signed out");
      await page.getByPlaceholder("Email", {exact:true}).fill(testerEmail);
      await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
      await button("Sign in").press("Enter");
      await page.waitForURL((url) => url.pathname === "/onboarding");
      const setup = new URL(page.url()).searchParams;
      assert.equal(setup.get("listing"), id);
      assert.equal(setup.get("fromDiscover"), "1");
      await visibleText("What are you into?").waitFor();
      for (let i=0; i<3; i++) await page.getByRole("button", {name:/^Select /}).first().press("Enter");
      await button("Continue to product picks").press("Enter");
      await button("Select " + fixtureTitle).press("Enter");
      await button("Select " + otherFixtureTitle).press("Enter");
      await button("Continue to summary").press("Enter");
      await button("Enter PENCHANT").press("Enter");
      await page.waitForURL((url) => url.pathname === "/" + id && url.searchParams.get("fromDiscover") === "1");
      if (withReadRetry) {
        await page.getByRole("alert").filter({hasText:"Couldn’t load this listing right now."}).waitFor();
        assert.equal(attemptsAfterSetup,1,"no silent repeat of the signed-in detail lookup");
        assert.equal(await page.getByText(photoName,{exact:true}).count(),0);
        await button("Retry listing").press("Enter");
      }
      await page.getByRole("heading", { name:photoName, exact:true }).waitFor();
      if (withReadRetry) assert.equal(attemptsAfterSetup,2,"the viewer retries the same protected detail once");
      assert.ok(actors.length > 0 && actors.every((actor) => actor === commerceCreatorId),
        "only the signed-in viewer is used; do not fall back to the public photo API");
      assert.equal(state.onboardingCompletions,1);
      assert.equal(state.saveWrites + state.likeWrites,0, "return never performs a photo action");
      if (process.env.PENCHANT_SMOKE_DISCOVER_SETUP_WALL_BACK === "1") {
        const laterTitle = "Next photo on the Discover wall";
        const wallPhoto = {
          id:"95000000-0000-4000-8000-000000000001", title:laterTitle,
          category:"Fashion", brand:"Fixture Fabric", user_id:sellerId,
          created_at:"2026-12-21T08:00:00.011112Z",
          image_url:pagedFixturePhoto, product_moderation:null,
        };
        let discoveryReads = 0;
        await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products" &&
            url.searchParams.get("order") === "created_at.desc,id.desc", async (route) => {
          assert.equal(route.request().method(), "GET");
          const header = route.request().headers().authorization ?? "";
          assert.match(header, /^Bearer (?!offline-test-only$).+/);
          assert.equal(JSON.parse(Buffer.from(header.split(".")[1], "base64url")).sub, commerceCreatorId);
          discoveryReads++;
          return route.fulfill({ json:[wallPhoto] });
        });
        await button("Back from listing").press("Enter");
        await page.waitForURL((url) => url.pathname === "/search");
        await page.getByTestId("paged-discover-wall").getByRole("button", { name:"Open " + laterTitle, exact:true }).waitFor();
        assert.equal(discoveryReads,1);
        assert.equal(await gate.count(),0);
        assert.equal(state.saveWrites + state.likeWrites,0);
      }
      assert.deepEqual(failures,[]);
      return;
    }

    if (process.env.PENCHANT_SMOKE_PAGED_DETAIL_SWITCH === "1") {
      const id = "94000000-0000-4000-8000-000000000001";
      const oldTitle = "Old account delayed photo";
      const newTitle = "New account current photo";
      const photo = (title) => ({
        id, title, category: "Fashion", brand: "Fixture Fabric", user_id: sellerId,
        image_url: pagedFixturePhoto, product_moderation: null,
      });
      let release, started, settled;
      const firstStarted = new Promise((resolve) => { started = resolve; });
      const firstRelease = new Promise((resolve) => { release = resolve; });
      const firstSettled = new Promise((resolve) => { settled = resolve; });
      const viewers = [];
      await page.route((u) => u.origin === origin && u.pathname === "/rest/v1/products" &&
        u.searchParams.get("id") === "eq." + id, async (route) => {
        const req = route.request();
        assert.equal(req.method(), "GET");
        const auth = req.headers().authorization;
        assert.match(auth ?? "", /^Bearer (?!offline-test-only$).+/);
        const owner = JSON.parse(Buffer.from(auth.split(".")[1], "base64url")).sub;
        viewers.push(owner);
        if (owner === commerceBuyerId) return route.fulfill({json: [photo(newTitle)]});
        started();
        await firstRelease;
        try { await route.fulfill({json: [photo(oldTitle)]}).catch(() => {}); }
        finally { settled(); }
      });
      const control = await context.newPage();
      const signIn = async (target, email) => {
        await target.getByPlaceholder("Email", {exact: true}).fill(email);
        await target.getByPlaceholder("Password", {exact: true}).fill(testerPassword);
        await target.getByRole("button", {name: "Sign in", exact: true}).click();
      };
      const title = (text) => page.getByText(text, {exact: true});
      try {
        await page.goto(origin + "/sign-in");
        await signIn(page, testerEmail);
        await page.getByRole("tab", {name: /Feed$/}).waitFor();
        await page.goto(origin + "/" + id + "?fromDiscover=1");
        await firstStarted;
        await control.goto(origin + "/profile");
        await control.getByRole("button", {name: "Sign Out", exact: true}).click();
        await title("Photo unavailable").waitFor();
        assert.equal(viewers.length, 1, "no guest photo read");
        await control.goto(origin + "/sign-in");
        await signIn(control, commerceBuyerEmail);
        await title(newTitle).waitFor();
        release();
        await firstSettled;
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        assert.equal(await title(oldTitle).count(), 0);
        assert.equal(await title(newTitle).count(), 1);
        assert.deepEqual(viewers.slice(1), [commerceBuyerId]);
        assert.notEqual(viewers[0], commerceBuyerId);
        assert.equal(state.saveWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await control.close();
      }
      return;
    }

    if (process.env.PENCHANT_SMOKE_PAGED_DISCOVER_EMPTY === "1") {
      const entries = Array.from({length:361}, (_,i)=>({
        id:"90000000-0000-4000-8000-"+String(800-i).padStart(12,"0"),
        title:"Sparse fixture "+i,category:"Fashion",brand:"Fixture Fabric", user_id:sellerId,
        created_at:"2026-12-21T08:00:00.011112Z",image_url:pagedFixturePhoto,
        product_moderation:i<360 ? {status:"hidden",is_hidden:true} : null,
      }));
      let pages=0;
      const markers=[];
      await page.route((u)=>u.origin===origin && u.pathname==="/rest/v1/products" &&
        u.searchParams.get("order")==="created_at.desc,id.desc", async (route) => {
        assert.equal(route.request().method(),"GET");
        const url=new URL(route.request().url());
        markers.push(url.searchParams.get("or"));
        const start=pages++*120;
        return route.fulfill({json:entries.slice(start,start+121)});
      });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", {exact:true}).fill(testerEmail);
      await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
      await page.getByRole("button", {name:"Sign in",exact:true}).click();
      await page.getByRole("tab", {name:/Search$/}).click();
      const more=page.getByRole("button",{name:"Load more photos",exact:true});
      await more.waitFor();
      assert.equal(pages,3);
      assert.equal(await page.getByRole("button",{name:/^Open Sparse fixture/}).count(),0);
      await more.click();
      await page.getByRole("button",{name:"Open Sparse fixture 360",exact:true}).waitFor();
      await more.waitFor({state:"hidden"});
      assert.equal(pages,4);
      assert.equal(new Set(markers).size,4);
      assert.equal(state.saveWrites,0);
      assert.deepEqual(failures,[]);
      return;
    }

    if (process.env.PENCHANT_SMOKE_PAGED_DISCOVER === "1") {
      const entries = Array.from({length:121}, (_,i)=>({
        id:"90000000-0000-4000-8000-"+String(800-i).padStart(12,"0"),
        title:"Paged photo "+i,category:"Fashion",brand:"Fixture Fabric", user_id:sellerId,
        created_at:"2026-12-21T08:00:00.011112Z",image_url:pagedFixturePhoto,
        product_moderation:i===2 ? {status:"hidden",is_hidden:true} : null,
      }));
      const verifyDetail = process.env.PENCHANT_SMOKE_PAGED_DISCOVER_DETAIL === "1";
      let detailReads=0;
      if (verifyDetail) await page.route((u)=>u.origin===origin && u.pathname==="/rest/v1/products" &&
        u.searchParams.get("id")==="eq."+entries[120].id, (route)=>{
        const req=route.request();
        assert.equal(req.method(),"GET");
        assert.match(req.headers().authorization ?? "",/^Bearer (?!offline-test-only$).+/);
        if(++detailReads===1) return route.fulfill({status:503,json:{message:"Offline fixture outage"}});
        if(detailReads===3) return route.fulfill({json:[{...entries[120],title:"Newly hidden fixture",product_moderation:{status:"hidden",is_hidden:true}}]});
        return route.fulfill({json:[entries[120]]});
      });
      let attempts=0;
      const nextPaths=[];
      await page.route((u)=>u.origin===origin && u.pathname==="/rest/v1/products" &&
        u.searchParams.get("order")==="created_at.desc,id.desc", async (route) => {
        assert.equal(route.request().method(),"GET");
        const u=new URL(route.request().url());
        assert.equal(u.searchParams.get("limit"),"121");
        attempts++;
        if(attempts===1) return route.fulfill({status:503,json:{message:"synthetic outage"}});
        if(attempts===2) return route.fulfill({json:entries});
        nextPaths.push(u.searchParams.get("or"));
        return route.fulfill({json:[entries[120]]});
      });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", {exact:true}).fill(testerEmail);
      await page.getByPlaceholder("Password", {exact:true}).fill(testerPassword);
      await page.getByRole("button", {name:"Sign in",exact:true}).click();
      await page.getByRole("tab", {name:/Search$/}).click();
      const wallMode = process.env.PENCHANT_SMOKE_PAGED_DISCOVER_WALL === "1";
      const more=page.getByRole("button",{name:"Load more discoveries",exact:true});
      if (!wallMode) await more.click();
      await page.getByRole("button",{name:"Retry more photos",exact:true}).click();
      await page.getByRole("button",{name:"Open Paged photo 0",exact:true}).waitFor();
      assert.equal(await page.getByRole("button",{name:"Open Paged photo 2",exact:true}).count(),0);
      if (wallMode) {
        const wall=page.getByTestId("paged-discover-wall");
        const tiles=wall.getByTestId("discover-wall-tile");
        const box=await Promise.all([0,1,2,3].map(i=>tiles.nth(i).boundingBox()));
        assert.equal(box[0].y,box[2].y);
        assert.ok(box[3].y>box[0].y);
        assert.equal((await wall.innerText()).trim(),"");
        const searchField = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
        const originalFieldTop = await searchField.evaluate((element) => element.getBoundingClientRect().top);
        await wall.evaluate((node)=>{
          let p=node.parentElement;
          while(p && !(p.scrollHeight>p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p=p.parentElement;
          if(!p) throw Error("Expected scrollable search wall");
          p.scrollTop=p.scrollHeight;
        });
        const older = page.getByRole("button",{name:"Open Paged photo 120",exact:true});
        await older.waitFor();
        await page.waitForFunction(({ label, top }) => {
          const input = [...document.querySelectorAll("input")].find((field) => field.placeholder === label);
          return input && input.getBoundingClientRect().top < top - 30;
        }, { label: "Photos, creators, categories, brands", top: originalFieldTop });
        if (process.env.PENCHANT_SMOKE_DISCOVER_TAB_RESELECT === "1") {
          const pageReads = attempts;
          await page.getByRole("tab", {name:/Search$/}).press("Enter");
          await page.waitForFunction(({label,top}) => {
            const field = [...document.querySelectorAll("input")].find((input) => input.placeholder === label);
            return field && Math.abs(field.getBoundingClientRect().top - top) <= 2;
          },{label:"Photos, creators, categories, brands",top:originalFieldTop});
          assert.equal(await searchField.inputValue(),"");
          assert.equal(attempts,pageReads,"reselecting Search must not restart the discovery cursor");
          assert.equal(page.url(),origin + "/search");
          assert.equal(await older.count(),1,"loaded wall tiles remain available");
        }
        if (verifyDetail) {
          const keyboardRoundTrip = process.env.PENCHANT_SMOKE_PAGED_DISCOVER_KEYBOARD === "1";
          const scrollTop = () => wall.evaluate((node) => {
            let parent = node.parentElement;
            while (parent && !(parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY))) {
              parent = parent.parentElement;
            }
            if (!parent) throw Error("Expected visible wall scroll container");
            return parent.scrollTop;
          });
          const press = (control) => keyboardRoundTrip ? control.press("Enter") : control.click();
          if (keyboardRoundTrip) await older.scrollIntoViewIfNeeded();
          const before = keyboardRoundTrip ? await scrollTop() : 0;
          await press(older);
          await page.waitForURL((url)=>url.pathname==="/"+entries[120].id && url.searchParams.get("fromDiscover")==="1");
          await press(page.getByRole("button",{name:/Retry/}).last());
          const title = page.getByText("Paged photo 120",{exact:true});
          await title.waitFor();
          if (keyboardRoundTrip) {
            await page.waitForFunction(() => document.activeElement?.textContent === "Paged photo 120");
          }
          assert.equal(detailReads,2);
          await press(page.getByRole("button",{name:"Back from listing",exact:true}));
          await page.waitForURL((url)=>url.pathname==="/search");
          await older.waitFor();
          if (keyboardRoundTrip) {
            await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Open Paged photo 120");
            assert.ok(before > 0);
            assert.ok(Math.abs((await scrollTop()) - before) <= 2, "return preserved the wall scroll position");
          }
          assert.equal(detailReads,2);
          await older.click();
          await page.getByText("Photo unavailable",{exact:true}).waitFor();
          assert.equal(detailReads,3);
          assert.equal(await page.getByText("Newly hidden fixture",{exact:true}).count(),0);
        }
      } else {
        // A busy button can disappear before the asynchronous page request
        // reaches the backend; require the continuation receipt, not just CSS.
        const continuation = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === origin && url.pathname === "/rest/v1/products" &&
            url.searchParams.get("order") === "created_at.desc,id.desc" &&
            url.searchParams.has("or") && response.request().method() === "GET";
        });
        await more.click();
        const response = await continuation;
        assert.equal(response.ok(), true);
        await response.finished();
        await more.waitFor({state:"hidden"});
      }
      assert.equal(nextPaths.length, 1, "there should be one continuation request");
      assert.match(nextPaths[0], /created_at\.lt\.2026-12-21T08:00:00\.011112Z/);
      assert.ok(nextPaths[0].includes("id.lt." + entries[119].id), "same-timestamp rows retain a stable UUID tie-break");
      assert.equal(attempts,3);
      assert.equal(state.saveWrites,0);
      assert.deepEqual(failures,[]);
      return;
    }

    if (requiredAccountSetupSmoke) {
      const route = (pathname) => (url) => url.origin === origin && url.pathname === pathname;
      const next = (label) => page.getByRole("button", { name: label, exact: true });
      await page.goto(origin + "/upload");
      await page.getByRole("heading", { name: "PENCHANT · Account required", exact: true }).waitFor();
      await page.waitForURL(route("/sign-in"), { waitUntil: "domcontentloaded" });
      assert.equal(state.catalogReads, 0);
      state.failEligibilityRead = true;
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await next("Sign in").click();
      const setupError = page.getByRole("alert").filter({ hasText: "Couldn’t check your setup status." });
      await setupError.waitFor();
      assert.equal(state.signIns, 1, "this is a setup error after sign-in, not a login failure");
      assert.equal(state.onboardingCompletions, 0);
      state.failEligibilityRead = false;
      await next("Retry setup check").click();
      await page.waitForURL(route("/onboarding"));
      await setupError.waitFor({ state: "hidden" });
      await visibleText("What are you into?").waitFor();
      for (let i=0; i<3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      await next("Continue to product picks").click();
      await next(`Select ${fixtureTitle}`).click();
      await next(`Select ${otherFixtureTitle}`).click();
      await next("Continue to summary").click();
      await next("Enter PENCHANT").click();
      await page.getByRole("tab", { name: /Feed$/ }).waitFor();
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (authAttemptFeedbackSmoke) {
      let signupRequests = 0;
      let tokenRequests = 0;
      await page.route((url) => url.origin === origin && url.pathname === "/auth/v1/signup", async (route) => {
        signupRequests++;
        return route.fulfill({ status: 422, json: { error_code: "signup_disabled", msg: "Synthetic signup failure detail" } });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/auth/v1/token", async (route) => {
        tokenRequests++;
        if (tokenRequests === 1) return route.fulfill({ status: 429, json: { error_code: "over_request_rate_limit", msg: "Synthetic retry detail" } });
        if (tokenRequests === 2) return route.fulfill({ status: 400, json: { error_code: "invalid_credentials", msg: "Synthetic credentials detail" } });
        return route.fallback();
      });
      await page.goto(origin + "/sign-in");
      await visibleText("Need an account? Sign up").click();
      const email = page.getByPlaceholder("Email", { exact: true });
      const password = page.getByPlaceholder("Password", { exact: true });
      const alert = page.getByRole("alert");
      await email.fill(testerEmail);
      await password.fill(testerPassword);
      await page.getByRole("button", { name: "Sign up", exact: true }).click();
      await alert.filter({ hasText: "Sign in with an existing account" }).waitFor();
      await visibleText("Have an account? Sign in").click();
      assert.equal(await email.inputValue(), testerEmail);
      assert.equal(await password.inputValue(), "");
      await password.fill(testerPassword);
      const signIn = page.getByRole("button", { name: "Sign in", exact: true });
      await signIn.click();
      await alert.filter({ hasText: "Too many attempts" }).waitFor();
      await signIn.click();
      await alert.filter({ hasText: "Check your email and password" }).waitFor();
      assert.equal(await page.getByRole("tab").count(), 0);
      assert.equal(await page.getByText(/Synthetic .* detail/).count(), 0);
      await signIn.click();
      await page.getByRole("tab", { name: /Feed$/ }).waitFor();
      assert.equal(signupRequests, 1);
      assert.equal(tokenRequests, 3);
      assert.equal(state.signIns, 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (appAccountGateSmoke && process.env.PENCHANT_SMOKE_ACCOUNT_SLOW_SIGNIN !== "1") {
      const isAccountEntry = (url) => url.origin === origin && url.pathname === "/sign-in";
      const required = page.getByRole("heading", { name: "PENCHANT · Account required", exact: true });
      for (const path of ["/", "/upload", "/search", "/" + productId]) {
        await page.goto(origin + path);
        await required.waitFor();
        await page.waitForURL(isAccountEntry, { waitUntil: "domcontentloaded" });
        assert.equal(await page.getByRole("tab").count(), 0);
      }
      assert.equal(state.catalogReads, 0, "signed-out routes must not read private catalogue data");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
      await page.getByRole("tab", { name: /Feed$/ }).waitFor();
      assert.equal(state.signIns, 1);
      await page.goto(origin + "/profile");
      await page.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
      await required.waitFor();
      await page.waitForURL(isAccountEntry, { waitUntil: "domcontentloaded" });
      assert.equal(await page.getByRole("tab").count(), 0);
      const reads = state.catalogReads;
      if (appAccountHistory) {
        const kioskPath = origin + "/search";
        await page.goto(kioskPath);
        await required.waitFor();
        await page.waitForURL(isAccountEntry, { waitUntil: "domcontentloaded" });
        await page.goBack({ waitUntil: "domcontentloaded" });
        await required.waitFor();
        await page.waitForURL(isAccountEntry, { waitUntil: "domcontentloaded" });
        assert.equal(await page.getByRole("tab").count(), 0);
        await page.reload({ waitUntil: "domcontentloaded" });
        await required.waitFor();
        assert.equal(await page.getByRole("tab").count(), 0);
        assert.equal(state.catalogReads, reads, "Back and reload while signed out cannot read the catalog");
      }
      await page.goto(origin + "/upload");
      await required.waitFor();
      assert.equal(state.catalogReads, reads);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (signInRequiredSmoke) {
      await page.goto(origin + "/sign-in");
      const signIn = page.getByRole("button", { name: "Sign in", exact: true });
      const alert = page.getByRole("alert");
      let requests = 0;
      page.on("request", (request) => {
        if (request.method() === "POST" && new URL(request.url()).pathname === "/auth/v1/token") requests++;
      });
      await signIn.click();
      await alert.filter({ hasText: "Enter your email and password." }).waitFor();
      const email = page.getByRole("textbox", { name: "Email", exact: true });
      const password = page.getByPlaceholder("Password", { exact: true });
      await email.fill(testerEmail);
      await email.press("Enter");
      assert.equal(await password.evaluate((input) => input === document.activeElement), true,
        "Next on Email should move to Password without attempting sign-in");
      assert.equal(requests, 0);
      await password.press("Enter");
      await alert.filter({ hasText: "Enter your password." }).waitFor();
      assert.equal(requests, 0);
      const isToken = (url) => url.pathname === "/auth/v1/token";
      let releaseToken;
      const replyGate = new Promise((resolve) => { releaseToken = resolve; });
      await page.route(isToken, async (route) => {
        await replyGate;
        await route.continue().catch((error) => {
          if (!/closed|cancelled/i.test(error.message)) throw error;
        });
      });
      try {
        await password.fill(testerPassword);
        await Promise.all([
          page.waitForRequest((request) => isToken(new URL(request.url()))),
          password.press("Enter"),
        ]);
        const switchMode = page.getByText("Need an account? Sign up", { exact: true });
        assert.equal(await switchMode.evaluate((label) => label.closest("[aria-disabled='true']") !== null),
          true, "Sign-up must be unavailable while sign-in is pending");
        await password.press("Enter");
        assert.equal(requests, 1, "Pressing Go again must not send a second sign-in request");
        assert.equal(state.signIns, 0, "The simulated request is still pending");
        if (process.env.PENCHANT_SMOKE_ACCOUNT_SLOW_SIGNIN === "1") {
          await page.getByRole("status").filter({ hasText: "Still waiting to sign in" }).waitFor({ timeout: 10_000 });
          assert.equal(await signIn.isDisabled(), true);
          assert.equal(await page.getByRole("tab").count(), 0);
          assert.equal(requests, 1);
        }
      } finally {
        releaseToken();
      }
      await page.waitForURL(origin + "/");
      assert.equal(requests, 1);
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (passwordSmoke) {
      await page.goto(origin + "/sign-in");
      const password = page.getByPlaceholder("Password", { exact: true });
      await password.fill("offline-wrong-password");
      assert.equal(await password.evaluate((input) => input.type), "password");
      await page.getByRole("button", { name: "Show password", exact: true }).click();
      assert.equal(await password.evaluate((input) => input.type), "text");
      assert.equal(await password.inputValue(), "offline-wrong-password");
      await page.getByRole("button", { name: "Hide password", exact: true }).click();
      assert.equal(await password.evaluate((input) => input.type), "password");
      await page.getByRole("button", { name: "Show password", exact: true }).click();
      await visibleText("Need an account? Sign up").click();
      assert.equal(await password.evaluate((input) => input.type), "password");
      assert.equal(await password.inputValue(), "");
      await visibleText("Have an account? Sign in").click();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await password.fill("offline-wrong-password");
      await page.getByRole("button", { name: "Show password", exact: true }).click();
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "Couldn’t sign in." }).waitFor();
      assert.equal(await password.evaluate((input) => input.type), "password");
      assert.equal(state.invalidPasswords, 1);
      assert.equal(state.signIns, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (sellerFollowSessionSmoke) {
      const signIn = async (target) => {
        await target.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await target.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await target.getByRole("button", { name: "Sign in", exact: true }).click();
      };
      await page.goto(origin + "/sign-in");
      await signIn(page);
      await page.waitForURL(origin + "/");
      state.followingSeller = true;
      state.failSellerFollowingList = true;
      const followList = `${origin}/seller-follows?userId=${sellerId}`;
      await page.goto(followList);
      const row = page.getByRole("button", { name: "View Fixture Tester's profile", exact: true });
      await row.waitFor();
      const authTab = await context.newPage();
      const isFollowRead = (url) => url.pathname === "/rest/v1/user_follows";
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      let oldReadObserved;
      const readInProgress = new Promise((resolve) => { oldReadObserved = resolve; });
      let holdOld = true;
      const pendingReads = [];
      const handleRead = async (route) => {
        const signedIn = route.request().headers().authorization?.includes("local-fixture-not-a-signature");
        if (!signedIn) return route.fulfill({ status: 403, json: { message: "Synthetic guest follow read denied" } });
        if (!holdOld) return route.continue();
        // Snapshot the original response while authorized, then delay delivery.
        const reply = await route.fetch();
        oldReadObserved();
        await gate;
        try { await route.fulfill({ response: reply }); } catch { /* old request can abort on sign-out */ }
      };
      const trackedRead = (route) => {
        const request = handleRead(route);
        pendingReads.push(request);
        return request;
      };
      try {
        await authTab.goto(origin + "/profile");
        await authTab.getByText(testerEmail, { exact: true }).waitFor();
        await page.route(isFollowRead, trackedRead);
        await page.getByRole("tab", { name: "Following", exact: true }).click();
        await page.getByRole("button", { name: "Retry Following", exact: true }).click();
        await Promise.race([readInProgress, page.waitForTimeout(3000).then(() => assert.fail("no old follow read"))]);
        await authTab.getByText("Sign Out", { exact: true }).click();
        await page.getByRole("alert").filter({ hasText: "Couldn’t load followers." }).waitFor();
        await row.waitFor({ state: "hidden" });
        holdOld = false;
        release();
        await Promise.all(pendingReads);
        assert.equal(await row.count(), 0, "late reads cannot repopulate the former viewer’s rows");
        state.failSellerFollowingList = false;
        await authTab.getByText("Sign In", { exact: true }).click();
        await signIn(authTab);
        await row.waitFor();
        assert.equal(state.signIns, 2);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await authTab.close();
      }
      return;
    }

    if (sellerFollowRetryFocusSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      state.failSellerFollowingList = true;
      await page.goto(`${origin}/seller-follows?userId=${sellerId}&type=following`);
      const alert = page.getByRole("alert").filter({ hasText: "Couldn’t load following." });
      await alert.waitFor();
      const retry = page.getByRole("button", { name: "Retry Following", exact: true });
      const retrying = page.getByRole("button", { name: "Retrying…", exact: true });
      const readFollowing = (url) => url.pathname === "/rest/v1/user_follows" &&
        url.searchParams.get("follower_id") === `eq.${sellerId}`;
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      const delayed = async (route) => { await gate; await route.continue(); };
      await page.route(readFollowing, delayed);
      try {
        await retry.press("Enter");
        await retrying.waitFor();
        assert.equal(await retrying.evaluate((node) => node === document.activeElement), true);
        await alert.waitFor();
        assert.equal(await visibleText("Not following anyone yet").count(), 0);
      } finally {
        release();
      }
      await retry.waitFor();
      assert.equal(await retry.evaluate((node) => node === document.activeElement), true);
      await page.unroute(readFollowing, delayed);
      state.failSellerFollowingList = false;
      await retry.press("Enter");
      await visibleText("Not following anyone yet").waitFor();
      const tab = page.getByRole("tab", { name: "Following (0)", exact: true });
      await page.waitForFunction((id) => document.activeElement?.id === id, await tab.getAttribute("id"));
      assert.equal(await tab.getAttribute("aria-selected"), "true");
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerFollowersReturnSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      state.followingSeller = true;
      const seller = `${origin}/seller/${sellerId}`;
      const directoryType = (type) => (url) => url.pathname === "/seller-follows" &&
        url.searchParams.get("userId") === sellerId && url.searchParams.get("type") === type;
      await page.goto(seller);
      const followingCount = page.getByRole("button", { name: "View 0 following", exact: true });
      const followerCount = page.getByRole("button", { name: "View 1 follower", exact: true });
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 760 });
        await followingCount.waitFor();
        const [followersArea, followingArea] = await Promise.all([
          followerCount.boundingBox(), followingCount.boundingBox(),
        ]);
        assert.ok(followersArea && followingArea);
        assert.ok(followersArea.height >= 44 && followingArea.height >= 44);
        if (width === 320) {
          assert.equal(followersArea.x, followingArea.x);
          assert.ok(followersArea.y + followersArea.height <= followingArea.y);
        } else {
          assert.ok(followersArea.x + followersArea.width <= followingArea.x);
        }
      }
      const followingCountId = await followingCount.getAttribute("id");
      assert.ok(followingCountId);
      await followingCount.press("Enter");
      await page.waitForURL(directoryType("following"));
      const following = page.getByRole("tab", { name: "Following (0)", exact: true });
      await following.waitFor();
      assert.equal(await following.getAttribute("aria-selected"), "true");
      const followers = page.getByRole("tab", { name: "Followers (1)", exact: true });
      const expectTab = async (selected, other) => {
        assert.equal(await selected.getAttribute("aria-selected"), "true");
        assert.equal(await selected.getAttribute("tabindex"), "0");
        assert.equal(await other.getAttribute("tabindex"), "-1");
        assert.equal(await selected.evaluate((node) => document.activeElement === node), true);
        const panel = page.getByRole("tabpanel");
        assert.equal(await panel.getAttribute("id"), await selected.getAttribute("aria-controls"));
        assert.equal(await panel.getAttribute("aria-labelledby"), await selected.getAttribute("id"));
      };
      await following.press("Home");
      await expectTab(followers, following);
      await followers.press("ArrowLeft");
      await expectTab(following, followers);
      await following.press("ArrowRight");
      await expectTab(followers, following);
      await followers.press("End");
      await expectTab(following, followers);
      await following.press("Home");
      await expectTab(followers, following);
      const row = page.getByRole("button", { name: "View Fixture Tester's profile", exact: true });
      const id = await row.getAttribute("id");
      assert.ok(id);
      await row.press("Enter");
      await page.waitForURL((url) => url.pathname.startsWith("/seller/") && url.pathname !== `/seller/${sellerId}`);
      await page.getByRole("button", { name: "Back from creator", exact: true }).click();
      await page.waitForURL(directoryType("following"));
      await page.waitForFunction((target) => document.activeElement?.id === target, id);
      assert.equal(await followers.getAttribute("aria-selected"), "true");
      const backFromDirectory = page.getByRole("button", { name: "Back from followers", exact: true });
      await backFromDirectory.press("Enter");
      await page.waitForURL(seller);
      await page.waitForFunction((target) => document.activeElement?.id === target, followingCountId);
      const followerCountId = await followerCount.getAttribute("id");
      assert.ok(followerCountId);
      await followerCount.press("Enter");
      await page.waitForURL(directoryType("followers"));
      await followers.waitFor();
      assert.equal(await followers.getAttribute("aria-selected"), "true");
      await backFromDirectory.press("Enter");
      await page.waitForURL(seller);
      await page.waitForFunction((target) => document.activeElement?.id === target, followerCountId);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerScrollReturnSmoke) {
      state.sellerPriceFixture = true;
      await page.setViewportSize({ width: 320, height: 500 });
      const sellerUrl = origin + "/seller/" + sellerId;
      await page.goto(sellerUrl);
      const tile = page.getByRole("button", { name: "Open Fixture Unknown Price", exact: true });
      await tile.scrollIntoViewIfNeeded();
      const scrollPosition = (element) => {
        for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollHeight > parent.clientHeight &&
              /auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent.scrollTop;
        }
        return 0;
      };
      const listingId = await tile.getAttribute("id");
      const previous = await tile.evaluate(scrollPosition);
      assert.ok(previous > 100, "the fixture must scroll far enough to detect a reset");
      await tile.click();
      await page.waitForURL(origin + "/00000000-0000-4000-8000-000000000092");
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(sellerUrl);
      await tile.waitFor();
      await page.waitForFunction(({ id, y }) => {
        const element = document.getElementById(id);
        for (let parent = element?.parentElement; parent; parent = parent.parentElement) {
          if (parent.scrollHeight > parent.clientHeight &&
              /auto|scroll/.test(getComputedStyle(parent).overflowY)) return Math.abs(parent.scrollTop - y) < 4;
        }
        return false;
      }, { id: listingId, y: previous }, { timeout: 2000 }).catch(async (error) => {
        throw new Error(`Back scroll expected ${previous}; observed ${await tile.evaluate(scrollPosition)}`, { cause: error });
      });
      assert.deepEqual(failures, []);
      return;
    }

    if (creatorProfileDeadlineSmoke) {
      const report = page.getByRole("button", { name: "Report creator page problem privately", exact: true });
      if (creatorPrivateReadFeedback) {
        state.failSellerProfile = true;
        await page.goto(origin + "/seller/" + sellerId);
        await page.getByRole("alert").filter({ hasText: "Couldn’t load this creator" }).waitFor();
        assert.equal(await report.count(), 0, "guests cannot open the outage report");
        state.failSellerProfile = false;
      }
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const creatorPosts = (url) => url.pathname === "/rest/v1/products" &&
        url.searchParams.get("user_id") === `eq.${sellerId}`;
      let holdOnce = true;
      let countReads = 0;
      const creatorCounts = (request) => {
        const url = new URL(request.url());
        if (request.method() === "HEAD" && url.pathname === "/rest/v1/user_follows" &&
          [url.searchParams.get("follower_id"), url.searchParams.get("following_id")].includes(`eq.${sellerId}`)) countReads++;
      };
      page.on("request", creatorCounts);
      let release, resolveHeld;
      const gate = new Promise((resolve) => { release = resolve; });
      const pending = new Promise((resolve) => { resolveHeld = resolve; });
      let lateResponse;
      const handler = (route) => {
        if (!holdOnce) return route.continue();
        holdOnce = false;
        resolveHeld();
        lateResponse = gate.then(() => route.fulfill({ status: 200, json: [] }).catch(() => {}));
        return lateResponse;
      };
      await page.route(creatorPosts, handler);
      try {
        await page.goto(origin + "/seller/" + sellerId);
        await Promise.race([pending, page.waitForTimeout(3000).then(() => assert.fail("creator photo read did not start"))]);
        const tile = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
        assert.equal(await tile.count(), 0);
        await page.getByRole("alert").filter({ hasText: "Couldn’t load this creator" }).waitFor({ timeout: 11000 });
        assert.equal(countReads, 0, "optional reads only start after the creator and photos are verified");
        assert.equal(await tile.count(), 0, "a held catalog cannot become an empty or stale creator profile");
        if (creatorPrivateReadFeedback) {
          await reportCreatorPageReadProblem(page, { origin, viewerId: commerceCreatorId });
        } else {
          assert.equal(await report.count(), 0, "no shortcut or collection when the Ledger is off");
        }
        await page.getByRole("button", { name: "Retry creator", exact: true }).press("Enter");
        await tile.waitFor();
        await page.getByRole("button", { name: "View 0 following", exact: true }).waitFor();
        assert.equal(countReads, 2);
        release();
        await lateResponse;
        await tile.waitFor();
        assert.equal(await report.count(), 0, "the outage-only shortcut disappears after recovery");
        assert.equal(await page.getByRole("button", { name: "Retry creator", exact: true }).count(), 0);
        assert.equal(state.followWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        page.off("request", creatorCounts);
        await page.unroute(creatorPosts, handler);
      }
      return;
    }

    if (creatorCountDeadlineSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const followCountRead = (url) => url.pathname === "/rest/v1/user_follows" &&
        url.searchParams.get("following_id") === `eq.${sellerId}`;
      let held = 0;
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      const filesInFlight = [];
      const hold = (route) => {
        if (route.request().method() !== "HEAD") return route.continue();
        held++;
        if (held > 1) return route.continue();
        const reply = gate.then(async () => {
          await route.fulfill({ status: 200, headers: { "Content-Range": "*/9" } }).catch(() => {});
        });
        filesInFlight.push(reply);
        return reply;
      };
      await page.route(followCountRead, hold);
      try {
        await page.goto(origin + "/seller/" + sellerId);
        const tile = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
        await tile.waitFor();
        await visibleText("Checking follower and following counts…").waitFor();
        assert.equal(held, 1);
        await page.getByRole("button", { name: "View 0 following", exact: true }).waitFor();
        const filter = page.getByPlaceholder("Search this creator’s posts", { exact: true });
        await filter.fill("TRÁIL");
        await tile.waitFor();
        await visibleText("Some follower counts are unavailable.").waitFor();
        await page.getByRole("button", { name: "View followers", exact: true }).waitFor();
        const retry = page.getByRole("button", { name: "Retry counts", exact: true });
        await retry.press("Enter");
        const recovered = page.getByRole("button", { name: "View 0 followers", exact: true });
        await recovered.waitFor();
        await visibleText("Follower and following counts updated.").waitFor();
        assert.equal(await recovered.evaluate((node) => node === document.activeElement), true);
        release();
        await Promise.all(filesInFlight);
        await tile.waitFor();
        assert.equal(await filter.inputValue(), "TRÁIL");
        assert.equal(await page.getByRole("button", { name: "View 9 followers", exact: true }).count(), 0);
        assert.equal(held, 2, "manual retry only and no duplicate count reads");
        assert.equal(state.followWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(followCountRead, hold);
      }
      return;
    }

    if (sellerLoadRecoverySmoke) {
      const sellerUrl = origin + "/seller/" + sellerId;
      const sellerProducts = (url) => url.pathname === "/rest/v1/products" &&
        url.searchParams.get("user_id") === `eq.${sellerId}`;
      let releaseSeller;
      const holdRequest = new Promise((resolve) => { releaseSeller = resolve; });
      await page.setViewportSize({ width: 320, height: 560 });
      await page.route(sellerProducts, async (route) => {
        await holdRequest;
        await route.continue().catch(() => {}); // Leaving the route may abort its read.
      });
      const back = page.getByRole("button", { name: "Back from creator", exact: true });
      try {
        await page.goto(sellerUrl);
        await visibleText("Loading creator profile…").waitFor();
        const hitArea = await back.boundingBox();
        assert.ok(hitArea && hitArea.height >= 44);
        await back.press("Enter");
        await page.waitForURL(origin + "/search");
      } finally {
        releaseSeller();
      }
      await page.unroute(sellerProducts);

      state.failSellerProfile = true;
      await page.goto(sellerUrl);
      await page.getByRole("alert").filter({ hasText: "Couldn’t load this creator" }).waitFor();
      assert.equal(await back.count(), 1);
      const tile = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      assert.equal(await tile.count(), 0, "an unverified seller must not show stale listings");
      assert.equal(await page.getByRole("button", { name: "Go to Search", exact: true }).count(), 0);
      state.failSellerProfile = false;
      state.failSellerCounts = "followers";
      await page.getByRole("button", { name: "Retry creator", exact: true }).press("Enter");
      await tile.waitFor();
      assert.equal(await back.count(), 1);
      const following = page.getByRole("button", { name: "View 0 following", exact: true });
      await following.waitFor();
      const retryCounts = page.getByRole("button", { name: "Retry counts", exact: true });
      const filter = page.getByPlaceholder("Search this creator’s posts", { exact: true });
      await filter.fill("TRÁIL");
      await tile.waitFor();
      await retryCounts.waitFor();
      assert.equal(await page.getByRole("button", { name: "View 0 followers", exact: true }).count(), 0);
      const reads = [];
      const sellerReads = [];
      const countQuery = (url) => url.pathname === "/rest/v1/user_follows";
      const pageRead = (request) => {
        const url = new URL(request.url());
        if (sellerProducts(url) || (url.pathname === "/rest/v1/user_profiles" &&
          url.searchParams.get("user_id") === `eq.${sellerId}`)) sellerReads.push(url.pathname);
      };
      page.on("request", pageRead);
      let releaseCounts;
      const countsGate = new Promise((resolve) => { releaseCounts = resolve; });
      await page.route(countQuery, async (route) => {
        if (route.request().method() !== "HEAD") return route.continue();
        reads.push(new URL(route.request().url()).searchParams.get("select"));
        await countsGate;
        await route.fulfill({ status: 200, headers: { "Content-Range": "*/0" } });
      });
      try {
        await retryCounts.press("Enter");
        await visibleText("Checking follower and following counts…").waitFor();
        await retryCounts.press("Enter");
        await following.waitFor();
        await tile.waitFor();
        assert.equal(await filter.inputValue(), "TRÁIL");
      } finally {
        releaseCounts();
      }
      const recovered = page.getByRole("button", { name: "View 0 followers", exact: true });
      await recovered.waitFor();
      await visibleText("Follower and following counts updated.").waitFor();
      assert.equal(await recovered.evaluate((element) => element === document.activeElement), true);
      assert.deepEqual(reads, ["follower_id"], "retry reads only the missing count, once");
      assert.deepEqual(sellerReads, [], "retry must not reload the profile or listings");
      await page.unroute(countQuery);
      page.off("request", pageRead);
      const missing = await context.newPage();
      missing.on("pageerror", (error) => failures.push(error.message));
      await missing.setViewportSize({ width: 320, height: 560 });
      await missing.goto(origin + "/seller/" + missingSellerId);
      await missing.getByRole("alert").filter({ hasText: "Creator not found" }).waitFor();
      assert.equal(await missing.getByRole("button", { name: "Retry creator", exact: true }).count(), 0);
      assert.equal(await missing.getByRole("button", { name: "Back from creator", exact: true }).count(), 1);
      const search = missing.getByRole("button", { name: "Go to Search", exact: true });
      const target = await search.boundingBox();
      assert.ok(target && target.height >= 44 && target.width >= 44);
      await search.press("Enter");
      await missing.waitForURL(origin + "/search");
      await missing.getByPlaceholder("Photos, creators, categories, brands", { exact: true }).waitFor();
      assert.equal(state.followWrites, 0);
      await missing.close();
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerImpressionSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");

      const sellerUrl = origin + "/seller/" + sellerId;
      const tile = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const events = [];
      const sellerOpens = [];
      const isSellerOpen = (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return false;
        const event = request.postDataJSON();
        return event.event_type === "seller_open" && event.seller_id === sellerId &&
          event.metadata?.source === "seller_profile";
      };
      const isListingView = (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return false;
        const event = request.postDataJSON();
        return event.event_type === "product_impression" && event.product_id === productId &&
          event.metadata?.source === "seller_profile";
      };
      page.on("request", (request) => {
        if (isListingView(request)) events.push(request.postDataJSON());
        if (isSellerOpen(request)) sellerOpens.push(request.postDataJSON());
      });
      const visitSeller = async () => {
        const firstView = page.waitForResponse((response) => isListingView(response.request()));
        const firstOpen = page.waitForResponse((response) => isSellerOpen(response.request()));
        await page.goto(sellerUrl);
        await tile.scrollIntoViewIfNeeded();
        assert.deepEqual((await Promise.all([firstView, firstOpen])).map((response) => response.status()), [201, 201]);
      };
      await visitSeller();
      assert.equal(events.length, 1);
      assert.equal(sellerOpens.length, 1);
      await tile.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(sellerUrl);
      await tile.scrollIntoViewIfNeeded();
      // Give an accidental remount impression longer than the viewability threshold.
      await page.waitForTimeout(650);
      assert.equal(events.length, 1, "going Back must not count the same visible tile twice");
      assert.equal(sellerOpens.length, 1, "going Back must not create a second seller visit");
      await visitSeller();
      assert.equal(events.length, 2, "a new visit can count the listing again");
      assert.equal(sellerOpens.length, 2, "a fresh seller visit can count once");
      state.blocked = true;
      await page.goto(sellerUrl);
      await visibleText("Creator blocked. Their posts are hidden for you.").waitFor();
      await page.waitForTimeout(650);
      assert.equal(await tile.count(), 0, "blocked listings remain hidden");
      assert.equal(sellerOpens.length, 2, "a blocked seller does not add a discovery signal");
      assert.equal(events.length, 2);
      assert.deepEqual(failures, []);
      return;
    }

    if (creatorIdentitySeparation) {
      const name = "Fixture Maker Source";
      const sellerUrl = origin + "/seller/" + sellerId;
      const button = (label) => page.getByRole("button", { name: label, exact: true });
      const card = page.getByTestId(`feed-listing-${productId}`);
      const generic = card.getByRole("button", { name: "View creator profile", exact: true });
      let mode = "absent";
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        return route.fulfill({ response, json: (await response.json()).map((row) =>
          row.id === productId ? { ...row, brand: name } : row) });
      });
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles", async (route) => {
        const response = await route.fetch({ maxRedirects: 0 });
        const rows = await response.json();
        return route.fulfill({ response, json: mode === "absent" ? rows.filter((row) => row.user_id !== sellerId) :
          rows.map((row) => row.user_id === sellerId ? { ...row, display_name: mode === "blank" ? "  " : "Fixture Independent Maker" } : row) });
      });
      await page.goto(origin + "/");
      await generic.waitFor();
      assert.equal(await generic.textContent().then((value) => value?.includes(name)), false);
      await generic.press("Enter");
      await page.waitForURL(sellerUrl);
      await button(`Open ${fixtureTitle}`).waitFor();
      await page.getByRole("heading", { name: "Creator", exact: true }).waitFor();
      const postTile = button(`Open ${fixtureTitle}`);
      const brandTag = postTile.getByText(new RegExp(`^${name}$`, "i"));
      await brandTag.waitFor();
      assert.equal(await page.getByRole("heading", { name, exact: true }).count(), 0,
        "brand stays in the photo card, not the creator name");
      mode = "blank";
      await page.reload();
      await button(`Open ${fixtureTitle}`).waitFor();
      await page.getByRole("heading", { name: "Creator", exact: true }).waitFor();
      await button(`Open ${fixtureTitle}`).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await button(`Browse brand: ${name}`).waitFor();
      await button("View creator profile").waitFor();
      mode = "named";
      await page.goto(origin + "/");
      await card.getByRole("button", { name: "View Fixture Independent Maker's profile", exact: true }).waitFor();
      assert.equal(await generic.count(), 0);
      if (creatorPhotoCredit) {
        await card.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true }).press("Enter");
        await page.waitForURL(origin + "/" + productId);
        const credit = button("View creator profile");
        const brand = button(`Browse brand: ${name}`);
        await credit.getByText("Posted by Fixture Independent Maker", { exact: true }).waitFor();
        assert.equal(await credit.evaluate((node) => document.getElementById(node.getAttribute("aria-describedby") ?? "")?.textContent),
          "Posted by Fixture Independent Maker");
        await brand.waitFor();
        assert.equal(await credit.evaluate((node, label) => {
          const brandControl = [...document.querySelectorAll('[role="button"]')].find((item) => item.getAttribute("aria-label") === label);
          return !!brandControl && !!(node.compareDocumentPosition(brandControl) & Node.DOCUMENT_POSITION_FOLLOWING);
        }, `Browse brand: ${name}`), true);
        await credit.press("Enter");
        await page.waitForURL(sellerUrl);
        await visibleText("Fixture Independent Maker").first().waitFor();
        await button("Back from creator").press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await credit.and(page.locator(":focus")).waitFor();
      }
      assert.equal(state.saveWrites + state.followWrites + state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (creatorCaptionBrowse) {
      const photo = origin + "/fixture-creator-caption.png";
      const caption = "Restored the café table under studio lights.";
      const coveredCaption = "Covered workbench marker";
      const sellerUrl = origin + "/seller/" + sellerId;
      const button = (name) => page.getByRole("button", { name, exact: true });
      const listing = button("Open Fixture Workshop Table");
      const wrongSeller = button("Open Fixture Other Creator");
      const covered = button("Open Fixture Covered Entry");
      const filter = page.getByPlaceholder("Search this creator’s posts", { exact: true });
      const id = publishedSellerListingId;
      const post = { id, title: "Fixture Workshop Table", category: "home", brand: null, price: null,
        url: null, image_url: photo, user_id: sellerId, caption,
        product_moderation: { is_hidden: false, is_blurred: false, status: "approved" } };
      state.collectionAdditions = [
        post,
        { ...post, id: returnNextPhotoId, user_id: commerceCreatorId, title: "Fixture Other Creator" },
        { ...post, id: "00000000-0000-4000-8000-00000000ca20", title: "Fixture Covered Entry", caption: coveredCaption,
          product_moderation: { ...post.product_moderation, is_blurred: true } },
      ];
      await page.route(photo, (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
      await page.goto(sellerUrl);
      await listing.waitFor();
      assert.equal(await wrongSeller.count(), 0);
      assert.equal(await listing.getByText(caption, { exact: true }).count(), 0);
      await filter.fill("covered workbench");
      await visibleText("No posts match").waitFor();
      assert.equal(await covered.count(), 0);
      assert.equal(await page.getByText(coveredCaption, { exact: true }).count(), 0);
      await filter.fill("tored");
      await visibleText("No posts match").waitFor();
      assert.equal(await listing.count(), 0, "a caption fragment doesn't create a creator-search result");
      await filter.fill("cafe table");
      await listing.getByText(caption, { exact: true }).waitFor();
      assert.equal(await listing.evaluate((node, story) => node.getAttribute("aria-describedby")
        ?.split(" ").some((ariaId) => document.getElementById(ariaId)?.textContent === story), caption), true);
      assert.equal(await wrongSeller.count(), 0);
      assert.equal(await covered.count(), 0);
      if (creatorPhotoRefresh) {
        const refresh = button("Refresh creator posts");
        const retry = button("Retry creator");
        const initialDocument = await page.evaluate(() => performance.timeOrigin);
        const revised = "Restored the café table with new varnish.";
        state.collectionAdditions[0] = { ...post, caption: revised };
        await refresh.press("Enter");
        await listing.getByText(revised, { exact: true }).waitFor();
        await refresh.and(page.locator(":focus")).waitFor();
        assert.equal(await filter.inputValue(), "cafe table");
        state.failSellerProfile = true;
        await refresh.press("Enter");
        await page.getByRole("alert").filter({ hasText: "Couldn’t load this creator" }).waitFor();
        await retry.and(page.locator(":focus")).waitFor();
        assert.equal(await listing.count(), 0, "a failed read is not a verified stale profile");
        assert.equal(await page.getByText(revised, { exact: true }).count(), 0);
        state.failSellerProfile = false;
        state.collectionAdditions[0] = { ...post, caption: "Newly covered caption marker",
          product_moderation: { ...post.product_moderation, is_blurred: true } };
        await retry.press("Enter");
        await filter.and(page.locator(":focus")).waitFor();
        assert.equal(await filter.inputValue(), "cafe table");
        await visibleText("No posts match").waitFor();
        assert.equal(await listing.count(), 0);
        assert.equal(await page.getByText("Newly covered caption marker", { exact: true }).count(), 0);
        assert.equal(await page.evaluate(() => performance.timeOrigin), initialDocument);
        assert.equal(state.saveWrites + state.followWrites + state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      const listingId = await listing.getAttribute("id");
      assert.ok(listingId);
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + id);
      if (creatorCaptionReturn) {
        const heading = page.getByRole("heading", { name: "Posts", exact: true });
        const revise = "Refinished the walnut cabinet.";
        const back = async () => {
          await button("Back from listing").click();
          await page.waitForURL(sellerUrl);
          await heading.and(page.locator(":focus")).waitFor({ timeout: 10000 });
          await visibleText("No posts match").waitFor();
          await listing.waitFor({ state: "hidden" });
        };
        state.collectionAdditions[0] = { ...post, caption: revise };
        await back();
        assert.equal(await filter.inputValue(), "cafe table");
        assert.equal(await page.getByText(caption, { exact: true }).count(), 0);
        await filter.fill("walnut cabinet");
        await listing.getByText(revise, { exact: true }).waitFor();
        await listing.press("Enter");
        await page.waitForURL(origin + "/" + id);
        await page.getByRole("heading", { name: post.title, exact: true }).waitFor();
        state.collectionAdditions[0] = { ...post, caption: revise,
          product_moderation: { ...post.product_moderation, is_hidden: true } };
        await back();
        assert.equal(await filter.inputValue(), "walnut cabinet");
        assert.equal(await page.getByText(revise, { exact: true }).count(), 0);
        await button("Clear post filter").press("Enter");
        await filter.and(page.locator(":focus")).waitFor();
        assert.equal(await filter.inputValue(), "");
      } else {
        await button("Back from listing").click();
        await page.waitForURL(sellerUrl);
        await page.waitForFunction((activeId) => document.activeElement?.id === activeId, listingId);
        assert.equal(await filter.inputValue(), "cafe table");
        await listing.getByText(caption, { exact: true }).waitFor();
      }
      assert.equal(state.saveWrites, 0);
      assert.equal(state.followWrites, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerPriceOrderSmoke) {
      state.sellerPriceFixture = true;
      await page.goto(origin + "/seller/" + sellerId);
      const listings = page.getByRole("button", { name: /^Open Fixture/ });
      const titles = () => listings.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
      const newest = [`Open ${fixtureTitle}`, "Open Fixture Pocket Pack", "Open Fixture Unknown Price"];
      await listings.nth(2).waitFor();
      assert.deepEqual(await titles(), newest);
      const unknown = page.getByRole("button", { name: "Open Fixture Unknown Price", exact: true });
      await unknown.getByText("Price not listed", { exact: true }).waitFor();
      assert.equal(await unknown.evaluate((row) =>
        document.getElementById(row.getAttribute("aria-describedby") ?? "")?.textContent), "Price not listed");
      const recent = page.getByRole("button", { name: "Sort creator posts: Newest first", exact: true });
      const low = page.getByRole("button", { name: "Sort creator posts: Price: low to high", exact: true });
      assert.equal(await recent.getAttribute("aria-pressed"), "true");
      await low.click();
      assert.equal(await low.getAttribute("aria-pressed"), "true");
      assert.equal(await recent.getAttribute("aria-pressed"), "false");
      assert.deepEqual(await titles(), ["Open Fixture Pocket Pack", `Open ${fixtureTitle}`, "Open Fixture Unknown Price"]);
      const filter = page.getByPlaceholder("Search this creator’s posts", { exact: true });
      await filter.fill("no matching product");
      await visibleText("No posts match").waitFor();
      await page.getByRole("button", { name: "Clear post filter", exact: true }).press("Enter");
      await listings.nth(2).waitFor();
      assert.equal(await filter.inputValue(), "");
      assert.equal(await filter.evaluate((node) => node === document.activeElement), true);
      assert.equal(await low.getAttribute("aria-pressed"), "true", "clearing does not reset price sort");
      await filter.fill("pack");
      await listings.nth(2).waitFor({ state: "hidden" });
      const lowToHigh = ["Open Fixture Pocket Pack", `Open ${fixtureTitle}`];
      assert.deepEqual(await titles(), lowToHigh);
      const listing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const sellerProducts = (url) => url.pathname === "/rest/v1/products" &&
        url.searchParams.get("user_id") === `eq.${sellerId}`;
      let releaseReturn;
      let returnObserved;
      const waitingForSellerReturn = new Promise((resolve) => { returnObserved = resolve; });
      const sellerReturnGate = new Promise((resolve) => { releaseReturn = resolve; });
      await page.route(sellerProducts, async (route) => {
        returnObserved();
        await sellerReturnGate;
        await route.continue();
      });
      const listingId = await listing.getAttribute("id");
      assert.ok(listingId, "seller listing has a stable focus target");
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/seller/" + sellerId);
      try {
        await waitingForSellerReturn;
        await visibleText("Loading creator profile…").waitFor();
        assert.equal(await listing.count(), 0, "the grid is unmounted while the seller reloads");
        await page.evaluate(() => new Promise((resolve) => {
          let frames = 0;
          const frame = () => ++frames >= 12 ? resolve() : requestAnimationFrame(frame);
          requestAnimationFrame(frame);
        }));
      } finally {
        releaseReturn();
      }
      await filter.waitFor();
      await page.waitForFunction((id) => document.activeElement?.id === id, listingId);
      assert.equal(await listing.evaluate((node) => node === document.activeElement), true);
      assert.equal(await filter.inputValue(), "pack", "Back keeps the seller's active filter");
      assert.deepEqual(await titles(), lowToHigh, "Back keeps the seller's active price order");
      const high = page.getByRole("button", { name: "Sort creator posts: Price: high to low", exact: true });
      await high.click();
      assert.equal(await high.getAttribute("aria-pressed"), "true");
      assert.equal(await filter.inputValue(), "pack");
      assert.deepEqual(await titles(), newest.slice(0, 2));
      await filter.fill("");
      await listings.nth(2).waitFor();
      assert.deepEqual(await titles(), newest);
      state.creatorPostsNoPrices = true;
      await page.goto(origin + "/seller/" + sellerId);
      await listings.nth(2).waitFor();
      assert.deepEqual(await titles(), newest, "all unpriced posts stay in their ordinary order");
      assert.equal(await low.count(), 0, "unpriced creator profiles do not promote price sorting");
      assert.equal(await high.count(), 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (pendingBookmarkProbe) {
      await page.setViewportSize({ width: 320, height: 560 });
      await signInFromProfile();
      const detail = origin + "/" + productId;
      const fromFeed = pendingBookmarkProbe === "feed";
      const surface = fromFeed ? page.getByTestId(`feed-listing-${productId}`) : page;
      const bookmark = (label) => surface.getByRole("button", { name: label, exact: true });
      const openSurface = () => page.goto(fromFeed ? origin + "/" : detail);
      await openSurface();
      const remove = fromFeed ? "Remove from saved" : "Remove saved product";
      const saves = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
      let pending = null;
      const arrived = [];
      const handler = async (route) => {
        if (!["POST", "DELETE"].includes(route.request().method())) return route.fallback();
        const current = pending;
        assert.ok(current, "a bookmark operation needs a deliberate action");
        arrived.push(route.request().method());
        current.seen();
        await current.ack;
        assert.match(route.request().headers().authorization ?? "", /^Bearer /);
        if (route.request().method() === "POST") {
          assert.equal(route.request().postDataJSON().product_id, productId);
          state.saved = true;
          state.saveWrites++;
          return route.fulfill({ status: 201, body: "" });
        }
        assert.equal(new URL(route.request().url()).searchParams.get("product_id"), "eq." + productId);
        state.saved = false;
        return route.fulfill({ status: 204 });
      };
      const hold = async (method, startingLabel, optimisticLabel, expectedWrites, expectedSaved) => {
        let seen, release;
        const activity = new Promise((resolve) => { seen = resolve; });
        const ack = new Promise((resolve) => { release = resolve; });
        pending = { ack, seen, release };
        const response = page.waitForResponse((r) => saves(new URL(r.url())) && r.request().method() === method);
        try {
          await bookmark(startingLabel).press("Enter");
          await activity;
          const label = "Updating Saved";
          await bookmark(label).waitFor();
          assert.equal(await bookmark(label).isDisabled(), true);
          assert.equal(await bookmark(label).getAttribute("aria-busy"), "true");
          assert.equal(await bookmark(optimisticLabel).count(), 0, "pending must not sound confirmed");
          await surface.getByRole("status").filter({ hasText: label }).waitFor();
          assert.equal(state.saveWrites, expectedWrites, "the optimistic label is not a receipt");
          assert.equal(state.saved, expectedSaved);
          const unlike = bookmark("Unlike product");
          if (method === "POST") {
            const likeReply = () => page.waitForResponse((r) => {
              const url = new URL(r.url());
              return url.origin === origin && url.pathname === "/rest/v1/product_likes" && r.request().method() === "POST";
            });
            const like = bookmark("Like product");
            const [rejected] = await Promise.all([likeReply(), like.press("Enter")]);
            assert.equal(rejected.status(), 503);
            await surface.getByRole("alert").filter({ hasText: /Couldn’t update (?:your )?like/i }).waitFor();
            const [confirmed] = await Promise.all([likeReply(), like.press("Enter")]);
            assert.equal(confirmed.status(), 201);
          }
          await unlike.waitFor();
        } finally {
          pending = null;
          release();
        }
        const result = await response;
        assert.ok(result.ok());
        await bookmark(optimisticLabel).waitFor();
        assert.notEqual(await bookmark(optimisticLabel).getAttribute("aria-busy"), "true");
      };
      await page.route(saves, handler);
      try {
        await hold("POST", "Save product", remove, 0, false);
        assert.equal(state.saved, true);
        assert.equal(state.saveWrites, 1);
        assert.equal(state.likeWrites, 1);
        await page.goto(origin + "/profile");
        await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        await openSurface();
        await hold("DELETE", remove, "Save product", 1, true);
        assert.equal(state.saved, false);
        assert.equal(state.likeWrites, 1);
        assert.deepEqual(arrived, ["POST", "DELETE"]);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        pending?.release();
        await page.unroute(saves, handler);
      }
      return;
    }

    if (bookmarkNavigation) {
      await page.setViewportSize({ width: 320, height: 580 });
      await signInFromProfile();
      await page.goto(origin + "/");
      const justSaves = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
      const statuses = (target) => target.getByRole("status").filter({ hasText: "Updating Saved" });
      const card = (id) => page.getByTestId(`feed-listing-${id}`);
      const button = (target, name) => target.getByRole("button", { name, exact: true });
      const committed = new Set();
      const attempts = [];
      const pending = new Map([productId, otherProductId].map((id) => {
        let entered, release;
        const seen = new Promise((resolve) => { entered = resolve; });
        const held = new Promise((resolve) => { release = resolve; });
        return [id, { entered, release, held, seen }];
      }));
      let readsAfterFirstCommit = 0;
      const backend = async (route) => {
        const request = route.request();
        assert.match(request.headers().authorization ?? "", /^Bearer /);
        if (request.method() === "GET") {
          if (committed.has(productId)) readsAfterFirstCommit++;
          return route.fulfill({ json: [...committed].reverse().map((product_id) => ({ product_id })) });
        }
        assert.equal(request.method(), "POST");
        const { product_id: id, user_id: viewer } = request.postDataJSON();
        assert.equal(viewer, commerceCreatorId);
        const gate = pending.get(id);
        assert.ok(gate && !attempts.includes(id), "confirmation does not issue another mutation");
        attempts.push(id);
        gate.entered();
        await gate.held;
        committed.add(id);
        if (id === productId) return route.abort("failed");
        return route.fulfill({ status: 201, body: "" });
      };
      await page.route(justSaves, backend);
      try {
        for (const id of [productId, otherProductId]) {
          await button(card(id), "Save product").press("Enter");
          await pending.get(id).seen;
          await statuses(card(id)).waitFor();
        }
        assert.deepEqual(attempts, [productId, otherProductId]);
        assert.equal(committed.size, 0);
        await button(card(productId), "View " + fixtureTitle).press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await statuses(page).waitFor();
        assert.equal(await button(page, "Updating Saved").isDisabled(), true);
        assert.equal(await button(page, "Like product").isEnabled(), true);
        pending.get(productId).release();
        await button(page, "Remove saved product").waitFor();
        assert.ok(readsAfterFirstCommit > 0);
        assert.equal(committed.has(otherProductId), false, "one confirming read cannot ack a different write");
        assert.equal(attempts.length, 2);
        await button(page, "Back from listing").press("Enter");
        await page.waitForURL(origin + "/");
        await button(card(productId), "Remove from saved").waitFor();
        await statuses(card(otherProductId)).waitFor();
        assert.equal(await button(card(otherProductId), "Updating Saved").isDisabled(), true);
        const otherReply = page.waitForResponse((r) => justSaves(new URL(r.url())) && r.request().method() === "POST");
        pending.get(otherProductId).release();
        assert.equal((await otherReply).status(), 201);
        await button(card(otherProductId), "Remove from saved").waitFor();
        await page.getByRole("tab", { name: /Profile$/ }).press("Enter");
        await page.waitForURL(origin + "/profile");
        await button(page, "Open " + fixtureTitle).waitFor();
        await button(page, "Open " + otherFixtureTitle).waitFor();
        await page.reload();
        await button(page, "Open " + fixtureTitle).waitFor();
        await button(page, "Open " + otherFixtureTitle).waitFor();
        assert.deepEqual(attempts, [productId, otherProductId]);
        assert.equal(state.shopClicks + state.likeWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        for (const gate of pending.values()) gate.release();
        await page.unroute(justSaves, backend);
      }
      return;
    }

    if (bookmarkLostReceipt) {
      await page.setViewportSize({ width: 320, height: 560 });
      const profileRemove = bookmarkLostReceipt === "profile-remove";
      const removing = bookmarkLostReceipt === "removed" || profileRemove;
      const outcomeApplied = bookmarkLostReceipt !== "not-applied";
      const willFailRead = bookmarkLostReceipt === "read-retry" || bookmarkLostReceipt === "page-read-retry" || profileRemove || bookmarkReceiptPrivateLedger;
      state.saved = removing;
      await signInFromProfile();
      await page.goto(profileRemove ? origin + "/profile" : origin + "/" + productId);
      const button = (name) => page.getByRole("button", { name, exact: true });
      const initial = profileRemove ? "Remove " + fixtureTitle + " from Saved" : removing ? "Remove saved product" : "Save product";
      const result = removing ? "Save product" : "Remove saved product";
      const saves = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
      let attempts = 0;
      let verificationReads = 0;
      let exactReads = 0;
      const sparsePage = ["page-baseline", "page-targeted", "page-read-retry"].includes(bookmarkLostReceipt);
      let allowRead = !willFailRead;
      let method;
      const handle = async (route) => {
        const req = route.request();
        if (req.method() === "GET") {
          if (attempts) {
            verificationReads++;
            if (!allowRead && !sparsePage) return route.fulfill({ status: 503, json: { message: "Synthetic read outage" } });
            if (sparsePage) {
              const exact = new URL(req.url()).searchParams.get("product_id") === `eq.${productId}`;
              if (exact) {
                exactReads++;
                if (!allowRead) return route.fulfill({ status: 503, json: { message: "Synthetic point read outage" } });
              }
              // The normal listing response lacks this row, but the account
              // still has it. The fixture models an incomplete first page.
              return route.fulfill({ status: 200, json: exact && state.saved ? [{ product_id: productId }] : [] });
            }
          }
          return route.fallback();
        }
        assert.equal(req.method(), removing ? "DELETE" : "POST");
        assert.match(req.headers().authorization ?? "", /^Bearer /);
        if (removing) {
          assert.equal(new URL(req.url()).searchParams.get("product_id"), "eq." + productId);
        } else {
          assert.equal(req.postDataJSON().product_id, productId);
        }
        method = req.method();
        assert.equal(++attempts, 1, "the original bookmark may already have applied");
        if (outcomeApplied) state.saved = !removing;
        return route.abort("failed");
      };
      await page.route(saves, handle);
      try {
        await button(initial).press("Enter");
        if (bookmarkLostReceipt === "baseline" || bookmarkLostReceipt === "page-baseline") {
          await page.getByRole("alert").filter({ hasText: "Couldn’t update your save. Try again." }).waitFor();
          await button(initial).waitFor();
          assert.equal(state.saved, true, "backend committed even though the old UI rolled back");
          assert.ok(verificationReads > 0);
          assert.equal(attempts, 1);
          assert.equal(exactReads, 0);
          return;
        }
        if (willFailRead) {
          await page.getByRole("alert").filter({ hasText: "Couldn’t confirm the change in Saved. Check Saved before trying again." }).waitFor();
          if (profileRemove) {
            assert.equal(await button("Undo").count(), 0, "do not offer Undo for an unverified removal");
          } else {
            await button("Save status unavailable").waitFor();
            assert.equal(await button("Save status unavailable").isDisabled(), true);
          }
          assert.equal(attempts, 1);
          if (bookmarkReceiptPrivateLedger) {
            await reportBookmarkConfirmationProblem(page, { origin, viewerId: commerceCreatorId, touch: true });
            assert.equal(attempts, 1);
            assert.equal(await button("Save status unavailable").isDisabled(), true);
            await button("Ledger").and(page.locator(":focus")).waitFor();
          }
          allowRead = true;
          const readyRead = page.waitForResponse((reply) => saves(new URL(reply.url())) &&
            reply.request().method() === "GET" && reply.ok());
          await button(profileRemove ? "Retry Saved" : "Retry saves").tap();
          await readyRead;
          if (profileRemove) {
            await page.getByText("No saved photos yet", { exact: true }).waitFor();
            assert.equal(await button("Undo").count(), 0);
          } else await button(result).waitFor();
        } else if (outcomeApplied) {
          await button(result).waitFor();
          assert.equal(await page.getByRole("alert").filter({ hasText: "Couldn’t update your save" }).count(), 0);
        } else {
          await page.getByRole("alert").filter({ hasText: "Couldn’t update your save. Try again." }).waitFor();
          await button(initial).waitFor();
        }
        assert.ok(verificationReads > 0);
        assert.equal(attempts, 1);
        assert.equal(method, removing ? "DELETE" : "POST");
        if (!profileRemove) assert.equal(await button("Like product").isEnabled(), true);
        if (sparsePage) assert.ok(exactReads >= (willFailRead ? 2 : 1),
          "a list page cannot conclusively show that a bookmark is absent");
        if (outcomeApplied && !sparsePage) {
          assert.equal(state.saved, !removing);
          await page.goto(origin + "/profile");
          const open = button("Open " + fixtureTitle);
          if (removing) {
            await page.getByText("No saved photos yet", { exact: true }).waitFor();
            assert.equal(await open.count(), 0);
          } else {
            await open.waitFor();
          }
        }
        assert.equal(state.likeWrites + state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        await page.unroute(saves, handle);
      }
      return;
    }

    if (postEditLostReceipt) {
      await signInFromProfile();
      await exercisePostEditLostReceipt({ page, origin, photoBytes: fixtureAvatarPng, mode: postEditLostReceipt, state });
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (captionEditConflict) {
      await signInFromProfile();
      await exerciseCaptionEditConflict({ page, origin, photoBytes: fixtureAvatarPng, pendingSave: pendingPostEdit });
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerEditSessionSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await exerciseSellerEdit({ page, origin, lateEdit: true });
      assert.equal(state.signIns, 2);
      assert.deepEqual(failures, []);
      return;
    }

    if (listingOwnershipSmoke) {
      const signIn = async (authPage, destination = "/") => {
        await authPage.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await authPage.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await authPage.getByRole("button", { name: "Sign in", exact: true }).click();
        if (guestOnboardingReturnSmoke && destination === "/upload") {
          const studioOnboarding = (url) => url.pathname === "/onboarding" && url.searchParams.get("upload") === "1";
          await authPage.waitForURL(studioOnboarding);
          await authPage.reload();
          await authPage.waitForURL(studioOnboarding);
          await authPage.getByText("What are you into?", { exact: true }).waitFor();
          for (let i = 0; i < 3; i++) await authPage.getByRole("button", { name: /^Select / }).first().click();
          await authPage.getByRole("button", { name: "Continue to product picks", exact: true }).click();
          await authPage.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
          await authPage.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
          await authPage.getByRole("button", { name: "Continue to summary", exact: true }).click();
          await authPage.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
        }
        await authPage.waitForURL(origin + destination);
      };
      const writes = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (url.origin === origin && request.method() === "POST" &&
          (url.pathname === "/rest/v1/products" || url.pathname.startsWith("/storage/v1/object/product-images/"))) {
          writes.push(url.pathname);
        }
      });
      await page.goto(origin + "/upload");
      await visibleText("Sign in to share something you own.").waitFor();
      const title = page.getByPlaceholder("e.g. The lamp over my workbench").filter({ visible: true });
      assert.equal(await title.count(), 0);
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("upload") === "1");
      await visibleText("After signing in, you’ll return to Post a Photo.").waitFor();
      await signIn(page, "/upload");
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      assert.deepEqual(writes, [], "returning to Upload must only navigate");
      await title.fill("Private seller draft fixture");
      const more = page.getByRole("button", { name: "More details (optional)", exact: true });
      const privateBrand = page.getByRole("textbox", { name: "Brand", exact: true });
      const privatePrice = page.getByRole("textbox", { name: "Price (USD)", exact: true });
      const privateLink = page.getByRole("textbox", { name: "Where to find it (optional link)", exact: true });
      await more.press("Enter");
      await privateBrand.fill("Private maker draft");
      await privatePrice.fill("44");
      await privateLink.fill("https://fixture-private.example.invalid/object");
      await more.press("Enter");
      await visibleText("Optional details are kept in your draft.").waitFor();
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"), visibleText("Photo Library").click(),
      ]);
      await chooser.setFiles({ name: "listing.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await visibleText("Photo Ready").waitFor();

      const authTab = await context.newPage();
      try {
        await authTab.goto(origin + "/profile");
        await authTab.getByText(testerEmail, { exact: true }).waitFor();
        await authTab.getByText("Sign Out", { exact: true }).click();
        await visibleText("Sign in to share something you own.").waitFor();
        await title.waitFor({ state: "hidden" });
        await authTab.getByText("Sign In", { exact: true }).click();
        await signIn(authTab, "/profile");
        await title.waitFor();
        assert.equal(await title.inputValue(), "");
        await visibleText("Choose a Photo").waitFor();
        assert.equal(await more.getAttribute("aria-expanded"), "false");
        assert.equal(await visibleText("Optional details are kept in your draft.").count(), 0);
        await more.press("Enter");
        for (const field of [privateBrand, privatePrice, privateLink]) assert.equal(await field.inputValue(), "");
        assert.deepEqual(writes, []);
        assert.equal(state.signIns, 2);
        assert.deepEqual(failures, []);
      } finally {
        await authTab.close();
      }
      return;
    }

    if (reactionOwnershipSmoke) {
      await signInFromProfile();
      await page.getByRole("tab", { name: /Feed$/ }).click();
      await page.waitForURL(origin + "/");

      const productSaves = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
      const reactionPaths = new Set(["/rest/v1/product_likes", "/rest/v1/product_saves"]);
      const lateReads = [];
      let afterSignOut = false;
      page.on("request", (request) => {
        const url = new URL(request.url());
        if (afterSignOut && request.method() === "GET" && url.origin === origin && reactionPaths.has(url.pathname)) {
          lateReads.push(url.pathname);
        }
      });
      let releaseWrite;
      const release = new Promise((resolve) => { releaseWrite = resolve; });
      const holdWrite = async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await release;
        return route.fulfill({ status: 503, json: { code: "fixture_save_unavailable" } });
      };
      await page.route(productSaves, holdWrite);
      try {
        const card = page.getByText(fixtureTitle, { exact: true });
        await card.waitFor();
        const save = page.getByRole("button", { name: "Save product", exact: true }).first();
        await Promise.all([
          page.waitForRequest((request) => productSaves(new URL(request.url())) && request.method() === "POST"),
          save.click(),
        ]);
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await visibleText("Sign Out").click();
        await visibleText("You’re not signed in.").waitFor();
        afterSignOut = true;
        const responsePromise = page.waitForResponse((response) => productSaves(new URL(response.url())) &&
          response.request().method() === "POST");
        releaseWrite();
        const rejected = await responsePromise;
        assert.equal(rejected.status(), 503);
        await rejected.finished();

        await page.getByRole("tab", { name: /Feed$/ }).click();
        await page.waitForURL(origin + "/");
        await visibleText(fixtureTitle).waitFor();
        await page.getByRole("button", { name: "Save product", exact: true }).first().waitFor();
        assert.equal(await page.getByRole("button", { name: "Remove from saved", exact: true }).count(), 0);
        assert.deepEqual(lateReads, [], "finishing an old save must not fetch the prior viewer’s reactions");
        assert.equal(state.saveWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        releaseWrite();
        await page.unroute(productSaves, holdWrite);
      }
      return;
    }
    if (dwellViewerSmoke) {
      const listingUrl = origin + "/" + productId;
      const back = page.getByRole("button", { name: "Back from listing", exact: true });
      await page.goto(listingUrl);
      await visibleText(fixtureTitle).waitFor();
      await back.click();
      await page.waitForURL(origin + "/");
      assert.deepEqual(state.dwellEvents, []);

      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const card = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
      await card.click();
      await page.waitForURL(listingUrl);
      await visibleText(fixtureTitle).waitFor();
      // Simulate a long background interval without waiting around or using
      // any real device. Only the foreground parts of the route should count.
      await page.evaluate(() => {
        const realNow = Date.now.bind(Date);
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
        document.dispatchEvent(new Event("visibilitychange"));
        Date.now = () => realNow() + 60_000;
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      const [dwell] = await Promise.all([
        page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/user_events" &&
          response.request().method() === "POST" &&
          response.request().postDataJSON().event_type === "product_dwell"),
        back.click(),
      ]);
      assert.equal(dwell.status(), 201);
      const duration = dwell.request().postDataJSON().metadata.duration_ms;
      assert.ok(duration > 0 && duration < 60_000, "background time must not appear in product dwell");
      assert.deepEqual(state.dwellEvents, [productId]);

      await card.click();
      await page.waitForURL(listingUrl);
      const authTab = await context.newPage();
      try {
        await authTab.goto(origin + "/profile");
        await authTab.getByText(testerEmail, { exact: true }).waitFor();
        await authTab.getByText("Sign Out", { exact: true }).click();
        await page.getByRole("button", { name: "Report", exact: true }).waitFor({ state: "hidden" });
        const afterSignOut = state.dwellEvents.length;
        await back.click();
        await page.waitForURL(origin + "/");
        assert.equal(state.dwellEvents.length, afterSignOut, "leaving the listing as a guest records no extra dwell");
        assert.deepEqual(failures, []);
      } finally {
        await authTab.close();
      }
      return;
    }

    if (reportOwnershipSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.goto(`${origin}/${productId}`);
      const report = page.getByRole("button", { name: "Report", exact: true });
      await report.waitFor();

      const authTab = await context.newPage();
      await authTab.goto(origin + "/profile");
      await authTab.getByText(testerEmail, { exact: true }).waitFor();
      const reportPath = (url) => url.origin === origin && url.pathname === "/rest/v1/product_reports";
      let releaseWrite;
      const release = new Promise((resolve) => { releaseWrite = resolve; });
      const holdWrite = async (route) => {
        const request = route.request();
        assert.equal(request.method(), "POST");
        const body = request.postDataJSON();
        assert.equal(body.product_id, productId);
        assert.equal(body.reason, "spam");
        assert.equal(body.details, "Private report draft");
        await release;
        return route.fulfill({ status: 201 });
      };
      await page.route(reportPath, holdWrite);
      try {
        await report.click();
        await page.getByRole("radio", { name: "Spam", exact: true }).click();
        const details = page.getByRole("textbox", { name: "Add details (optional)", exact: true });
        const submit = page.getByRole("button", { name: "Submit", exact: true });
        await details.fill("Private report draft");
        await Promise.all([
          page.waitForRequest((request) => reportPath(new URL(request.url()))),
          submit.click(),
        ]);

        await authTab.getByText("Sign Out", { exact: true }).click();
        await authTab.getByText("You’re not signed in.", { exact: true }).waitFor();
        await report.waitFor({ state: "hidden" });
        await details.waitFor({ state: "hidden" });
        await authTab.getByText("Sign In", { exact: true }).click();
        await authTab.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await authTab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await authTab.getByRole("button", { name: "Sign in", exact: true }).click();
        await report.waitFor();

        const finished = page.waitForResponse((response) => reportPath(new URL(response.url())));
        releaseWrite();
        assert.equal((await finished).status(), 201);
        await report.click();
        await details.waitFor();
        assert.equal(await details.inputValue(), "");
        assert.equal(await submit.isDisabled(), true);
        assert.equal(await visibleText("Report submitted").count(), 0);
        assert.equal(state.reportEvents, 0);
        assert.equal(state.signIns, 2);
        assert.deepEqual(failures, []);
      } finally {
        releaseWrite();
        await page.unroute(reportPath, holdWrite);
        await authTab.close();
      }
      return;
    }
    if (followStatusGuardSmoke) {
      state.followingSeller = true;
      state.failFollowReads = true;
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");

      const retry = page.getByRole("button", { name: "Retry follow status", exact: true });
      await page.goto(origin + "/seller/" + sellerId);
      await retry.waitFor();
      assert.equal(await page.getByRole("button", { name: "Follow creator", exact: true }).count(), 0);
      state.failFollowReads = false;
      await retry.click();
      await page.getByRole("button", { name: "Unfollow creator", exact: true }).waitFor();

      const sellerSearch = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      const followedSuggestion = page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true });
      const otherSuggestion = page.getByRole("button", { name: "Open creator Fixture Supply", exact: true });
      state.failFollowReads = true;
      await page.goto(origin + "/search");
      await retry.waitFor();
      assert.equal(await followedSuggestion.count(), 0, "do not guess follow status for suggestions");
      assert.equal(await otherSuggestion.count(), 0, "do not claim an unknown seller is unfollowed");
      state.failFollowReads = false;
      await retry.click();
      await otherSuggestion.waitFor();
      assert.equal(await followedSuggestion.count(), 0, "already-followed sellers are not suggestions");
      state.failFollowReads = true;
      await page.reload();
      await sellerSearch.fill("Fixture");
      await retry.waitFor();
      assert.equal(await page.getByRole("button", { name: `Follow ${sellerName}`, exact: true }).count(), 0);
      assert.equal(await page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).count(), 0);
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      const catalogReads = state.catalogReads;
      state.failFollowReads = false;
      await retry.click();
      await page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).waitFor();
      assert.equal(state.catalogReads, catalogReads);

      // Search can still load a seller and the verified relationship if the
      // product catalog fails before the app has loaded private state.
      state.failCatalog = true;
      await page.reload();
      await page.getByPlaceholder("Photos, creators, categories, brands", { exact: true }).fill("Fixture");
      await page.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." }).waitFor();
      await page.getByRole("button", { name: `Unfollow ${sellerName}`, exact: true }).waitFor();
      assert.equal(state.followAttempts, 0);
      assert.equal(state.unfollowWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (listingPriceSmoke) {
      state.firstListingPrice = "$ 1,299.5";
      const label = "$1,299.50";
      await page.goto(origin);
      const card = page.getByTestId(`feed-listing-${productId}`);
      await card.getByText(label, { exact: true }).waitFor();
      const describedPrice = (button) => button.evaluate((node) => {
        const ref = node.getAttribute("aria-describedby");
        return ref ? document.getElementById(ref)?.textContent : null;
      });
      assert.equal(await describedPrice(card.getByRole("button", { name: `View ${fixtureTitle}`, exact: true })), label);
      await page.getByRole("tab", { name: /Search$/ }).click();
      await page.waitForURL(origin + "/search");
      const input = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await input.fill("Trail Pack");
      const gridListing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await gridListing.getByText(label, { exact: true }).waitFor();
      assert.equal(await describedPrice(gridListing), label);
      await gridListing.click();
      await page.waitForURL(origin + "/" + productId);
      const mainPrice = page.getByTestId("listing-main-price");
      await mainPrice.waitFor({ state: "visible" });
      assert.equal(await mainPrice.textContent(), label);
      assert.deepEqual(failures, []);
      return;
    }

    if (sellerSearchRetrySmoke) {
      state.failSellerSearch = true;
      await page.goto(origin + "/search");
      const input = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await input.fill("F");
      await page.getByRole("button", { name: "Filter results to creators", exact: true }).click();
      await visibleText("Type at least two characters to find creators").waitFor();
      assert.equal(state.sellerSearchReads, 0);
      assert.equal(await page.getByText(/No creators match/).count(), 0);
      await page.getByRole("button", { name: "Show all results", exact: true }).click();
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      assert.equal(state.sellerSearchReads, 0, "local results remain available with no seller lookup");
      await input.fill("Fixture");
      const error = page.getByRole("alert").filter({ hasText: "Couldn’t load creator results right now." });
      await error.waitFor();
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      assert.ok(state.sellerSearchReads >= 1);
      await page.getByRole("button", { name: "Filter results to creators", exact: true }).click();
      await error.waitFor();
      assert.equal(await page.getByText(/No creators match/).count(), 0);

      const catalogReads = state.catalogReads;
      const retry = page.getByRole("button", { name: "Retry creator search", exact: true });
      let releaseSeller;
      const sellerGate = new Promise((resolve) => { releaseSeller = resolve; });
      state.beforeSellerSearchReply = () => sellerGate;
      try {
        await retry.press("Enter");
        await visibleText("Checking creator results…").waitFor();
        assert.equal(await retry.getAttribute("aria-busy"), "true");
        assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      } finally {
        delete state.beforeSellerSearchReply;
        releaseSeller();
      }
      await error.waitFor();
      assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      state.failSellerSearch = false;
      await retry.press("Enter");
      await visibleText(sellerName).waitFor();
      await retry.waitFor({ state: "hidden" });
      assert.equal(await input.inputValue(), "Fixture");
      assert.equal(await input.evaluate((field) => field === document.activeElement), true);
      assert.equal(await page.getByRole("button", { name: "Filter results to creators", exact: true }).getAttribute("aria-pressed"), "true");
      assert.equal(state.catalogReads, catalogReads, "seller retry must not reload the catalog");
      await page.getByRole("button", { name: "All result types", exact: true }).click();
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      const fixtureProduct = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const noMatch = "nothinglikethis";
      await fixtureProduct.waitFor();
      await input.fill(noMatch);
      await visibleText("Updating search results…").waitFor();
      assert.equal(await fixtureProduct.count(), 0, "hide stale products while the new query is debounced");
      await page.getByText(`No results for “${noMatch}”`, { exact: true }).waitFor();
      assert.equal(await fixtureProduct.count(), 0, "the previous query’s products must not remain visible");
      await page.getByRole("button", { name: "Explore", exact: true }).press("Enter");
      await visibleText("EXPLORE").waitFor();
      assert.equal(await input.inputValue(), "");
      assert.equal(await input.evaluate((node) => node === document.activeElement), true);
      assert.deepEqual(failures, []);
      return;
    }

    if (browsePriceOrderSmoke) {
      state.sellerPriceFixture = true;
      await page.setViewportSize({ width: 320, height: 640 });
      const categoryUrl = origin + "/category/all";
      await page.goto(categoryUrl);
      const listings = page.getByRole("button", { name: /^Open Fixture / });
      const ordered = () => listings.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
      const categoryLow = page.getByRole("button", { name: "Sort category listings: Price: low to high", exact: true });
      const categoryHigh = page.getByRole("button", { name: "Sort category listings: Price: high to low", exact: true });
      const brandChip = page.getByRole("button", { name: `Filter by brand ${sellerName}`, exact: true });
      await listings.nth(3).waitFor();
      const noPrice = page.getByRole("button", { name: "Open Fixture Unknown Price", exact: true });
      const missingPrice = noPrice.getByText("Price not listed", { exact: true });
      const knownPrice = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).getByText("$80.00", { exact: true });
      await knownPrice.waitFor();
      assert.equal(await missingPrice.count(), 0, "default category discovery does not invent a price label");
      assert.equal(await noPrice.getAttribute("aria-describedby"), null);
      await categoryLow.click();
      await missingPrice.waitFor();
      assert.equal(await noPrice.evaluate((row) =>
        document.getElementById(row.getAttribute("aria-describedby") ?? "")?.textContent), "Price not listed");
      assert.deepEqual(await ordered(), [
        "Open Fixture Pocket Pack", `Open ${otherFixtureTitle}`, `Open ${fixtureTitle}`, "Open Fixture Unknown Price",
      ]);
      await brandChip.click();
      await categoryHigh.click();
      assert.deepEqual(await ordered(), [`Open ${fixtureTitle}`, "Open Fixture Pocket Pack", "Open Fixture Unknown Price"]);
      assert.equal(await categoryHigh.getAttribute("aria-pressed"), "true");
      assert.equal(await listings.count(), 3, "changing order keeps the selected brand");
      const departmentQuery = page.getByRole("textbox", { name: "Search in All", exact: true });
      await departmentQuery.fill("  Pócket--   Pack ");
      await listings.first().waitFor();
      assert.deepEqual(await ordered(), ["Open Fixture Pocket Pack"]);
      assert.equal(await brandChip.getAttribute("aria-pressed"), "true");
      await page.getByRole("button", { name: "Clear search text", exact: true }).press("Enter");
      assert.equal(await departmentQuery.inputValue(), "");
      assert.equal(await categoryHigh.getAttribute("aria-pressed"), "true");
      const categoryListing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await categoryListing.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(categoryUrl);
      await page.waitForFunction((id) => document.activeElement?.id === id, await categoryListing.getAttribute("id"));
      assert.equal(await categoryListing.evaluate((node) => node === document.activeElement), true);
      assert.equal(await brandChip.getAttribute("aria-pressed"), "true");
      assert.equal(await categoryHigh.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await ordered(), [`Open ${fixtureTitle}`, "Open Fixture Pocket Pack", "Open Fixture Unknown Price"]);
      const reset = page.getByRole("button", { name: "Clear all filters", exact: true });
      const resetTarget = await reset.boundingBox();
      assert.ok(resetTarget && resetTarget.height >= 44);
      const categorySearch = page.getByRole("textbox", { name: "Search in All", exact: true });
      await reset.press("Enter");
      await listings.nth(3).waitFor();
      assert.equal(await categorySearch.evaluate((node) => node === document.activeElement), true);
      await brandChip.click();
      await categorySearch.fill("missing-listing-472");
      await visibleText("No posts match these filters").waitFor();
      await page.getByRole("button", { name: "Clear Filters", exact: true }).press("Enter");
      await listings.nth(3).waitFor();
      assert.equal(await categorySearch.inputValue(), "");
      assert.equal(await categorySearch.evaluate((node) => node === document.activeElement), true);
      assert.equal(await categoryHigh.getAttribute("aria-pressed"), "true", "clearing filters keeps the price order");

      // "All" may be a real brand. It must not collide with the unfiltered control.
      state.literalAllBrand = true;
      await page.reload();
      await listings.nth(4).waitFor();
      const allBrands = page.getByRole("button", { name: "All brands", exact: true });
      const literalAll = page.getByRole("button", { name: "Filter by brand All", exact: true });
      assert.equal(await page.getByRole("button", { name: "Filter by brand ALL", exact: true }).count(), 0);
      assert.equal(await allBrands.getAttribute("aria-pressed"), "true");
      await literalAll.focus();
      await literalAll.press("Enter");
      assert.equal(await allBrands.getAttribute("aria-pressed"), "false");
      assert.equal(await literalAll.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await ordered(), [`Open ${otherFixtureTitle}`, "Open Fixture Case Variant"]);
      await categorySearch.fill("Case Variant");
      assert.deepEqual(await ordered(), ["Open Fixture Case Variant"]);
      const clearSearch = page.getByRole("button", { name: "Clear search text", exact: true });
      for (const target of [clearSearch, literalAll]) {
        const box = await target.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
      }
      await clearSearch.focus();
      await clearSearch.press("Enter");
      assert.equal(await categorySearch.inputValue(), "");
      assert.equal(await literalAll.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await ordered(), [`Open ${otherFixtureTitle}`, "Open Fixture Case Variant"]);
      await allBrands.click();
      await listings.nth(4).waitFor();

      const brandUrl = origin + "/brand/" + encodeURIComponent(sellerName);
      await page.goto(brandUrl);
      await listings.nth(2).waitFor();
      const brandLow = page.getByRole("button", { name: "Sort brand listings: Price: low to high", exact: true });
      await knownPrice.waitFor();
      assert.equal(await missingPrice.count(), 0, "default brand discovery is photo-first too");
      assert.equal(await noPrice.getAttribute("aria-describedby"), null);
      await brandLow.click();
      await missingPrice.waitFor();
      assert.equal(await noPrice.evaluate((row) =>
        document.getElementById(row.getAttribute("aria-describedby") ?? "")?.textContent), "Price not listed");
      const priceOrder = ["Open Fixture Pocket Pack", `Open ${fixtureTitle}`, "Open Fixture Unknown Price"];
      assert.deepEqual(await ordered(), priceOrder);
      const brandSearch = page.getByRole("textbox", { name: "Search this brand’s posts", exact: true });
      await brandSearch.fill("  PACK   POCKET  ");
      await visibleText("1 of 3 posts").waitFor();
      assert.deepEqual(await ordered(), ["Open Fixture Pocket Pack"]);
      assert.equal(await brandLow.getAttribute("aria-pressed"), "true");
      const brandListing = page.getByRole("button", { name: "Open Fixture Pocket Pack", exact: true });
      await brandListing.press("Enter");
      await page.waitForURL(origin + "/00000000-0000-4000-8000-000000000091");
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(brandUrl);
      await page.waitForFunction((id) => document.activeElement?.id === id, await brandListing.getAttribute("id"));
      assert.equal(await brandListing.evaluate((node) => node === document.activeElement), true);
      assert.equal(await brandSearch.inputValue(), "  PACK   POCKET  ");
      assert.equal(await brandLow.getAttribute("aria-pressed"), "true");
      await brandSearch.fill("no matching fixture");
      await visibleText("No matches in this brand").waitFor();
      assert.equal(await listings.count(), 0);
      await page.getByRole("button", { name: "Clear brand search", exact: true }).press("Enter");
      assert.equal(await brandSearch.inputValue(), "");
      assert.equal(await brandSearch.evaluate((field) => field === document.activeElement), true);
      assert.equal(await brandLow.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await ordered(), priceOrder);
      state.failCatalog = true;
      await page.reload();
      const retry = page.getByRole("button", { name: "Retry products", exact: true });
      await retry.waitFor();
      assert.equal(await brandLow.count(), 0);
      assert.equal(await brandSearch.count(), 0);
      assert.equal(await visibleText("No posts from this brand").count(), 0);
      state.failCatalog = false;
      await retry.press("Enter");
      await brandLow.waitFor();
      await retry.waitFor({ state: "hidden" });
      assert.equal(await brandSearch.evaluate((field) => field === document.activeElement), true);

      await page.goto(origin + "/search");
      const recommended = page.getByRole("button", { name: "Browse brand: All", exact: true });
      await recommended.waitFor();
      assert.equal(await page.getByRole("button", { name: "Browse brand: ALL", exact: true }).count(), 0);
      await page.getByPlaceholder("Photos, creators, categories, brands", { exact: true }).fill("all");
      await page.getByRole("button", { name: "Filter results to brands", exact: true }).click();
      await recommended.waitFor();
      assert.equal(await page.getByRole("button", { name: "Browse brand: ALL", exact: true }).count(), 0);
      await recommended.click();
      await page.waitForURL(origin + "/brand/All");
      await page.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("button", { name: "Open Fixture Case Variant", exact: true }).waitFor();
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (searchPriceOrderSmoke) {
      state.sellerPriceFixture = true;
      await page.setViewportSize({ width: 320, height: 520 });
      await page.goto(origin + "/search");
      const input = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      const products = page.getByRole("button", { name: "Filter results to photos", exact: true });
      const all = page.getByRole("button", { name: "All result types", exact: true });
      const relevance = page.getByRole("button", { name: "Sort photo results: Relevance", exact: true });
      const low = page.getByRole("button", { name: "Sort photo results: Price: low to high", exact: true });
      const high = page.getByRole("button", { name: "Sort photo results: Price: high to low", exact: true });
      const rows = page.getByRole("button", { name: /^Open Fixture / });
      const labels = () => rows.evaluateAll((items) => items.map((item) => item.getAttribute("aria-label")));
      await input.fill("Fixture");
      await products.click();
      await relevance.waitFor();
      await rows.nth(3).waitFor();
      const ranked = await labels();
      assert.equal(ranked.length, 4);
      assert.equal(await relevance.getAttribute("aria-pressed"), "true");
      const lowBox = await low.boundingBox();
      assert.ok(lowBox && lowBox.height >= 44 && lowBox.x >= 0 && lowBox.x + lowBox.width <= 320);
      await low.click();
      const lowOrder = [
        "Open Fixture Pocket Pack", `Open ${otherFixtureTitle}`, `Open ${fixtureTitle}`, "Open Fixture Unknown Price",
      ];
      assert.deepEqual(await labels(), lowOrder);
      const listing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/search");
      await low.waitFor();
      await page.waitForFunction((id) => document.activeElement?.id === id, await listing.getAttribute("id"));
      assert.equal(await listing.evaluate((node) => node === document.activeElement), true);
      assert.equal(await products.getAttribute("aria-pressed"), "true");
      assert.equal(await low.getAttribute("aria-pressed"), "true");
      assert.equal(await input.inputValue(), "Fixture");
      assert.deepEqual(await labels(), lowOrder, "returning from a listing keeps the search order");
      await high.click();
      assert.equal(await high.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await labels(), [
        `Open ${fixtureTitle}`, `Open ${otherFixtureTitle}`, "Open Fixture Pocket Pack", "Open Fixture Unknown Price",
      ]);
      assert.equal(await input.inputValue(), "Fixture");
      await all.click();
      await relevance.waitFor({ state: "hidden" });
      assert.deepEqual(await labels(), ranked);
      await page.getByRole("button", { name: "Clear search", exact: true }).click();
      await input.fill("Fixture");
      await products.click();
      await relevance.waitFor();
      assert.equal(await relevance.getAttribute("aria-pressed"), "true");
      assert.deepEqual(await labels(), ranked);

      // Full phrase: a cheaper partial match should not outrank either exact
      // result when the shopper asks for price order.
      await input.fill("Fixture Trail");
      await low.waitFor();
      await low.click();
      assert.deepEqual(await labels(), [
        `Open ${otherFixtureTitle}`, `Open ${fixtureTitle}`, "Open Fixture Pocket Pack", "Open Fixture Unknown Price",
      ], "price order must not put partial matches ahead of products matching the full query");
      await page.getByRole("heading", { name: "PARTIAL MATCHES", exact: true }).waitFor();
      await listing.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/search");
      await low.waitFor();
      assert.equal(await low.getAttribute("aria-pressed"), "true");
      assert.equal(await input.inputValue(), "Fixture Trail");
      await page.waitForFunction((id) => document.activeElement?.id === id, await listing.getAttribute("id"));
      assert.equal(await listing.evaluate((node) => node === document.activeElement), true);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.followWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (searchMetadataSmoke) {
      state.failCatalog = true;
      await page.setViewportSize({ width: 390, height: 220 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tab", { name: /Search$/ }).click();
      await page.waitForURL(origin + "/search");

      const waitForEvent = (name) => page.waitForResponse((response) => {
        const request = response.request();
        return new URL(response.url()).pathname === "/rest/v1/user_events" && request.method() === "POST" &&
          request.postDataJSON().event_type === name && request.postDataJSON().metadata?.source === "search";
      });
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      const queryEvents = [];
      const impressionEvents = [];
      page.on("request", (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return;
        const event = request.postDataJSON();
        if (event.event_type === "search_query") queryEvents.push(event);
        if (event.event_type === "product_impression" && event.metadata?.source === "search") impressionEvents.push(event);
      });
      await search.fill("Fixture");
      await visibleText(sellerName).waitFor();
      await page.getByRole("heading", { name: "CREATORS", exact: true, level: 2 }).waitFor();
      assert.equal(await page.getByRole("heading", { name: "EXPLORE", exact: true }).count(), 0);
      await page.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." }).waitFor();
      const sellerReads = state.sellerSearchReads;
      assert.ok(sellerReads >= 1);
      assert.equal(queryEvents.length, 0, "do not report an outage as zero product matches");
      state.failCatalog = false;
      const [query] = await Promise.all([
        waitForEvent("search_query"),
        page.getByRole("button", { name: "Retry photo search", exact: true }).click(),
      ]);
      assert.equal(state.sellerSearchReads, sellerReads, "a local catalog retry must not repeat seller search");
      assert.equal(queryEvents.length, 1);
      const productResult = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await productResult.waitFor({ state: "attached" });
      const sections = await page.getByRole("heading", { level: 2 }).allTextContents();
      assert.ok(sections.includes("PHOTOS") && sections.includes("CREATORS") && sections.includes("BRANDS"));
      assert.ok(sections.indexOf("PHOTOS") < sections.indexOf("CREATORS"));
      assert.ok(sections.indexOf("CREATORS") < sections.indexOf("BRANDS"));
      const bounds = await productResult.boundingBox();
      assert.ok(bounds && bounds.y >= page.viewportSize().height, `the offscreen test needs the tile below the viewport (top: ${bounds?.y})`);
      assert.deepEqual(impressionEvents, [], "off-screen product cards must not record an impression");
      const [impression] = await Promise.all([
        waitForEvent("product_impression"),
        (async () => {
          await page.setViewportSize({ width: 390, height: 400 });
          await productResult.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
        })(),
      ]);
      assert.deepEqual(impression.request().postDataJSON().metadata, { source: "search" });
      const impressionsForListing = () => impressionEvents.filter((event) => event.product_id === productId).length;
      await productResult.evaluate((el) => el.scrollIntoView({ block: "center", inline: "nearest" }));
      await page.waitForFunction(
        ({ title }) => [...document.querySelectorAll('[role="button"]')].some((el) => {
          if (el.getAttribute("aria-label") !== `Open ${title}`) return false;
          const r = el.getBoundingClientRect();
          return r.bottom > 0 && r.top < window.innerHeight;
        }),
        { title: fixtureTitle }
      );
      const initialViews = impressionsForListing();
      assert.equal(initialViews, 1, "the first confirmed view is counted once");
      await search.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await productResult.evaluate((el) => el.scrollIntoView({ block: "center" }));
      // Wait past the dwell threshold after both scrolls have been applied.
      await page.waitForTimeout(450);
      assert.equal(impressionsForListing(), 1, "scrolling the same card away and back must not double-count it");
      const measurement = query.request().postDataJSON().metadata;
      assert.equal(query.status(), 201);
      assert.equal(measurement.source, "search");
      assert.ok(measurement.product_result_count >= 1);
      assert.ok(measurement.seller_result_count >= 1);
      assert.equal(Object.hasOwn(measurement, "query"), false);
      assert.equal(JSON.stringify(measurement).toLowerCase().includes("fixture"), false);

      const [opened] = await Promise.all([waitForEvent("search_result_open"),
        page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).click()]);
      assert.equal(opened.status(), 201);
      const event = opened.request().postDataJSON();
      assert.equal(event.product_id, productId);
      assert.deepEqual(event.metadata, { source: "search", result_type: "product", target_id: productId });

      // A healthy optional source must not lose its searchable terms just
      // because the other request failed; ordinary listing title still works.
      const canonicalId = "00000000-0000-4000-8000-000000000083";
      let failedSource;
      const endpoint = (path) => (url) => url.origin === origin && url.pathname === path;
      await page.route(endpoint("/rest/v1/products"), async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        const response = await route.fetch();
        const rows = await response.json();
        return route.fulfill({ response, json: rows.map((row) =>
          row.id === productId ? { ...row, catalog_product_id: canonicalId } : row) });
      });
      let holdFailedSource;
      const serveTerms = async (route, source, data) => {
        if (failedSource !== source) return route.fulfill({ status: 200, json: data });
        if (!searchMetadataStall) return route.fulfill({ status: 503, json: { message: "Synthetic term outage" } });
        await holdFailedSource;
        // A successful reply from the old timed-out request would be too late.
        await route.fulfill({ status: 200, json: data }).catch(() => {});
      };
      await page.route(endpoint("/rest/v1/catalog_products"), (route) => serveTerms(route, "model",
        [{ id: canonicalId, name: "Catalog record", model_number: "Moonbeam 475" }]));
      await page.route(endpoint("/rest/v1/catalog_aliases"), (route) => serveTerms(route, "alias",
        [{ entity_id: canonicalId, alias: "Riverstone Carrier" }]));

      for (const [failed, availableTerm, missingTerm] of [
        ["alias", "Moonbeam 475", "Riverstone Carrier"],
        ["model", "Riverstone Carrier", "Moonbeam 475"],
      ]) {
        failedSource = failed;
        let release;
        holdFailedSource = searchMetadataStall ? new Promise((resolve) => { release = resolve; }) : null;
        try {
          await page.goto(origin + "/search");
          await search.fill(availableTerm);
          await productResult.waitFor();
          await search.fill(missingTerm);
          await visibleText(`No results for “${missingTerm.toLowerCase()}”`).waitFor();
          assert.equal(await productResult.count(), 0, "do not display terms from a failed or previously loaded source");
        } finally {
          release?.();
        }
        if (searchMetadataStall) {
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
          assert.equal(await productResult.count(), 0, "a late term must not overwrite the already displayed results");
        }
        await search.fill(fixtureTitle);
        await productResult.waitFor();
        assert.equal(await page.getByRole("alert").filter({ hasText: "Couldn’t load photos and brands right now." }).count(), 0);
      }
      assert.deepEqual(failures, []);
      return;
    }

    if (searchPrivacySmoke) {
      const openSearch = async () => {
        await page.getByRole("tab", { name: /Search$/ }).click();
        await page.waitForURL(origin + "/search");
      };
      await page.setViewportSize({ width: 320, height: 640 });
      await signInFromProfile();
      await openSearch();
      const termInput = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
      await termInput.fill("Café-Décor");
      await termInput.press("Enter");
      assert.equal(await termInput.inputValue(), "Café-Décor", "submit must not flatten the spelling in the field");
      const clear = page.getByRole("button", { name: "Clear search", exact: true });
      const hitArea = await clear.boundingBox();
      assert.ok(hitArea && hitArea.width >= 44 && hitArea.height >= 44, "Clear requires a full-size tap target");
      assert.ok(hitArea.x >= 0 && hitArea.x + hitArea.width <= 320, "Clear must fit a narrow screen");
      await clear.press("Enter");
      await visibleText("RECENT SEARCHES").waitFor();
      assert.equal(await termInput.evaluate((input) => input === document.activeElement), true);
      const narrowTarget = async (button, label) => {
        await button.waitFor();
        const box = await button.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, `${label} needs a 44 px target`);
        assert.ok(box.x >= 0 && box.x + box.width <= 320, `${label} must fit the viewport`);
      };
      const recent = page.getByRole("button", { name: "Use recent search: Café-Décor", exact: true });
      const removeRecent = page.getByRole("button", { name: "Remove Café-Décor", exact: true });
      await narrowTarget(recent, "Use recent search");
      await narrowTarget(removeRecent, "Remove recent search");
      await narrowTarget(page.getByRole("button", { name: "Clear all recent searches", exact: true }), "Clear all searches");
      await recent.focus();
      await recent.press("Enter");
      assert.equal(await termInput.inputValue(), "Café-Décor");
      assert.equal(await termInput.evaluate((input) => input === document.activeElement), true, "keyboard focus after reusing a recent search returns to the search field");
      await clear.click();
      const homeCategory = page.getByRole("button", { name: "Browse category: Home", exact: true });
      await narrowTarget(homeCategory, "Discover category");
      await termInput.fill("cafe decor");
      await termInput.press("Enter");
      await clear.click();
      await page.getByRole("button", { name: "Use recent search: cafe decor", exact: true }).waitFor();
      assert.equal(await recent.count(), 0, "equivalent terms do not make duplicate history entries");
      await termInput.fill("Café-Décor");
      await termInput.press("Enter");
      await clear.click();
      await recent.waitFor();
      await termInput.fill("fashion");
      await termInput.press("Enter");
      const categories = page.getByRole("button", { name: "Filter results to categories", exact: true });
      const all = page.getByRole("button", { name: "All result types", exact: true });
      await categories.waitFor();
      assert.equal(await all.getAttribute("aria-pressed"), "true");
      assert.equal(await categories.getAttribute("aria-pressed"), "false");
      await categories.click();
      assert.equal(await all.getAttribute("aria-pressed"), "false");
      assert.equal(await categories.getAttribute("aria-pressed"), "true");
      const fashion = page.getByRole("button", { name: "Browse category: Fashion", exact: true });
      await narrowTarget(fashion, "Category result");
      await fashion.focus();
      await fashion.press("Enter");
      await page.waitForURL(origin + "/category/fashion");
      await page.goBack();
      await page.waitForURL(origin + "/search");
      assert.equal(await termInput.inputValue(), "fashion");
      assert.equal(await categories.getAttribute("aria-pressed"), "true");
      await clear.click();

      const removeFashion = page.getByRole("button", { name: "Remove fashion", exact: true });
      await removeFashion.focus();
      await removeFashion.press("Enter");
      await removeFashion.waitFor({ state: "detached" });
      await recent.waitFor();
      assert.equal(await termInput.inputValue(), "", "removal must not run the search");
      assert.equal(await termInput.evaluate((input) => input === document.activeElement), true, "keyboard focus after removing a recent search returns to the search field");

      const clearHistory = page.getByRole("button", { name: "Clear all recent searches", exact: true });
      await clearHistory.focus();
      await clearHistory.press("Enter");
      await recent.waitFor({ state: "detached" });
      await visibleText("RECENT SEARCHES").waitFor({ state: "detached" });
      assert.equal(await termInput.evaluate((input) => input === document.activeElement), true, "keyboard focus after clearing recent searches returns to the search field");
      await homeCategory.waitFor();
      await page.reload();
      await homeCategory.waitFor();
      assert.equal(await recent.count(), 0, "cleared terms must not return after reloading");

      await termInput.fill("Café-Décor");
      await termInput.press("Enter");
      await clear.click();
      await recent.waitFor();
      await page.getByRole("tab", { name: /Profile$/ }).click();
      await visibleText("Sign Out").click();
      await visibleText("You’re not signed in.").waitFor();
      await openSearch();
      assert.equal(await termInput.inputValue(), "");
      assert.equal(await visibleText("RECENT SEARCHES").count(), 0);
      assert.equal(await visibleText("Café-Décor").count(), 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (storeShareSmoke) {
      await page.addInitScript(() => {
        window.fixtureSharedStores = [];
        window.fixtureCopiedStores = [];
        Object.defineProperty(navigator, "share", { configurable: true, value: async (payload) => {
          window.fixtureSharedStores.push(payload);
          await new Promise((resolve, reject) => {
            window.fixtureCancelShare = () => reject(new DOMException("Fixture canceled", "AbortError"));
          });
        } });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => {
          window.fixtureCopiedStores.push(text);
        } } });
      });
      const listingUrl = origin + "/" + productId;
      const share = page.getByRole("button", { name: "Share store link", exact: true });
      await page.goto(listingUrl);
      await share.click();
      await page.waitForFunction(() => window.fixtureSharedStores.length === 1);
      assert.deepEqual(await page.evaluate(() => window.fixtureSharedStores), [{ title: fixtureTitle, url: origin + storePath }]);
      assert.equal(await share.getAttribute("aria-busy"), "true");
      await visibleText("Sharing…").waitFor();
      await share.evaluate((button) => button.click());
      assert.equal(await page.evaluate(() => window.fixtureSharedStores.length), 1);
      await page.evaluate(() => window.fixtureCancelShare());
      await visibleText("Sharing…").waitFor({ state: "hidden" });
      assert.equal(await page.getByRole("textbox", { name: "Store link to copy", exact: true }).count(), 0);
      assert.equal(await visibleText("Store link copied.").count(), 0);
      assert.equal(await visibleText("Couldn’t share automatically. You can copy the link below.").count(), 0);
      assert.equal(page.url(), listingUrl);

      await page.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); });
      await share.click();
      await visibleText("Store link copied.").waitFor();
      assert.deepEqual(await page.evaluate(() => window.fixtureCopiedStores), [origin + storePath]);

      await page.setViewportSize({ width: 320, height: 560 });
      await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true,
        value: { writeText: async () => { throw new DOMException("Fixture blocked", "NotAllowedError"); } } }); });
      await share.press("Enter");
      await page.getByRole("alert").filter({ hasText: "Couldn’t share automatically." }).waitFor();
      const manual = page.getByRole("textbox", { name: "Store link to copy", exact: true });
      await manual.waitFor();
      assert.equal(await manual.inputValue(), origin + storePath);
      assert.equal(await manual.getAttribute("readonly"), "");
      const fieldSize = await manual.boundingBox();
      assert.ok(fieldSize && fieldSize.height >= 44 && fieldSize.x >= 0 && fieldSize.x + fieldSize.width <= 320);
      await share.focus();
      await page.keyboard.press("Tab");
      assert.equal(await manual.evaluate((element) => element === document.activeElement), true);
      assert.equal(page.url(), listingUrl);
      assert.equal(state.shopClicks, 0, "sharing must not open the store");
      assert.equal(state.saveWrites, 0);

      state.firstListingUrl = "mailto:fixture@example.invalid";
      await page.reload();
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: "Open Link", exact: true }).count(), 0);
      assert.equal(await share.count(), 0);
      assert.equal(await manual.count(), 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (profileReturnSmoke) {
      state.saved = true;
      await page.goto(origin + "/profile");
      const signIn = page.getByRole("button", { name: "Sign In", exact: true });
      await signIn.focus();
      await page.keyboard.press("Enter");
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("profile") === "1");
      await visibleText("After signing in, you’ll return to Profile.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (guestOnboardingReturnSmoke) {
        const profileSetup = (url) => url.pathname === "/onboarding" && url.searchParams.get("profile") === "1";
        await page.waitForURL(profileSetup);
        await page.reload();
        await page.waitForURL(profileSetup);
        await visibleText("What are you into?").waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      }
      await page.waitForURL(origin + "/profile");
      await page.getByRole("heading", { name: "Fixture Tester", exact: true }).waitFor();
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.profileWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (profileControlsSmoke) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tab", { name: /Profile$/ }).click();
      await page.waitForURL(origin + "/profile");
      const actions = page.getByRole("group", { name: "Profile actions", exact: true });
      const action = (name) => actions.getByRole("button", { name, exact: true });
      const check = async (button, name) => {
        await button.waitFor();
        const bounds = await button.boundingBox();
        assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44 &&
          bounds.x >= 0 && bounds.x + bounds.width <= 320, `${name} must fit a narrow viewport`);
        return bounds;
      };
      const edit = action("Edit Profile");
      const store = action("Public Profile");
      const signOut = action("Sign Out");
      const editBounds = await check(edit, "Edit Profile");
      await check(store, "Public Profile");
      const signOutBounds = await check(signOut, "Sign Out");
      assert.ok(signOutBounds.y >= editBounds.y + editBounds.height, "actions wrap instead of squeezing three labels");
      await check(page.getByRole("button", { name: "Recently Viewed", exact: true }), "Recently Viewed");
      await edit.focus();
      await page.keyboard.press("Tab");
      assert.equal(await store.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Tab");
      assert.equal(await signOut.evaluate((node) => node === document.activeElement), true);
      await edit.press("Enter");
      await page.waitForURL(origin + "/edit-profile");
      await page.goBack();
      await store.press("Enter");
      await page.waitForURL((url) => url.pathname === "/seller/00000000-0000-4000-8000-000000000001");
      assert.equal(state.profileWrites, 0);
      assert.equal(state.logoutAttempts, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (profileReadDeadline) {
      state.saved = true;
      let stalled = true;
      let heldReads = 0;
      let freshReads = 0;
      let release;
      let signalHeld;
      let oldResponse = new Promise((resolve) => { release = resolve; });
      const profileRead = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("select") === "display_name,avatar_url,bio";
      const hold = async (route) => {
        if (!stalled) {
          freshReads++;
          return route.fallback();
        }
        heldReads++;
        signalHeld?.();
        await oldResponse;
        return route.fulfill({ status: 200, json: { display_name: "Stale fixture must not appear", avatar_url: null, bio: null } }).catch(() => {});
      };
      await page.route(profileRead, hold);
      try {
        await page.setViewportSize({ width: 320, height: 530 });
        await page.goto(origin + "/sign-in");
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/");
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await page.waitForURL(origin + "/profile");
        const saved = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
        const field = page.getByPlaceholder("Search Saved", { exact: true });
        await saved.waitFor();
        await field.fill("Trail");
        await saved.waitFor();
        const notice = page.getByRole("alert").filter({ hasText: "Couldn’t load your profile details" });
        await notice.waitFor({ timeout: 10_000 });
        assert.ok(heldReads > 0);
        assert.equal(await saved.isVisible(), true);
        const before = [state.catalogReads, state.savedReads];
        stalled = false;
        await page.getByRole("button", { name: "Retry profile details", exact: true }).press("Enter");
        const name = page.getByRole("heading", { name: "Fixture Tester", exact: true });
        await name.waitFor();
        release();
        await notice.waitFor({ state: "hidden" });
        assert.equal(freshReads, 1);
        assert.equal(await field.inputValue(), "Trail");
        await saved.waitFor();
        assert.equal(await visibleText("Stale fixture must not appear").count(), 0);
        assert.deepEqual([state.catalogReads, state.savedReads], before);

        // Begin another slow personal read, then leave Profile before it
        // times out. A fresh return must not inherit its deadline or name.
        const history = page.getByRole("button", { name: "Recently Viewed", exact: true });
        oldResponse = new Promise((resolve) => { release = resolve; });
        const oldReads = heldReads;
        stalled = true;
        await history.press("Enter");
        await page.waitForURL(origin + "/recently-viewed");
        const pending = new Promise((resolve) => { signalHeld = resolve; });
        await page.goBack();
        await page.waitForURL(origin + "/profile");
        await pending;
        signalHeld = undefined;
        assert.ok(heldReads > oldReads);
        await name.waitFor();
        await history.press("Enter");
        await page.waitForURL(origin + "/recently-viewed");
        stalled = false;
        release();
        const returned = page.waitForResponse((response) => profileRead(new URL(response.url())) && response.status() === 200);
        await page.goBack();
        await page.waitForURL(origin + "/profile");
        await returned;
        await name.waitFor();
        assert.equal(await visibleText("Stale fixture must not appear").count(), 0);
        assert.equal(await notice.count(), 0);
        assert.equal(state.profileWrites + state.saveWrites + state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(profileRead, hold);
      }
      return;
    }
    if (editProfilePendingSave) {
      await page.setViewportSize({ width: 320, height: 530 });
      await signInFromProfile();
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Edit Profile").press("Enter");
      await page.waitForURL(origin + "/edit-profile");
      const form = page.getByRole("textbox", { name: "Bio", exact: true });
      const save = button("Save Changes");
      const draft = "A private synthetic edit while the save reply is delayed.";
      const saving = page.getByRole("status").filter({ hasText: "Saving your profile changes…" });
      const waiting = page.getByRole("status").filter({ hasText: "Still waiting for save confirmation. No need to tap again." });
      const failed = page.getByRole("alert").filter({ hasText: "Couldn’t save your profile. Your edits are still here. Try again." });
      const confirmed = visibleText("Profile saved.");
      const heldWrite = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("on_conflict") === "user_id";
      let writes = 0;
      let release, observed;
      const pending = new Promise((resolve) => { release = resolve; });
      const sawWrite = new Promise((resolve) => { observed = resolve; });
      const handler = async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        assert.equal(route.request().postDataJSON().bio, draft);
        writes++;
        if (writes === 1) {
          observed();
          await pending;
          if (editProfilePendingRejection) {
            return route.fulfill({ status: 503, json: { message: "Synthetic rejection" } });
          }
        }
        return route.fulfill({ status: 204 });
      };
      await page.route(heldWrite, handler);
      try {
        await form.fill(draft);
        await save.press("Enter");
        await sawWrite;
        await saving.waitFor();
        await waiting.waitFor({ timeout: 9_000 });
        assert.equal(await form.inputValue(), draft);
        assert.equal(await save.isDisabled(), true);
        assert.equal(await button("Back").isDisabled(), true);
        assert.equal(await button("Cancel").isDisabled(), true);
        assert.equal(writes, 1);
        assert.equal(await confirmed.count(), 0);
        if (editProfilePendingLedger) {
          await reportProfileSaveConfirmationProblem(page, { origin, viewerId: commerceCreatorId, touch: true });
          assert.equal(writes, 1, "reporting a save cannot repeat it");
          assert.equal(await form.inputValue(), draft);
          assert.equal(await waiting.isVisible(), true);
          assert.equal(await confirmed.count(), 0);
        }
        release();
        if (editProfilePendingRejection) {
          await failed.waitFor();
          assert.equal(await waiting.count(), 0);
          assert.equal(await form.inputValue(), draft);
          assert.equal(await save.isEnabled(), true);
          assert.equal(writes, 1);
          await save.press("Enter");
        }
        await confirmed.waitFor();
        assert.equal(await failed.count(), 0);
        assert.equal(await waiting.count(), 0);
        assert.equal(await form.inputValue(), draft);
        assert.equal(writes, editProfilePendingRejection ? 2 : 1);
        assert.equal(state.avatarAttempts + state.saveWrites + state.profileWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(heldWrite, handler);
      }
      return;
    }
    if (editProfileAccountBoundary) {
      await signInFromProfile();
      await page.waitForURL(origin + "/profile");
      const reader = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("select") === "display_name,avatar_url,bio";
      let release;
      let started;
      let completed;
      const pending = new Promise((resolve) => { release = resolve; });
      const startedOldRead = new Promise((resolve) => { started = resolve; });
      const completedOldRead = new Promise((resolve) => { completed = resolve; });
      const firstName = "Original fixture profile never crosses accounts";
      const secondName = "New fixture account";
      let readsForNext = 0;
      const gate = async (route) => {
        const viewer = new URL(route.request().url()).searchParams.get("user_id");
        if (viewer === "eq." + commerceBuyerId) {
          readsForNext++;
          return route.fulfill({ status: 200, json: [{ display_name: secondName, avatar_url: null, bio: "" }] });
        }
        assert.equal(viewer, "eq." + commerceCreatorId);
        started();
        await pending;
        try {
          return await route.fulfill({ status: 200, json: [{ display_name: firstName, avatar_url: null, bio: "old private draft" }] }).catch(() => {});
        } finally {
          completed();
        }
      };
      await page.route(reader, gate);
      const account = await context.newPage();
      try {
        await page.getByRole("button", { name: "Edit Profile", exact: true }).press("Enter");
        await page.waitForURL(origin + "/edit-profile");
        await startedOldRead;
        await visibleText("Loading profile…").waitFor();
        await account.goto(origin + "/profile");
        await account.getByText(testerEmail, { exact: true }).waitFor();
        await account.getByRole("button", { name: "Sign Out", exact: true }).click();
        await visibleText("Sign in required").waitFor();
        const name = page.getByRole("textbox", { name: "Display Name", exact: true });
        assert.equal(await name.count(), 0);
        await account.getByRole("button", { name: "Sign In", exact: true }).click();
        await account.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
        await account.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await account.getByRole("button", { name: "Sign in", exact: true }).click();
        await account.waitForURL(origin + "/profile");
        await name.waitFor();
        assert.equal(await name.inputValue(), secondName);
        assert.ok(readsForNext > 0);
        release();
        await completedOldRead;
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await name.inputValue(), secondName);
        assert.equal(await page.getByText(firstName, { exact: true }).count(), 0);
        assert.equal(state.profileWrites + state.profileSaveAttempts + state.avatarAttempts + state.saveWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(reader, gate);
        await account.close();
      }
      return;
    }
    if (editProfileReadDeadline) {
      state.saved = true;
      await page.setViewportSize({ width: 320, height: 530 });
      await signInFromProfile();
      await page.waitForURL(origin + "/profile");
      const initialName = page.getByRole("heading", { name: "Fixture Tester", exact: true });
      const saved = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
      await initialName.waitFor();
      await saved.waitFor();

      const read = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("select") === "display_name,avatar_url,bio";
      const button = (name) => page.getByRole("button", { name, exact: true });
      const form = page.getByRole("textbox", { name: "Display Name", exact: true });
      const retry = button("Retry profile");
      const loading = visibleText("Loading profile…");
      const notice = page.getByRole("alert").filter({ hasText: "Couldn’t load your profile." });
      let held = true;
      let reached = 0;
      let release;
      let opened = new Promise((resolve) => { release = resolve; });
      let noticed;
      const stall = async (route) => {
        if (!held) return route.fallback();
        reached++;
        noticed?.();
        await opened;
        return route.fulfill({ status: 200, json: { display_name: "Old response cannot become a draft", avatar_url: null, bio: null } }).catch(() => {});
      };
      await page.route(read, stall);
      try {
        await button("Edit Profile").press("Enter");
        await page.waitForURL(origin + "/edit-profile");
        await loading.waitFor();
        assert.equal(await form.count(), 0);
        await notice.waitFor({ timeout: 10_000 });
        assert.ok(reached > 0);
        assert.equal(await form.count(), 0);
        assert.equal(await button("Save Changes").count(), 0);
        if (editProfilePrivateLedger) {
          await reportProfileEditorReadProblem(page, { origin, viewerId: commerceCreatorId, touch: true });
          assert.equal(await form.count(), 0);
          assert.equal(await notice.isVisible(), true);
          assert.equal(state.profileWrites + state.saveWrites + state.avatarAttempts, 0);
        }
        held = false;
        if (editProfilePrivateLedger) {
          // Let the closed Ledger restore its web opener focus, then exercise
          // the same touch Retry a person would use in this narrow viewport.
          await button("Ledger").and(page.locator(":focus")).waitFor();
          const retryRead = page.waitForResponse((response) => read(new URL(response.url())) && response.ok());
          await retry.tap();
          await retryRead;
        } else {
          await retry.press("Enter");
        }
        await form.waitFor();
        assert.equal(await form.inputValue(), "Fixture Tester");
        release();

        await button("Back").press("Enter");
        await page.waitForURL(origin + "/profile");
        await initialName.waitFor();
        await saved.waitFor();
        held = true;
        opened = new Promise((resolve) => { release = resolve; });
        const pending = new Promise((resolve) => { noticed = resolve; });
        await button("Edit Profile").press("Enter");
        await page.waitForURL(origin + "/edit-profile");
        await loading.waitFor();
        await pending;
        assert.equal(await form.count(), 0);
        held = false;
        const back = button("Back");
        await back.scrollIntoViewIfNeeded();
        const tapTarget = await back.boundingBox();
        assert.ok(tapTarget && tapTarget.height >= 44 && tapTarget.width >= 44 &&
          tapTarget.x >= 0 && tapTarget.x + tapTarget.width <= 320);
        await back.tap();
        await page.waitForURL(origin + "/profile");
        release();
        await initialName.waitFor();
        await saved.waitFor();
        assert.equal(await visibleText("Old response cannot become a draft").count(), 0);
        assert.equal(state.profileWrites + state.saveWrites + state.avatarAttempts, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(read, stall);
      }
      return;
    }
    if (profileRetrySmoke) {
      state.saved = true;
      state.failProfileRead = true;
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tab", { name: /Profile$/ }).click();
      const saved = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const query = page.getByPlaceholder("Search Saved", { exact: true });
      const outage = page.getByRole("alert").filter({ hasText: "Couldn’t load your profile details" });
      const retry = page.getByRole("button", { name: "Retry profile details", exact: true });
      const profileName = page.getByRole("heading", { name: "Fixture Tester", exact: true });
      await outage.waitFor();
      await visibleText(testerEmail).waitFor();
      await saved.waitFor();
      await query.fill("Trail");
      await saved.waitFor();
      const box = await retry.boundingBox();
      assert.ok(box && box.height >= 44);
      const before = [state.catalogReads, state.savedReads];
      let release;
      const paused = new Promise((resolve) => { release = resolve; });
      const profileRead = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("select") === "display_name,avatar_url,bio";
      const hold = async (route) => { await paused; await route.fallback(); };
      await page.route(profileRead, hold);
      try {
        state.failProfileRead = false;
        await Promise.all([page.waitForRequest((request) => profileRead(new URL(request.url()))), retry.click()]);
        assert.equal(await retry.isDisabled(), true);
        assert.equal(await query.inputValue(), "Trail");
        assert.equal(await saved.isVisible(), true);
      } finally {
        release();
        await page.unroute(profileRead, hold);
      }
      await profileName.waitFor();
      await outage.waitFor({ state: "hidden" });
      await saved.waitFor();
      assert.equal(await query.inputValue(), "Trail");
      assert.deepEqual([state.catalogReads, state.savedReads], before, "retry must not refetch Saved or the catalog");

      state.failProfileRead = true;
      await page.getByRole("button", { name: "Recently Viewed", exact: true }).click();
      await page.waitForURL(origin + "/recently-viewed");
      await page.goBack();
      await outage.waitFor();
      assert.equal(await profileName.isVisible(), true, "keep the last confirmed profile on a failed refresh");
      assert.equal(await saved.isVisible(), true);
      assert.equal(state.profileWrites, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (reportKeyboardSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.goto(origin + "/" + productId);
      const trigger = page.getByRole("button", { name: "Report", exact: true });
      await trigger.focus();
      await page.keyboard.press("Enter");
      const group = page.getByRole("radiogroup", { name: "Report reason", exact: true });
      const radio = (name) => group.getByRole("radio", { name, exact: true });
      const first = radio("Nudity or sexual content");
      const other = radio("Other");
      const spam = radio("Spam");
      const details = page.getByRole("textbox", { name: "Add details (optional)", exact: true });
      const submit = page.getByRole("button", { name: "Submit", exact: true });
      const isFocused = (locator) => locator.evaluate((node) => node === document.activeElement);
      await first.waitFor();
      await first.focus();
      assert.equal(await first.getAttribute("tabindex"), "0");
      assert.equal(await spam.getAttribute("tabindex"), "-1");
      assert.equal(await submit.isDisabled(), true);
      await page.keyboard.press("ArrowUp");
      assert.equal(await isFocused(other), true, "arrow keys wrap");
      assert.equal(await other.getAttribute("aria-checked"), "true");
      await page.keyboard.press("ArrowLeft");
      assert.equal(await isFocused(spam), true);
      assert.equal(await spam.getAttribute("tabindex"), "0");
      const bounds = await spam.boundingBox();
      assert.ok(bounds && bounds.height >= 44);
      await page.keyboard.press("Tab");
      assert.equal(await isFocused(details), true, "only one radio is in the tab order");
      await page.keyboard.type(fixtureReportDetails);
      state.failNextReport = true;
      const waitForReport = () => page.waitForResponse((response) =>
        response.url() === `${origin}/rest/v1/product_reports` && response.request().method() === "POST");
      await submit.focus();
      const [failure] = await Promise.all([waitForReport(), page.keyboard.press("Enter")]);
      assert.equal(failure.status(), 503);
      await page.getByRole("alert").filter({ hasText: "We couldn't submit your report" }).waitFor();
      assert.equal(await details.inputValue(), fixtureReportDetails);
      assert.equal(await spam.getAttribute("aria-checked"), "true");
      assert.equal(state.reportWrites, 0);
      await submit.focus();
      const [success] = await Promise.all([waitForReport(), page.keyboard.press("Enter")]);
      assert.equal(success.status(), 201);
      const done = page.getByRole("button", { name: "Done", exact: true });
      await done.waitFor();
      assert.equal(await isFocused(done), true);
      await page.keyboard.press("Enter");
      await done.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.textContent === "Report");
      assert.equal(await isFocused(trigger), true);
      assert.equal(state.reportAttempts, 2);
      assert.equal(state.reportWrites, 1);
      assert.deepEqual(failures, []);
      return;
    }
    if (feedOptionsSmoke) {
      const card = page.getByTestId(`feed-listing-${productId}`);
      const more = card.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
      const view = card.getByRole("button", { name: "View listing details", exact: true });
      const report = card.getByRole("button", { name: "Report listing", exact: true });
      const isFocused = (locator) => locator.evaluate((node) => node === document.activeElement);
      await page.goto(origin);
      assert.equal(await more.getAttribute("aria-expanded"), "false");
      await more.focus();
      await page.keyboard.press("Enter");
      await view.waitFor();
      assert.equal(await more.getAttribute("aria-expanded"), "true");
      assert.ok(await more.evaluate((node) =>
        document.getElementById(node.getAttribute("aria-controls"))?.textContent.includes("View listing details")));
      const bounds = await more.boundingBox();
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
      assert.equal(await report.count(), 0, "guests cannot report");
      await page.keyboard.press("Tab");
      assert.equal(await isFocused(view), true);
      await page.keyboard.press("Escape");
      await view.waitFor({ state: "hidden" });
      assert.equal(await isFocused(more), true);
      assert.equal(await more.getAttribute("aria-expanded"), "false");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.goBack();
      await more.waitFor();
      await page.waitForFunction((id) => document.activeElement?.id === id, await more.getAttribute("id"));
      assert.equal(await isFocused(more), true);
      assert.equal(await more.getAttribute("aria-expanded"), "false");

      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await more.focus();
      await page.keyboard.press("Enter");
      await report.waitFor();
      await page.keyboard.press("Tab");
      assert.equal(await isFocused(card.getByRole("button", { name: "View listing details", exact: true })), true);
      await page.keyboard.press("Tab");
      assert.equal(await isFocused(card.getByRole("button", { name: /^Open external product page on / })), true);
      assert.equal(state.shopClicks, 0, "focusing the source does not open it");
      await page.keyboard.press("Tab");
      assert.equal(await isFocused(report), true);
      await page.keyboard.press("Enter");
      const cancel = page.getByRole("button", { name: "Cancel", exact: true });
      await cancel.focus();
      await page.keyboard.press("Enter");
      await cancel.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("More options for "));
      assert.equal(await isFocused(more), true);
      assert.equal(await more.getAttribute("aria-expanded"), "false");
      assert.equal(state.reportAttempts, 0, "opening or canceling the report never submits it");
      assert.deepEqual(failures, []);
      return;
    }
    if (discoveryPresentation) {
      if (photoLedNoLegacyPrice) state.firstListingPrice = "198.45";
      await page.setViewportSize({ width: 320, height: 580 });
      await page.goto(origin + "/");
      const card = page.getByTestId(`feed-listing-${productId}`);
      const detail = card.getByRole("button", { name: `View ${fixtureTitle}`, exact: true });
      const website = card.getByRole("button", { name: /^Open external product page on / });
      const vertical = async (element) => {
        await element.waitFor();
        const box = await element.boundingBox();
        assert.ok(box);
        return box.y;
      };
      await detail.waitFor();
      assert.equal(await website.count(), 0, "the photo card does not display a retailer CTA by default");
      if (photoLedNoLegacyPrice) {
        assert.equal(await card.getByText("$198.45", { exact: true }).count(), 0);
        assert.equal(await detail.getAttribute("aria-describedby"), null);
      }
      const options = card.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
      await options.press("Enter");
      await website.getByText("Where to find it", { exact: true }).waitFor();
      assert.equal(await card.getByRole("button", { name: /^(Shop|Buy|Checkout)/ }).count(), 0);
      await website.press("Escape");
      assert.equal(await options.getAttribute("aria-expanded"), "false");
      assert.equal(await options.evaluate((node) => node === document.activeElement), true);
      await detail.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      const save = page.getByRole("button", { name: "Save product", exact: true });
      const outbound = page.getByRole("button", { name: "Open Link", exact: true });
      assert.ok(await vertical(outbound) > await vertical(save),
        "detail reactions should appear before the optional external link");
      if (photoLedNoLegacyPrice) {
        assert.equal(await page.getByTestId("listing-main-price").count(), 0);
        assert.equal(await page.getByText("$198.45", { exact: true }).count(), 0);
      }
      const [popup] = await Promise.all([page.waitForEvent("popup"), outbound.press("Enter")]);
      try {
        await popup.waitForURL(origin + storePath);
        await popup.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
      } finally {
        await popup.close();
      }
      if (photoLedNoLegacyPrice) {
        const gridImage = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
        const assertNotPriceLed = async (name) => {
          await gridImage.waitFor();
          assert.equal(await page.getByRole("button", { name: new RegExp(name) }).count(), 0);
          assert.equal(await page.getByText("$198.45", { exact: true }).count(), 0);
        };
        await page.goto(origin + "/search");
        const search = page.getByRole("textbox", { name: "Search photos, creators, categories, and brands", exact: true });
        await search.fill(fixtureTitle);
        await page.getByRole("button", { name: "Filter results to photos", exact: true }).press("Enter");
        await assertNotPriceLed("^Sort photo results");
        await page.goto(origin + "/category/accessories");
        await assertNotPriceLed("^Sort category listings");
        await page.goto(origin + "/brand/" + encodeURIComponent(sellerName));
        await assertNotPriceLed("^Sort brand listings");
        await page.goto(origin + "/seller/" + sellerId);
        await assertNotPriceLed("^Sort creator posts");
        await page.goto(origin + "/" + productId);
        await save.waitFor();
        assert.equal(state.firstListingPrice, "198.45", "displaying a photo never rewrites stored legacy prices");
      }
      state.firstListingUrl = "mailto:fixture@example.invalid";
      state.firstListingPrice = " ";
      await page.reload();
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      await save.waitFor();
      assert.equal(await page.getByTestId("listing-main-price").count(), 0);
      assert.equal(await outbound.count(), 0);
      assert.equal(await page.getByRole("button", { name: "No Link", exact: true }).count(), 0,
        "a post without a link should not show a broken-looking button");
      await page.goto(origin + "/");
      await detail.waitFor();
      assert.equal(await website.count(), 0);
      assert.equal(await card.getByText("Price not listed", { exact: true }).count(), 0);
      assert.equal(await detail.getAttribute("aria-describedby"), null);
      assert.equal(state.shopClicks, 0, "guest browsing should not create signed-in metrics");
      if (photoLedNoLegacyPrice) {
        state.firstListingPrice = "198.45";
        state.saved = true;
        await signInFromProfile();
        await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        assert.equal(await page.getByText("$198.45", { exact: true }).count(), 0);
        assert.equal(await page.getByRole("button", { name: /^Sort Saved/ }).count(), 0);
      }
      assert.deepEqual(failures, []);
      return;
    }
    if (sourceSessionSmoke) {
      await page.addInitScript(({ path }) => {
        const nativeOpen = window.open;
        window.fixtureFailSource = true;
        window.fixtureSourceAttempts = 0;
        window.open = function (url, ...args) {
          const destination = new URL(String(url), window.location.href);
          if (destination.origin === window.location.origin && destination.pathname === path) {
            window.fixtureSourceAttempts++;
            if (window.fixtureFailSource) throw new Error("Synthetic link failure");
          }
          return nativeOpen.call(window, url, ...args);
        };
      }, { path: storePath.split("?")[0] });
      await signInFromProfile();
      const listing = origin + "/" + productId;
      await page.goto(listing);
      const store = page.getByRole("button", { name: "Open Link", exact: true });
      const report = page.getByRole("button", { name: "Report", exact: true });
      const failure = page.getByRole("alert").filter({ hasText: "Couldn’t open the store link. Try again." });
      const opened = () => context.waitForEvent("page");
      const attempt = () => page.waitForResponse((res) => res.url() === origin + "/rest/v1/user_events" &&
        res.request().method() === "POST" && res.request().postDataJSON()?.event_type === "shop_click");
      await report.waitFor();
      const check = page.getByRole("button", { name: "Check optional source link", exact: true });
      const cue = visibleText("Source link refreshed. The external site wasn’t opened.");
      await check.and(page.locator(':not([aria-disabled="true"])')).press("Enter");
      await cue.waitFor();
      const [recorded] = await Promise.all([attempt(), store.press("Enter")]);
      assert.equal(recorded.status(), 201);
      await failure.waitFor();
      await page.evaluate(() => {
        window.fixturePhotoDocument = true;
        window.fixtureCopyCalls = [];
        Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
        Object.defineProperty(navigator, "clipboard", { value: { writeText: (value) => {
          window.fixtureCopyCalls.push(value);
          if (window.fixtureCopyCalls.length > 1) return Promise.resolve();
          return new Promise((_, reject) => {
            window.fixtureFailOldCopy = () => reject(new Error("Synthetic old clipboard outcome"));
          });
        } }, configurable: true });
      });
      const shareSource = page.getByRole("button", { name: "Share store link", exact: true });
      await shareSource.press("Enter");
      await visibleText("Sharing…").waitFor();

      // Change auth from a second app tab, keeping the listing component and
      // optional external destination in the first tab intact.
      const auth = await context.newPage();
      try {
        await auth.goto(origin + "/profile");
        await auth.getByRole("button", { name: "Sign Out", exact: true }).press("Enter");
        await auth.getByText("You’re not signed in.", { exact: true }).waitFor();
        await report.waitFor({ state: "hidden" });
        await store.waitFor();
        assert.equal(await failure.count(), 0, "the guest must not inherit the prior viewer’s error");
        await check.and(page.locator(':not([aria-disabled="true"])')).waitFor();
        assert.equal(await cue.count(), 0, "a guest does not inherit the old viewer’s check result");
        assert.equal(await shareSource.isEnabled(), true, "a prior session’s copy may not disable guest controls");
        await page.evaluate(() => { window.fixtureFailSource = false; });
        const [guestPopup] = await Promise.all([opened(), store.press("Enter")]);
        try {
          await guestPopup.waitForURL(origin + storePath);
          await guestPopup.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
        } finally {
          await guestPopup.close();
        }
        assert.equal(state.shopClicks, 1, "the guest destination open does not create an attributed attempt");

        await auth.getByRole("button", { name: "Sign In", exact: true }).press("Enter");
        await auth.waitForURL((url) => url.pathname === "/sign-in");
        await auth.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await auth.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await auth.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
        await auth.waitForURL(origin + "/profile");
        await report.waitFor();
        assert.equal(await failure.count(), 0, "the prior session's error must not come back after signing in");
        await check.and(page.locator(':not([aria-disabled="true"])')).waitFor();
        assert.equal(await cue.count(), 0, "the same account signing in again does not restore an old check result");
        await shareSource.press("Enter");
        const copied = visibleText("Store link copied.");
        await copied.waitFor();
        await page.evaluate(async () => {
          window.fixtureFailOldCopy();
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        assert.equal(await copied.count(), 1, "an old failed copy must not replace this viewer’s successful result");
        assert.equal(await page.getByRole("textbox", { name: "Store link to copy", exact: true }).count(), 0);
        assert.deepEqual(await page.evaluate(() => window.fixtureCopyCalls), [origin + storePath, origin + storePath]);
        assert.equal(page.url(), listing);
        assert.equal(await page.evaluate(() => window.fixturePhotoDocument), true);
        const [freshPopup, freshAttempt] = await Promise.all([opened(), attempt(), store.press("Enter")]);
        try {
          await freshPopup.waitForURL(origin + storePath);
          await freshPopup.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
          assert.equal(freshAttempt.status(), 201);
        } finally {
          await freshPopup.close();
        }
        assert.equal(await page.evaluate(() => window.fixtureSourceAttempts), 3);
        assert.equal(state.shopClicks, 2, "both signed-in presses are attempts, not confirmed merchant visits");
        assert.equal(state.saveWrites + state.followWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        await auth.close();
      }
      return;
    }
    if (storeRetrySmoke) {
      await page.addInitScript(({ path }) => {
        const nativeOpen = window.open;
        let failNext = true;
        window.fixtureStoreOpenAttempts = 0;
        window.open = function (url, ...args) {
          const destination = new URL(String(url), window.location.href);
          if (destination.origin === window.location.origin && destination.pathname === path) {
            window.fixtureStoreOpenAttempts++;
            if (failNext) {
              failNext = false;
              throw new Error("Synthetic store-opening failure");
            }
          }
          return nativeOpen.call(window, url, ...args);
        };
      }, { path: storePath.split("?")[0] });
      const failure = page.getByRole("alert").filter({ hasText: "Couldn’t open the store link. Try again." });
      const clickAttempt = () => page.waitForResponse((res) => res.url() === origin + "/rest/v1/user_events" &&
        res.request().method() === "POST" && res.request().postDataJSON()?.event_type === "shop_click");
      const tryAgain = async (button) => {
        const before = state.shopClicks;
        if (outboundIntentSmoke) {
          const [attempt] = await Promise.all([clickAttempt(), button.click()]);
          assert.equal(attempt.status(), 201);
        } else await button.click();
        await failure.waitFor();
        const pendingClick = outboundIntentSmoke ? clickAttempt() : Promise.resolve(null);
        const [popup, successfulIntent] = await Promise.all([context.waitForEvent("page"), pendingClick, button.dblclick()]);
        if (successfulIntent) assert.equal(successfulIntent.status(), 201);
        await popup.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
        assert.equal(popup.url(), origin + storePath);
        await popup.close();
        await failure.waitFor({ state: "hidden" });
        assert.equal(await page.evaluate(() => window.fixtureStoreOpenAttempts), 2,
          "a failed attempt can retry immediately, but a double click only opens one store tab");
        if (outboundIntentSmoke) assert.equal(state.shopClicks - before, 2,
          "one failed handoff and one successful handoff are two attempts, not two visits");
      };
      if (outboundIntentSmoke) await signInFromProfile();
      await page.goto(origin);
      const card = page.getByTestId(`feed-listing-${productId}`);
      const expectedHost = new URL(origin).host;
      const feedStore = card.getByRole("button", { name: `Open external product page on ${expectedHost}`, exact: true });
      const options = card.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
      await options.waitFor();
      assert.equal(await feedStore.count(), 0);
      await options.press("Enter");
      await feedStore.getByText(expectedHost, { exact: true }).waitFor();
      await feedStore.getByText("Where to find it", { exact: true }).waitFor();
      assert.equal(state.shopClicks, 0, "opening the card menu never triggers a retailer action");
      assert.equal(await card.getByText("Shop now", { exact: true }).count(), 0);
      assert.equal(await card.getByRole("button", { name: /^Open external product page on / }).count(), 1);
      assert.equal(await card.getByRole("link", { name: /^View on / }).count(), 0);
      await tryAgain(feedStore);
      const listingUrl = origin + "/" + productId;
      await page.goto(listingUrl);
      const store = page.getByRole("button", { name: "Open Link", exact: true });
      const share = page.getByRole("button", { name: "Share store link", exact: true });
      const destination = `External site: ${new URL(origin).host}`;
      await visibleText(destination).waitFor();
      for (const button of [store, share]) {
        assert.equal(await button.evaluate((node) =>
          document.getElementById(node.getAttribute("aria-describedby") ?? "")?.textContent), destination);
      }
      await tryAgain(store);
      assert.equal(state.shopClicks, outboundIntentSmoke ? 4 : 0);
      state.firstListingUrl = "mailto:fixture@example.invalid";
      await page.reload();
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await store.count(), 0);
      assert.equal(await page.getByRole("button", { name: "No Link", exact: true }).count(), 0);
      assert.equal(await share.count(), 0);
      assert.equal(await page.getByText(/^External site:/).count(), 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (reactionReadGuardSmoke) {
      state.liked = true;
      state.saved = true;
      state.failSavedReads = true;
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const detail = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
      const card = page.getByTestId(`feed-listing-${productId}`);
      const retry = page.getByRole("button", { name: "Retry saves", exact: true });
      await retry.waitFor();
      await card.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
      assert.equal(await card.getByRole("button", { name: "Save status unavailable", exact: true }).isDisabled(), true);
      await detail.click();
      await page.waitForURL(origin + "/" + productId);
      await retry.waitFor();
      assert.equal(await page.getByRole("button", { name: "Save status unavailable", exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "Unlike product", exact: true }).isEnabled(), true);
      state.failSavedReads = false;
      const catalogReads = state.catalogReads;
      const likeReads = state.likeReads;
      const savedReads = state.savedReads;
      await retry.click();
      await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
      assert.equal(state.catalogReads, catalogReads);
      assert.equal(state.likeReads, likeReads, "retrying Saved must not reread confirmed Likes");
      assert.equal(state.savedReads, savedReads + 1);

      state.failLikesReads = true;
      const likeRead = (url) => url.pathname === "/rest/v1/product_likes";
      let releaseRead;
      const resumeLikeRead = new Promise((resolve) => { releaseRead = resolve; });
      const holdRead = async (route) => {
        if (route.request().method() === "GET") await resumeLikeRead;
        await route.fallback();
      };
      await page.route(likeRead, holdRead);
      try {
        await page.reload();
        const saved = page.getByRole("button", { name: "Remove saved product", exact: true });
        await saved.waitFor();
        assert.equal(await saved.isEnabled(), true, "a slow Likes read must not hold back confirmed Saved state");
        assert.equal(await page.getByRole("button", { name: "Like status unavailable", exact: true }).isDisabled(), true);
      } finally {
        releaseRead();
        await page.unroute(likeRead, holdRead);
      }
      const retryLikes = page.getByRole("button", { name: "Retry likes", exact: true });
      await retryLikes.waitFor();
      state.failLikesReads = false;
      const savedReadsAfterReload = state.savedReads;
      const likeReadsAfterReload = state.likeReads;
      await retryLikes.click();
      await page.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
      assert.equal(state.savedReads, savedReadsAfterReload, "retrying Likes must not reread confirmed Saved");
      assert.equal(state.likeReads, likeReadsAfterReload + 1);

      state.failLikesReads = true;
      state.failSavedReads = true;
      await page.reload();
      const retryBoth = page.getByRole("button", { name: "Retry likes and saves", exact: true });
      await retryBoth.waitFor();
      assert.equal(await page.getByRole("button", { name: "Like status unavailable", exact: true }).isDisabled(), true);
      assert.equal(await page.getByRole("button", { name: "Save status unavailable", exact: true }).isDisabled(), true);
      const beforeBoth = { like: state.likeReads, save: state.savedReads };
      state.failLikesReads = false;
      state.failSavedReads = false;
      await retryBoth.click();
      await page.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
      await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
      assert.equal(state.likeReads, beforeBoth.like + 1);
      assert.equal(state.savedReads, beforeBoth.save + 1);
      assert.equal(state.likeAttempts, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (savedReadDeadlineSmoke) {
      state.liked = true;
      state.saved = true;
      let stalled = true;
      let heldReads = 0;
      let releasedRead;
      const blocked = new Promise((release) => { releasedRead = release; });
      const savedRead = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
      const holdSaved = async (route) => {
        if (!stalled || route.request().method() !== "GET") return route.fallback();
        heldReads++;
        await blocked;
        return route.fulfill({ status: 200, json: [] }).catch(() => {});
      };
      await page.route(savedRead, holdSaved);
      try {
        await page.goto(origin + "/sign-in");
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/");
        const feedCard = page.getByTestId("feed-listing-" + productId);
        await feedCard.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await page.waitForURL(origin + "/profile");
        const error = page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." });
        const retry = page.getByRole("button", { name: "Retry Saved", exact: true });
        await error.waitFor({ timeout: 10_000 });
        assert.ok(heldReads > 0);
        assert.equal(await visibleText("No saved photos yet").count(), 0);
        assert.equal(await page.getByLabel("0 saved photos", { exact: true }).count(), 0);
        const before = [state.catalogReads, state.likeReads, state.savedReads];
        stalled = false;
        await retry.press("Enter");
        const saved = page.getByRole("button", { name: "Open " + fixtureTitle, exact: true });
        await saved.waitFor();
        assert.deepEqual([state.catalogReads, state.likeReads, state.savedReads],
          [before[0], before[1], before[2] + 1]);
        releasedRead();
        await saved.press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
        await page.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
        assert.equal(state.saveWrites + state.likeAttempts + state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        releasedRead();
        await page.unroute(savedRead, holdSaved);
      }
      return;
    }

    if (savedReadRetrySmoke) {
      state.saved = true;
      state.failSavedReads = true;
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tab", { name: /Profile$/ }).click();
      await page.waitForURL(origin + "/profile");
      const error = page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." });
      await error.waitFor();
      assert.equal(await visibleText("No saved photos yet").count(), 0);
      assert.equal(await page.getByLabel("0 saved photos", { exact: true }).count(), 0);
      const readsBeforeRetry = state.catalogReads;
      const likesBeforeRetry = state.likeReads;
      const retrySaved = page.getByRole("button", { name: "Retry Saved", exact: true });
      let releaseSaved;
      const blockedReply = new Promise((resolve) => { releaseSaved = resolve; });
      const savedRead = (url) => url.pathname === "/rest/v1/product_saves";
      const holdSaved = async (route) => {
        if (route.request().method() === "GET") await blockedReply;
        await route.fallback();
      };
      await page.route(savedRead, holdSaved);
      try {
        await retrySaved.press("Enter");
        await visibleText("Checking saved photos…").waitFor();
        assert.equal(await retrySaved.getAttribute("aria-busy"), "true");
        assert.equal(await retrySaved.evaluate((button) => button === document.activeElement), true);
      } finally {
        releaseSaved();
        await page.unroute(savedRead, holdSaved);
      }
      await error.waitFor();
      assert.equal(await retrySaved.evaluate((button) => button === document.activeElement), true);
      state.failSavedReads = false;
      state.failLikesReads = true;
      await retrySaved.press("Enter");
      const saved = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await saved.waitFor();
      await error.waitFor({ state: "hidden" });
      assert.equal(state.catalogReads, readsBeforeRetry, "Saved retry does not reload the catalog");
      assert.equal(state.likeReads, likesBeforeRetry, "Saved retry does not request or wait on Likes");
      assert.equal(state.saveWrites, 0);

      const filter = page.getByPlaceholder("Search Saved", { exact: true });
      assert.equal(await filter.evaluate((field) => field === document.activeElement), true);
      await filter.fill("Trail");
      await saved.waitFor();
      await filter.fill("No matching product");
      await visibleText("No matches in Saved").waitFor();

      state.saved = false;
      state.failSavedReads = true;
      await page.reload();
      await error.waitFor();
      state.failSavedReads = false;
      await retrySaved.press("Enter");
      await visibleText("No saved photos yet").waitFor();
      const heading = page.getByRole("heading", { name: "Saved", exact: true });
      assert.equal(await heading.evaluate((target) => target === document.activeElement), true);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (savedRecoverySmoke) {
      state.failCatalog = true;
      state.saved = true;
      await signInFromProfile();
      const savedError = page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." });
      await savedError.waitFor();
      assert.equal(await visibleText("No saved photos yet").count(), 0);
      state.failCatalog = false;
      await page.getByRole("button", { name: "Retry Saved", exact: true }).press("Enter");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await savedError.waitFor({ state: "hidden" });
      const searchSaved = page.getByPlaceholder("Search Saved", { exact: true });
      assert.equal(await searchSaved.evaluate((field) => field === document.activeElement), true);
      assert.equal(state.saveWrites, 0);
      assert.ok(state.saved);
      assert.deepEqual(failures, []);
      return;
    }
    if (searchFilterEscape) {
      state.singleListingDiscovery = true;
      await page.goto(origin + "/search");
      const input = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await input.fill(fixtureTitle);
      const onlyBrands = page.getByRole("button", { name: "Filter results to brands", exact: true });
      const allTypes = page.getByRole("button", { name: "All result types", exact: true });
      await onlyBrands.press("Enter");
      await visibleText(`No brands match “${fixtureTitle.toLowerCase()}”`).waitFor();
      const open = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await open.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Show all results", exact: true }).press("Enter");
      await open.waitFor();
      assert.equal(await input.inputValue(), fixtureTitle);
      assert.equal(await allTypes.getAttribute("aria-pressed"), "true");
      assert.equal(await allTypes.evaluate((node) => document.activeElement === node), true,
        "widening an empty filter must not drop focus onto the page body");

      await open.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/search");
      await open.waitFor();
      assert.equal(await input.inputValue(), fixtureTitle);
      await page.waitForFunction((id) => document.activeElement?.id === id, await open.getAttribute("id"));
      assert.deepEqual(failures, []);
      return;
    }

    if (sparseBrandJourney) {
      state.singleListingDiscovery = true;
      state.firstListingPrice = " ";
      state.firstListingBrand = null;
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");

      const browse = page.getByRole("button", { name: "Browse all photos", exact: true });
      state.emptyCatalog = true;
      await page.goto(origin + retiredBrandPath);
      await visibleText("No posts from this brand").waitFor();
      assert.equal(await browse.count(), 0, "an entirely empty catalog should not send shoppers to a second empty page");
      await visibleText("Photos will appear here when someone shares a post.").waitFor();

      // A stale link must not look empty until the catalog has actually loaded.
      state.emptyCatalog = false;
      state.failCatalog = true;
      await page.reload();
      const retry = page.getByRole("button", { name: "Retry products", exact: true });
      await retry.waitFor();
      assert.equal(await browse.count(), 0);
      assert.equal(await visibleText("No posts from this brand").count(), 0);
      state.failCatalog = false;
      await retry.press("Enter");
      await visibleText("No posts from this brand").waitFor();
      await browse.waitFor({ timeout: 5000 });
      const bounds = await browse.boundingBox();
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44);
      await browse.press("Enter");
      await page.waitForURL(origin + "/category/all");
      const row = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await row.waitFor();
      assert.equal(await page.getByRole("button", { name: /^Open Fixture/ }).count(), 1);
      assert.equal(await page.getByRole("button", { name: /Sort category listings/ }).count(), 0);
      assert.equal(await row.getByText("Price not listed", { exact: true }).count(), 0,
        "a photo with no price can stand alone without a commerce placeholder");
      assert.equal(await row.getAttribute("aria-describedby"), null);
      assert.equal(await row.getByText("PENCHANT", { exact: true }).count(), 0,
        "the photo-first category must not invent a brand");
      await page.getByRole("button", { name: "Back from category", exact: true }).click();
      await page.waitForURL(origin + retiredBrandPath);
      await page.waitForFunction((id) => document.activeElement?.id === id, await browse.getAttribute("id"));
      await browse.press("Enter");
      await page.waitForURL(origin + "/category/all");
      await row.press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await page.getByTestId("listing-main-price").count(), 0);
      assert.equal(state.saveWrites, 0, "navigation alone must not save");
      await page.getByRole("button", { name: "Save product", exact: true }).click();
      await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
      await page.goto(origin + "/profile");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      assert.equal(state.saveWrites, 1);
      assert.equal(state.signIns, 1);
      assert.deepEqual(failures, []);
      return;
    }

    if (browseRecoverySmoke) {
      state.failCatalog = true;
      await page.goto(origin + "/categories");
      const countError = page.getByRole("alert").filter({ hasText: "Couldn’t load category counts." });
      await countError.waitFor();
      const categoryFilter = page.getByPlaceholder("Search categories & departments...", { exact: true });
      await categoryFilter.fill("Accessories");
      const accessories = page.getByRole("button", { name: "Browse Accessories category", exact: true });
      await accessories.waitFor();
      await accessories.getByText("DISCOVER", { exact: true }).waitFor();
      assert.equal(await accessories.getByText(/^[0-9]+ items?$/).count(), 0, "unknown counts must not look like totals");
      const retryCounts = page.getByRole("button", { name: "Retry category counts", exact: true });
      const retryBox = await retryCounts.boundingBox();
      assert.ok(retryBox && retryBox.height >= 44);
      const failedAttempt = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/rest/v1/products" && response.status() === 503);
      await retryCounts.press("Enter");
      await failedAttempt;
      await countError.waitFor();
      assert.equal(await retryCounts.evaluate((button) => button === document.activeElement), true);
      assert.equal(await accessories.getByText(/^[0-9]+ items?$/).count(), 0);
      state.failCatalog = false;
      await retryCounts.press("Enter");
      await accessories.getByText(/^[1-9][0-9]* items?$/).waitFor();
      await countError.waitFor({ state: "hidden" });
      assert.equal(await categoryFilter.inputValue(), "Accessories");
      await page.waitForFunction(() => document.activeElement?.getAttribute("placeholder") === "Search categories & departments...");

      const recover = async (path, mayFilter) => {
        state.failCatalog = true;
        await page.goto(origin + path);
        const alert = page.getByRole("alert").filter({ hasText: "Couldn’t load products right now." });
        await alert.waitFor();
        assert.equal(await page.getByRole("button", { name: /^Open / }).count(), 0);
        assert.equal(await visibleText("No posts from this brand").count(), 0);
        const categorySearch = page.getByPlaceholder("Search in Accessories...", { exact: true });
        if (mayFilter) await categorySearch.fill("Trail Pack");
        const retry = page.getByRole("button", { name: "Retry products", exact: true });
        let release;
        const gate = new Promise((resolve) => { release = resolve; });
        state.beforeCatalogReply = () => gate;
        try {
          await retry.press("Enter");
          await visibleText("Checking photos…").waitFor();
          assert.equal(await retry.getAttribute("aria-busy"), "true");
          assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
        } finally {
          delete state.beforeCatalogReply;
          release();
        }
        await alert.waitFor();
        assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
        state.failCatalog = false;
        await retry.press("Enter");
        await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
        await retry.waitFor({ state: "hidden" });
        assert.equal(page.url(), origin + path);
        const focusTarget = mayFilter ? categorySearch : page.getByRole("button", { name: "Back from brand", exact: true });
        assert.equal(await focusTarget.evaluate((node) => node === document.activeElement), true);
        if (mayFilter) assert.equal(await categorySearch.inputValue(), "Trail Pack");
      };
      await recover("/category/accessories", true);
      await recover("/brand/" + encodeURIComponent(sellerName), false);
      assert.deepEqual(failures, []);
      return;
    }
    if (followingRefreshSmoke) {
      state.followingSeller = true;
      await page.goto(origin);
      const following = page.getByRole("tab", { name: "Following feed", exact: true });
      const reload = page.getByRole("button", { name: "Refresh Following posts", exact: true });
      const card = page.getByTestId(`feed-listing-${productId}`);
      const other = page.getByTestId(`feed-listing-${otherProductId}`);
      const newestId = "00000000-0000-4000-8000-000000000097";
      const newCard = page.getByTestId(`feed-listing-${newestId}`);
      await following.press("Enter");
      assert.equal(await reload.count(), 0, "guest Following does not surface a signed-in action");
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      await card.waitFor();
      assert.equal(await reload.count(), 0, "refresh action is only on Following");
      await following.press("Enter");
      await card.waitFor();
      await reload.waitFor();
      const box = await reload.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44);
      assert.equal(await newCard.count(), 0);
      const catalog = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      let next = "fail";
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      let cardCatalogReads = 0;
      await page.route(catalog, async (route) => {
        if (route.request().method() !== "GET" || !new URL(route.request().url()).searchParams.get("order")?.startsWith("created_at")) return route.fallback();
        cardCatalogReads++;
        if (next === "fail") {
          await gate;
          return route.fulfill({ status: 503, json: { code: "fixture_unavailable", message: "Synthetic catalog interruption" } });
        }
        const base = await route.fetch({ maxRedirects: 0 });
        const rows = await base.json();
        const prior = rows.find(({ id }) => id === productId);
        assert.ok(prior);
        return route.fulfill({ response: base, json: [{ ...prior, id: newestId,
          title: "Fixture Workshop Shelf", created_at: "2026-12-20T05:50:00.000Z", url: null, price: null }, ...rows] });
      });
      await reload.focus();
      try {
        await reload.evaluate((button) => { button.click(); button.click(); });
        await page.waitForFunction(() => document.activeElement?.getAttribute("aria-busy") === "true");
      } finally {
        release();
      }
      await page.getByRole("alert").filter({ hasText: "Unable to load feed" }).waitFor();
      assert.equal(await card.count(), 0, "catalog failure must not masquerade as current results");
      assert.equal(cardCatalogReads, 1, "double activation must share one in-flight read");
      assert.equal(await reload.evaluate((control) => control === document.activeElement), true);
      next = "recover";
      await reload.press("Enter");
      await newCard.waitFor();
      await card.waitFor();
      assert.ok((await newCard.boundingBox()).y < (await card.boundingBox()).y);
      assert.equal(await other.count(), 0);
      assert.equal(await reload.evaluate((control) => control === document.activeElement), true);
      assert.equal(await following.getAttribute("aria-selected"), "true");
      assert.equal(cardCatalogReads, 2);
      assert.equal(state.followWrites, 0);
      assert.equal(state.unfollowWrites, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (followingReadDeadline) {
      if (followingTouchLedger) await page.setViewportSize({ width: 320, height: 480 });
      state.saved = true;
      state.followingSeller = true;
      let held = true;
      let requested = 0;
      let release;
      const oldResponse = new Promise((resolve) => { release = resolve; });
      const followingRead = (url) => url.origin === origin && url.pathname === "/rest/v1/user_follows";
      const stall = async (route) => {
        if (!held || route.request().method() !== "GET") return route.fallback();
        requested++;
        await oldResponse;
        return route.fulfill({ status: 200, json: [] }).catch(() => {});
      };
      await page.route(followingRead, stall);
      try {
        await page.goto(origin + "/sign-in");
        await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
        await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await page.waitForURL(origin + "/");
        const card = page.getByTestId("feed-listing-" + productId);
        const unrelated = page.getByTestId("feed-listing-" + otherProductId);
        await card.waitFor();
        await page.getByRole("tab", { name: /Profile$/ }).click();
        await page.waitForURL(origin + "/profile");
        await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        await page.getByRole("tab", { name: /Feed$/ }).click();
        await page.waitForURL(origin + "/");
        const following = page.getByRole("tab", { name: "Following feed", exact: true });
        if (followingTouchLedger) await following.tap();
        else await following.press("Enter");
        const error = page.getByRole("alert").filter({ hasText: "Couldn’t load Following" });
        await error.waitFor({ timeout: 10_000 });
        assert.ok(requested > 0);
        assert.equal(await card.count(), 0);
        assert.equal(await unrelated.count(), 0);
        if (followingPrivateLedger) {
          await reportFollowingReadProblem(page, { origin, viewerId: commerceCreatorId, touch: followingTouchLedger });
          assert.equal(await following.getAttribute("aria-selected"), "true");
          assert.equal(await card.count(), 0);
          assert.equal(state.followAttempts + state.unfollowWrites + state.saveWrites, 0);
        }
        const before = [state.catalogReads, state.savedReads, state.followReads];
        held = false;
        const retry = page.getByRole("button", { name: "Retry Following", exact: true });
        if (followingTouchLedger) await retry.tap();
        else await retry.press("Enter");
        await card.waitFor();
        if (!followingTouchLedger) await following.and(page.locator(":focus")).waitFor();
        else assert.equal(await following.getAttribute("aria-selected"), "true");
        assert.deepEqual([state.catalogReads, state.savedReads, state.followReads],
          [before[0], before[1], before[2] + 1]);
        release();
        await card.getByRole("button", { name: "View details for " + fixtureTitle, exact: true }).press("Enter");
        await page.waitForURL(origin + "/" + productId);
        await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
        await page.waitForURL(origin + "/");
        await card.waitFor();
        assert.equal(await unrelated.count(), 0);
        assert.equal(state.followAttempts + state.unfollowWrites + state.saveWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(followingRead, stall);
      }
      return;
    }
    if (followingRecoverySmoke) {
      state.followingSeller = true;
      state.failFollowReads = true;
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");
      const following = page.getByRole("tab", { name: "Following feed", exact: true });
      const failed = page.getByRole("alert").filter({ hasText: "Couldn’t load Following" });
      const card = page.getByTestId(`feed-listing-${productId}`);
      const other = page.getByTestId(`feed-listing-${otherProductId}`);
      await card.waitFor();
      await following.click();
      await failed.waitFor();
      assert.equal(await card.count(), 0, "an outage must not show a stale following list");
      await page.getByRole("button", { name: "Browse For You", exact: true }).click();
      await card.waitFor();
      await following.click();
      await failed.waitFor();

      const catalogReads = state.catalogReads;
      const earlierFollowReads = state.followReads;
      const retry = page.getByRole("button", { name: "Retry Following", exact: true });
      const followRead = (url) => url.origin === origin && url.pathname === "/rest/v1/user_follows";
      let releaseFollowRead;
      const followGate = new Promise((resolve) => { releaseFollowRead = resolve; });
      let retryRequests = 0;
      const gateFollowRead = async (route) => {
        retryRequests++;
        await followGate;
        await route.fallback();
      };
      await page.route(followRead, gateFollowRead);
      try {
        await retry.focus();
        await retry.evaluate((button) => { button.click(); button.click(); });
        await visibleText("Checking Following…").waitFor();
        assert.equal(await retry.getAttribute("aria-busy"), "true");
        assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      } finally {
        releaseFollowRead();
        await page.unroute(followRead, gateFollowRead);
      }
      await failed.waitFor();
      assert.equal(await retry.evaluate((button) => button === document.activeElement), true);
      assert.equal(retryRequests, 1, "two rapid presses make one read");
      state.failFollowReads = false;
      await retry.press("Enter");
      await card.waitFor();
      assert.equal(await other.count(), 0, "Following must not insert a recommendation from another seller");
      assert.equal(await following.evaluate((control) => control === document.activeElement), true);
      assert.equal(state.followReads, earlierFollowReads + 2);
      assert.equal(state.catalogReads, catalogReads, "Following retry should refresh follows only");
      await card.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true }).click();
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/");
      assert.equal(await following.getAttribute("aria-selected"), "true");
      await card.waitFor();
      assert.equal(state.followAttempts, 0);
      assert.equal(state.unfollowWrites, 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (followingDiscoverySmoke) {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(origin);
      const tabs = page.getByRole("tablist", { name: "Feed views", exact: true });
      const forYou = tabs.getByRole("tab", { name: "For You feed", exact: true });
      const following = tabs.getByRole("tab", { name: "Following feed", exact: true });
      const findSellers = page.getByRole("button", { name: "Find creators", exact: true });
      for (const control of [forYou, following, page.getByRole("button", { name: "Explore categories", exact: true })]) {
        await control.waitFor();
        const box = await control.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
      }
      assert.equal(await forYou.getAttribute("aria-selected"), "true");
      assert.equal(await following.getAttribute("aria-selected"), "false");
      assert.equal(await following.getAttribute("tabindex"), "-1");
      assert.equal(await page.getByRole("tabpanel", { name: "For You feed", exact: true }).getAttribute("id"),
        await forYou.getAttribute("aria-controls"));
      await forYou.focus();
      await forYou.press("ArrowRight");
      assert.equal(await following.evaluate((tab) => document.activeElement === tab), true);
      assert.equal(await following.getAttribute("aria-selected"), "true");
      assert.equal(await forYou.getAttribute("tabindex"), "-1");
      await page.getByRole("tabpanel", { name: "Following feed", exact: true }).waitFor();
      await following.press("Home");
      assert.equal(await forYou.evaluate((tab) => document.activeElement === tab), true);
      await forYou.press("End");
      assert.equal(await following.evaluate((tab) => document.activeElement === tab), true);
      await following.press("ArrowLeft");
      assert.equal(await forYou.evaluate((tab) => document.activeElement === tab), true);
      await forYou.press("ArrowRight");
      await visibleText("Sign in to see Following").waitFor();
      assert.equal(await findSellers.count(), 0);
      const browseCatalog = page.getByRole("button", { name: "Browse all posts from Following", exact: true });
      await browseCatalog.scrollIntoViewIfNeeded();
      const browseCatalogBox = await browseCatalog.boundingBox();
      const browseCatalogId = await browseCatalog.getAttribute("id");
      assert.ok(browseCatalogBox && browseCatalogBox.width >= 44 && browseCatalogBox.height >= 44 && browseCatalogId);
      await browseCatalog.press("Enter");
      await page.waitForURL(origin + "/category/all");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("button", { name: "Back from category", exact: true }).press("Enter");
      await page.waitForURL(origin + "/");
      await page.waitForFunction((id) => document.activeElement?.id === id, browseCatalogId);
      assert.equal(await following.getAttribute("aria-selected"), "true");
      assert.equal(state.signIns, 0, "guest browsing does not sign anyone in");
      assert.equal(state.followWrites, 0);
      const browseForYou = page.getByRole("button", { name: "Browse For You", exact: true });
      await browseForYou.scrollIntoViewIfNeeded();
      const fallbackTarget = await browseForYou.boundingBox();
      assert.ok(fallbackTarget && fallbackTarget.height >= 44 && fallbackTarget.width >= 44);
      await browseForYou.focus();
      await browseForYou.press("Enter");
      assert.equal(await forYou.getAttribute("aria-selected"), "true");
      assert.equal(await forYou.evaluate((tab) => document.activeElement === tab), true);
      await following.click();
      await page.getByRole("button", { name: "Sign in to PENCHANT", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("following") === "1");
      await visibleText("After signing in, you’ll return to Following.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (guestOnboardingReturnSmoke) {
        const followingSetup = (url) => url.pathname === "/onboarding" && url.searchParams.get("following") === "1";
        await page.waitForURL(followingSetup);
        await page.reload();
        await page.waitForURL(followingSetup);
        await page.getByText("What are you into?", { exact: true }).waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      }
      await page.waitForURL((url) => url.pathname === "/" && url.searchParams.get("following") === "1");
      await visibleText("You're not following anyone yet").waitFor();
      assert.equal(await following.getAttribute("aria-selected"), "true");
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      await browseForYou.click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tabpanel", { name: "For You feed", exact: true }).waitFor();
      await page.reload();
      assert.equal(await forYou.getAttribute("aria-selected"), "true", "leaving Following clears the old return hint");
      await following.click();
      const exploreCategories = page.getByRole("button", { name: "Explore categories from Following", exact: true });
      for (const [control, path] of [[exploreCategories, "/categories"], [findSellers, "/search"]]) {
        const id = await control.getAttribute("id");
        assert.ok(id);
        await control.press("Enter");
        await page.waitForURL((url) => url.pathname === path &&
          (path !== "/search" || url.searchParams.get("discovery") === "creators"));
        await page.evaluate(() => window.history.back());
        await page.waitForURL(origin + "/");
        await page.waitForFunction((target) => document.activeElement?.id === target, id);
        assert.equal(await following.getAttribute("aria-selected"), "true");
      }
      await findSellers.press("Enter");
      await page.waitForURL((url) => url.pathname === "/search" && url.searchParams.get("discovery") === "creators");
      const creatorHeading = page.getByRole("heading", { name: "CREATORS TO FOLLOW", exact: true });
      await creatorHeading.waitFor();
      const exploreHeading = page.getByRole("heading", { name: "EXPLORE", exact: true });
      await exploreHeading.waitFor();
      assert.ok((await creatorHeading.boundingBox()).y < (await exploreHeading.boundingBox()).y,
        "Find creators puts people before object browsing");
      await page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true }).click();
      await page.waitForURL(origin + "/seller/" + sellerId);
      await page.getByRole("button", { name: "Follow creator", exact: true }).waitFor();
      const discovery = origin + "/search?discovery=creators";
      state.emptyCatalog = true;
      await page.goto(discovery);
      const noSuggestions = visibleText("No suggested creators yet. Try searching for a creator by name or browse posts below.");
      await noSuggestions.waitFor();
      assert.equal(await page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true }).count(), 0);
      state.failCatalog = true;
      await page.goto(discovery);
      await visibleText("Couldn’t load photos and brands right now.").waitFor();
      assert.equal(await noSuggestions.count(), 0, "an outage is not an empty creator shelf");
      state.emptyCatalog = false;
      state.failCatalog = false;
      await page.getByRole("button", { name: "Retry photo search", exact: true }).press("Enter");
      await page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true }).waitFor();
      assert.equal(await noSuggestions.count(), 0);
      assert.equal(await page.getByRole("button", { name: `Open creator ${sellerName}`, exact: true }).count(), 1);
      assert.equal(state.followWrites, 0);
      assert.equal(state.followAttempts, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (emptyFeedFreshPhotosSmoke) {
      state.emptyCatalog = true;
      await page.goto(origin);
      const empty = page.getByRole("heading", { name: "No posts yet", exact: true });
      await empty.waitFor();
      await page.getByRole("button", { name: "Post a photo", exact: true }).waitFor();
      const timeBefore = await page.evaluate(() => performance.timeOrigin);
      const readCount = state.catalogReads;
      state.failCatalog = true;
      let release;
      const gate = new Promise((resolve) => { release = resolve; });
      state.beforeCatalogReply = () => gate;
      try {
        await page.getByRole("button", { name: "Check for new photos", exact: true }).press("Enter");
        await visibleText("Checking feed…").waitFor();
        assert.equal(await empty.count(), 0, "a pending request does not confirm emptiness");
        await page.getByRole("button", { name: "Retrying…", exact: true }).evaluate((button) => button.click());
      } finally {
        release();
        delete state.beforeCatalogReply;
      }
      const retry = page.getByRole("button", { name: "Try again", exact: true });
      await page.getByRole("alert").filter({ hasText: "Unable to load feed" }).waitFor();
      await retry.and(page.locator(":focus")).waitFor();
      assert.equal(state.catalogReads, readCount + 1, "repeated activation does not create another fetch");
      state.failCatalog = false;
      state.emptyCatalog = false;
      await retry.press("Enter");
      const card = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
      await card.waitFor();
      await page.getByRole("tab", { name: "For You feed", exact: true }).and(page.locator(":focus")).waitFor();
      assert.equal(await empty.count(), 0);
      assert.equal(await page.evaluate(() => performance.timeOrigin), timeBefore);
      assert.equal(state.signIns, 0);
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (emptyFeedSmoke) {
      const empty = page.getByRole("heading", { name: "No posts yet", exact: true });
      const card = page.getByRole("button", { name: /^View details for / });
      for (const key of ["emptyCatalog", "hiddenCatalog", "hiddenByStatusCatalog"]) {
        state[key] = true;
        await page.goto(origin);
        await empty.waitFor();
        assert.equal(await card.count(), 0);
        assert.equal(await visibleText("Unable to load feed").count(), 0);
        state[key] = false;
      }

      await page.getByRole("button", { name: "Post a photo", exact: true }).click();
      await page.waitForURL(origin + "/upload");
      await visibleText("Sign in to share something you own.").waitFor();
      state.failCatalog = true;
      await page.goto(origin);
      await visibleText("Unable to load feed").waitFor();
      assert.equal(await page.getByRole("button", { name: "Post a photo", exact: true }).count(), 0);
      assert.equal(await empty.count(), 0);
      const retry = page.getByRole("button", { name: "Try again", exact: true });
      const timeBeforeRetry = await page.evaluate(() => performance.timeOrigin);
      const failedRetry = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/rest/v1/products" && response.status() >= 400);
      await retry.press("Enter");
      await failedRetry;
      await visibleText("Unable to load feed").waitFor();
      await retry.and(page.locator(":focus")).waitFor();
      assert.equal(await empty.count(), 0, "a failed retry is not an empty feed");
      state.failCatalog = false;
      await retry.press("Enter");
      await page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("tab", { name: "For You feed", exact: true }).and(page.locator(":focus")).waitFor();
      assert.equal(await page.evaluate(() => performance.timeOrigin), timeBeforeRetry, "recovery does not reload the app");
      assert.equal(await empty.count(), 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (gridImpressionSmoke) {
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(origin + "/");

      const isGridImpression = (request) => {
        if (request.method() !== "POST" || new URL(request.url()).pathname !== "/rest/v1/user_events") return false;
        const event = request.postDataJSON();
        return event.event_type === "product_impression" && event.product_id === productId &&
          event.metadata?.source === "search_discover";
      };
      const impressions = [];
      page.on("request", (request) => {
        if (isGridImpression(request)) impressions.push(request.postDataJSON());
      });
      await page.addInitScript(() => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      });
      const setVisibility = (value) => page.evaluate((visibility) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, value: visibility });
        document.dispatchEvent(new Event("visibilitychange"));
      }, value);
      await page.goto(origin + "/search");
      const tile = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await tile.scrollIntoViewIfNeeded();
      // Give any inappropriate background timer longer than the viewability threshold.
      await page.waitForTimeout(550);
      assert.equal(impressions.length, 0, "a hidden tab cannot count an in-view Search tile");
      const [visibleImpression] = await Promise.all([
        page.waitForResponse((response) => isGridImpression(response.request())),
        setVisibility("visible"),
      ]);
      assert.equal(visibleImpression.status(), 201);
      await setVisibility("hidden");
      await setVisibility("visible");
      await page.waitForTimeout(550);
      assert.equal(impressions.length, 1, "foregrounding the same tile again must not count twice");
      assert.deepEqual(failures, []);
      return;
    }

    if (feedImpressionSmoke) {
      await page.setViewportSize({ width: 390, height: 530 });
      const waitForView = () => page.waitForResponse((response) => {
        const request = response.request();
        if (new URL(response.url()).pathname !== "/rest/v1/user_events" || request.method() !== "POST") return false;
        const event = request.postDataJSON();
        return event.event_type === "product_impression" && event.metadata?.source === "for_you";
      });
      await page.goto(origin + "/sign-in");
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      const [seen] = await Promise.all([waitForView(), page.getByRole("button", { name: "Sign in", exact: true }).click()]);
      const firstShown = seen.request().postDataJSON().product_id;
      assert.ok([productId, otherProductId].includes(firstShown));
      assert.deepEqual(state.feedImpressions, [firstShown], "the offscreen card should not count on first load");

      const second = firstShown === productId ? otherProductId : productId;
      const card = page.getByTestId(`feed-listing-${second}`);
      await card.waitFor();
      const [secondSeen] = await Promise.all([waitForView(), card.evaluate((row) => row.scrollIntoView({
        block: "center", inline: "nearest", behavior: "instant",
      }))]);
      assert.equal(secondSeen.request().postDataJSON().product_id, second);
      assert.deepEqual(state.feedImpressions, [firstShown, second]);

      const detail = card.getByRole("button", {
        name: `View details for ${second === productId ? fixtureTitle : otherFixtureTitle}`, exact: true,
      });
      const viewportOffset = () => detail.evaluate((node) => node.getBoundingClientRect().top);
      await detail.evaluate((node) => {
        node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
        node.focus({ preventScroll: true });
      });
      const positionBefore = await viewportOffset();
      await detail.press("Enter");
      await page.waitForURL(origin + "/" + second);
      await page.getByRole("button", { name: "Back from listing", exact: true }).click();
      await page.waitForURL(origin + "/");
      await page.getByRole("tabpanel", { name: "For You feed", exact: true }).waitFor();
      await detail.waitFor();
      await page.waitForFunction((id) => document.activeElement?.id === id, await detail.getAttribute("id"));
      const positionAfter = await viewportOffset();
      assert.ok(Math.abs(positionBefore - positionAfter) <= 12,
        `Back should restore the Feed’s scroll position (before: ${positionBefore}, after: ${positionAfter})`);
      await page.waitForTimeout(500);
      assert.deepEqual(state.feedImpressions, [firstShown, second], "returning to the Feed must not double-count visible cards");
      assert.deepEqual(failures, []);
      return;
    }

    if (listingPhotoRetrySmoke) {
      state.retryPhotoEnabled = true;
      const listingUrl = origin + "/" + productId;
      const retry = page.getByRole("button", { name: "Retry photo", exact: true });
      const photoPath = (url) => url.pathname === "/fixture-image-retry.png";
      const retryNotice = visibleText("Retrying photo…");
      state.retryPhotoFailures = listingPhotoDeadline ? 0 : Number.MAX_SAFE_INTEGER;
      if (listingPhotoDeadline) {
        const stalled = page.waitForRequest((request) => photoPath(new URL(request.url())));
        let releaseInitial;
        const initialHold = new Promise((resolve) => { releaseInitial = resolve; });
        const holdInitial = async (route) => {
          await initialHold;
          // The old Image may already be unmounted after its deadline.
          await route.fallback().catch(() => {});
        };
        await page.route(photoPath, holdInitial);
        try {
          await page.goto(listingUrl);
          await stalled;
          await retry.waitFor({ timeout: 19_000 });
          assert.equal(state.retryPhotoReads, 0, "Retry became available without an HTTP reply");
        } finally {
          releaseInitial();
          await page.unroute(photoPath, holdInitial);
        }
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await retry.waitFor();
      } else {
        await page.goto(listingUrl);
        await retry.waitFor();
      }
      const loadedPhoto = page.getByRole("img", { name: `Post photo: ${fixtureTitle}`, exact: true });
      if (listingPhotoRetryFocus) assert.equal(await loadedPhoto.count(), 0);
      const catalogReads = state.catalogReads;
      state.retryPhotoFailures = state.retryPhotoReads;
      let release;
      const hold = new Promise((resolve) => { release = resolve; });
      const holdPhoto = async (route) => { await hold; await route.fallback(); };
      await page.route(photoPath, holdPhoto);
      try {
        if (listingPhotoRetryFocus) await retry.press("Enter");
        else await retry.click();
        await retryNotice.waitFor();
        if (listingPhotoRetryFocus) assert.equal(await loadedPhoto.count(), 0, "no named photo without a successful load");
        const recovered = page.waitForResponse((response) => photoPath(new URL(response.url())) && response.ok());
        release();
        assert.equal((await recovered).status(), 200);
        await retryNotice.waitFor({ state: "hidden" });
        await retry.waitFor({ state: "hidden" });
        await page.locator('img[src$="/fixture-image-retry.png"]').first().evaluate((image) => image.decode());
        if (listingPhotoRetryFocus) await loadedPhoto.and(page.locator(":focus")).waitFor();
      } finally {
        release();
        await page.unroute(photoPath, holdPhoto);
      }
      assert.equal(state.catalogReads, catalogReads, "retry must not reload the listing");
      assert.equal(page.url(), listingUrl);
      const reportLabel = "Report photo image problem privately";
      assert.equal(await page.getByRole("button", { name: reportLabel, exact: true }).count(), 0);
      if (photoImagePrivateFeedback) await signInFromProfile();

      const nextPage = await context.newPage();
      try {
        let deniedRequests = 0;
        let releaseFirstRetry;
        const firstRetryHold = new Promise((resolve) => { releaseFirstRetry = resolve; });
        testContext.after(releaseFirstRetry);
        await nextPage.route((url) => url.pathname === "/fixture-image-retry.png", async (route) => {
          deniedRequests += 1;
          if (listingPhotoRetryFocus && deniedRequests === 2) await firstRetryHold;
          return route.fulfill({ status: 503, headers: { "Cache-Control": "no-store" }, body: "" });
        });
        await nextPage.goto(listingUrl);
        const pending = nextPage.getByRole("button", { name: "Retry photo", exact: true });
        const reportImage = nextPage.getByRole("button", { name: reportLabel, exact: true });
        await pending.waitFor();
        assert.equal(await reportImage.count(), 0, "offer ordinary Retry first");
        for (let attempt = 0; attempt < 2; attempt++) {
          await pending.waitFor();
          const before = deniedRequests;
          const denied = nextPage.waitForResponse((response) => new URL(response.url()).pathname === "/fixture-image-retry.png");
          if (listingPhotoRetryFocus) {
            await pending.press("Enter");
            if (attempt === 0) {
              const back = nextPage.getByRole("button", { name: "Back from listing", exact: true });
              try {
                await nextPage.getByText("Retrying photo…", { exact: true }).waitFor();
                await back.focus();
              } finally {
                releaseFirstRetry();
              }
              await denied;
              await pending.waitFor();
              await back.and(nextPage.locator(":focus")).waitFor();
            } else {
              await denied;
            }
          } else {
            await Promise.all([denied, pending.click()]);
          }
          assert.ok(deniedRequests > before, "each available retry attempts another public read");
        }
        await nextPage.getByText("This photo is unavailable.", { exact: true }).waitFor();
        if (photoImagePrivateFeedback) {
          await reportImage.waitFor();
          if (listingPhotoRetryFocus) await reportImage.and(nextPage.locator(":focus")).waitFor();
          const before = deniedRequests;
          await reportPhotoImageProblem(nextPage, { origin, viewerId: commerceCreatorId });
          assert.equal(deniedRequests, before, "reporting does not start another image retry");
        } else {
          assert.equal(await reportImage.count(), 0);
        }
        assert.equal(await pending.count(), 0, "two retries is the limit");
        assert.equal(await nextPage.getByText("Retrying photo…", { exact: true }).count(), 0);
        assert.ok(deniedRequests >= 3);
      } finally {
        await nextPage.close();
      }
      assert.deepEqual(failures, []);
      return;
    }
    if (photoRetrySmoke) {
      state.retryPhotoEnabled = true;
      state.retryPhotoFailures = Number.MAX_SAFE_INTEGER;
      await page.goto(origin);
      const card = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
      await card.waitFor();
      const retry = page.getByRole("button", { name: "Retry image", exact: true });
      await retry.waitFor();
      await card.getByText("Couldn’t load this photo", { exact: true }).waitFor();
      assert.equal(await card.getByRole("button", { name: "Retry image", exact: true }).count(), 0);
      const retryNotice = visibleText("Retrying photo…");
      const photoPath = (url) => url.pathname === "/fixture-image-retry.png";
      const tryRetry = async (status) => {
        let release;
        const hold = new Promise((resolve) => { release = resolve; });
        const holdPhoto = async (route) => { await hold; await route.fallback(); };
        await page.route(photoPath, holdPhoto);
        try {
          await card.focus();
          await page.keyboard.press("Tab");
          assert.equal(await retry.evaluate((button) => document.activeElement === button), true);
          await page.keyboard.press("Enter");
          await retryNotice.waitFor();
          const reply = page.waitForResponse((response) =>
            photoPath(new URL(response.url())) && response.status() === status);
          release();
          assert.equal((await reply).status(), status);
          await retryNotice.waitFor({ state: "hidden" });
        } finally {
          release();
          await page.unroute(photoPath, holdPhoto);
        }
      };
      assert.ok(state.retryPhotoReads > 0, "the initial image should have failed to load");
      await tryRetry(503);
      await retry.waitFor();
      state.retryPhotoFailures = state.retryPhotoReads;
      await tryRetry(200);
      await retry.waitFor({ state: "hidden" });
      // React Native Web can fetch the same URL for its preload, CSS, and
      // accessibility image. Check the recovered UI, not the HTTP count.
      await card.locator('img[src$="/fixture-image-retry.png"]').evaluate((image) => image.decode());
      assert.equal(page.url(), origin + "/");
      assert.equal(await card.count(), 1);
      assert.equal(await card.getByText("Couldn’t load this photo", { exact: true }).count(), 0);
      assert.equal(state.saveWrites + state.likeWrites + state.shopClicks, 0, "an image retry does not act on the post");
      await card.click();
      await page.waitForURL(origin + "/" + productId);
      assert.deepEqual(failures, []);
      return;
    }

    if (authorPhotoReviewSmoke) {
      const read = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      const statuses = [null, "pending", "failed", "blurred", "approved", "hidden"];
      const notices = [
        "Photo review status isn’t available.", "Photo review is pending.",
        "Photo review status isn’t available.", "This photo is covered for viewers.", null, null,
      ];
      let review = statuses[0];
      let author = commerceCreatorId;
      let failReviewRead = false;
      let reviewReads = 0;
      let holdNextReply;
      await page.route(read, async (route) => {
        if (route.request().method() !== "GET") return route.fallback();
        reviewReads++;
        if (failReviewRead) return route.fulfill({ status: 503, json: { message: "Synthetic review read interruption" } });
        const body = [{
          id: productId, title: fixtureTitle, user_id: author, brand: null, price: null,
          image_url: origin + "/fixture-moderation-1.png", url: null, category: "Bags",
          product_moderation: review ? { status: review, is_hidden: false, is_blurred: false } : null,
        }];
        const hold = holdNextReply;
        holdNextReply = undefined;
        if (hold) await hold(route);
        return route.fulfill({ status: 200, json: body });
      });
      await signInFromProfile();
      const listingUrl = origin + "/" + productId;
      const title = page.getByRole("heading", { name: fixtureTitle, exact: true });
      const titleIsUnavailable = page.getByText("Photo unavailable", { exact: true });
      const edit = page.getByRole("button", { name: "Edit Post", exact: true });
      const covered = page.getByRole("button", { name: "View anyway", exact: true });
      const notGuest = page.getByText(/Photo review (?:status isn’t available|is pending)|This photo is covered/);
      if (authorReviewAccountBoundary) {
        const check = page.getByRole("button", { name: "Check photo review", exact: true });
        const back = page.getByRole("button", { name: "Back from listing", exact: true });
        const tab = await context.newPage();
        let releaseReply;
        const gate = new Promise((resolve) => { releaseReply = resolve; });
        let seen;
        const requestStarted = new Promise((resolve) => { seen = resolve; });
        try {
          await tab.goto(origin + "/profile");
          await tab.getByText(testerEmail, { exact: true }).waitFor();
          review = "pending";
          await page.goto(listingUrl);
          await check.waitFor();
          await edit.waitFor();
          review = "approved";
          holdNextReply = (route) => { seen(route.request()); return gate; };
          await check.press("Enter");
          const heldRequest = await requestStarted;
          assert.match(heldRequest.headers().authorization ?? "", /local-fixture-not-a-signature$/);
          const delivered = page.waitForResponse((response) => response.request() === heldRequest);
          review = "hidden";
          await tab.getByRole("button", { name: "Sign Out", exact: true }).click();
          await titleIsUnavailable.waitFor();
          await tab.getByText("Sign In", { exact: true }).click();
          await tab.getByPlaceholder("Email", { exact: true }).fill(commerceBuyerEmail);
          await tab.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await tab.getByRole("button", { name: "Sign in", exact: true }).click();
          await tab.getByText(commerceBuyerEmail, { exact: true }).waitFor();
          await titleIsUnavailable.waitFor();
          await back.focus();
          releaseReply();
          const response = await delivered;
          assert.equal(response.status(), 200);
          assert.equal((await response.json())[0].product_moderation.status, "approved");
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          assert.equal(page.url(), listingUrl);
          await titleIsUnavailable.waitFor();
          assert.equal(await title.count(), 0);
          assert.equal(await check.count(), 0);
          assert.equal(await edit.count(), 0);
          assert.equal(await covered.count(), 0);
          assert.equal(await back.evaluate((button) => button === document.activeElement), true);
          assert.equal(state.saveWrites, 0);
          assert.equal(state.shopClicks, 0);
          assert.equal(state.commerceBuyerSignIns, 1);
          assert.deepEqual(failures, []);
          return;
        } finally {
          releaseReply();
          await tab.close();
        }
      }
      if (authorReviewRefreshSmoke) {
        const check = page.getByRole("button", { name: "Check photo review", exact: true });
        const back = page.getByRole("button", { name: "Back from listing", exact: true });
        const catalogFailure = page.getByRole("alert").filter({ hasText: "Couldn’t load this listing right now." });
        review = "pending";
        await page.goto(listingUrl);
        await page.getByText("Photo review is pending.", { exact: true }).waitFor();
        const reads = reviewReads;
        failReviewRead = true;
        await check.press("Enter");
        await catalogFailure.waitFor();
        const retry = page.getByRole("button", { name: "Retry listing", exact: true });
        await retry.and(page.locator(":focus")).waitFor();
        assert.equal(reviewReads, reads + 1, "rechecking only reads the catalog once");
        failReviewRead = false;
        await retry.press("Enter");
        await check.waitFor();
        assert.equal(await title.count(), 1);
        review = "approved";
        await check.press("Enter");
        await check.waitFor({ state: "hidden" });
        await back.and(page.locator(":focus")).waitFor();
        assert.equal(page.url(), listingUrl);
        await title.waitFor();
        review = "blurred";
        await page.goto(listingUrl);
        await covered.waitFor();
        review = "hidden";
        await check.press("Enter");
        await titleIsUnavailable.waitFor();
        await back.and(page.locator(":focus")).waitFor();
        assert.equal(await title.count(), 0);
        assert.equal(await covered.count(), 0);
        author = sellerId;
        review = "pending";
        await page.goto(listingUrl);
        await title.waitFor();
        assert.equal(await check.count(), 0, "a non-owner gets no author review action");
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
        return;
      }
      for (const [index, status] of statuses.entries()) {
        review = status;
        await page.goto(listingUrl);
        if (status === "hidden") {
          await titleIsUnavailable.waitFor();
          assert.equal(await title.count(), 0);
          assert.equal(await edit.count(), 0);
          assert.equal(await notGuest.count(), 0);
          continue;
        }
        await title.waitFor();
        await edit.waitFor();
        if (notices[index]) await page.getByText(notices[index], { exact: true }).waitFor();
        else assert.equal(await notGuest.count(), 0);
        if (status === "blurred") await covered.waitFor();
        else assert.equal(await covered.count(), 0);
      }
      // Same signed-in fixture is a non-owner of the next post.
      author = sellerId;
      for (const status of [null, "pending", "failed", "blurred", "approved"]) {
        review = status;
        await page.goto(listingUrl);
        await title.waitFor();
        await page.getByRole("button", { name: "Save product", exact: true }).waitFor();
        assert.equal(await edit.count(), 0);
        assert.equal(await notGuest.count(), 0);
        if (status === "blurred") await covered.waitFor();
        else assert.equal(await covered.count(), 0);
      }
      assert.equal(state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (moderatedPhotoSmoke) {
      state.moderationPhotoVersion = 1;
      await page.goto(origin);
      const reveal = page.getByRole("button", { name: "View anyway", exact: true });
      await reveal.waitFor();
      const feedCard = page.getByTestId(`feed-listing-${productId}`);
      const options = feedCard.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
      const titleLink = feedCard.getByRole("button", { name: `View ${fixtureTitle}`, exact: true });
      await titleLink.waitFor();
      await options.focus();
      await page.keyboard.press("Tab");
      assert.equal(await reveal.evaluate((button) => document.activeElement === button), true);
      await visibleText("Sensitive content").waitFor();
      assert.deepEqual([...new Set(state.moderationPhotoReads)], []);
      const photo1 = page.waitForResponse((response) => new URL(response.url()).pathname === "/fixture-moderation-1.png");
      await page.keyboard.press("Enter");
      assert.equal((await photo1).status(), 200);
      assert.equal(page.url(), origin + "/", "revealing a Feed photo should not open the listing");
      assert.deepEqual([...new Set(state.moderationPhotoReads)], ["/fixture-moderation-1.png"]);

      await titleLink.click();
      await page.waitForURL(origin + "/" + productId);
      await reveal.waitFor();
      state.moderationPhotoVersion = 2;
      await page.goto(origin + "/" + productId);
      await reveal.waitFor();
      assert.deepEqual([...new Set(state.moderationPhotoReads)], ["/fixture-moderation-1.png"]);
      const photo2 = page.waitForResponse((response) => new URL(response.url()).pathname === "/fixture-moderation-2.png");
      await reveal.click();
      assert.equal((await photo2).status(), 200);
      const firstDisclosures = ["/fixture-moderation-1.png", "/fixture-moderation-2.png"];
      assert.deepEqual([...new Set(state.moderationPhotoReads)], firstDisclosures);

      state.moderationPhotoVersion = 3;
      await page.setViewportSize({ width: 320, height: 400 });
      await page.goto(origin + "/search");
      const gridOpen = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      await gridOpen.waitFor();
      await reveal.waitFor();
      await reveal.getByText("View anyway", { exact: true }).evaluate((label) => { label.style.fontSize = "20px"; });
      const revealBox = await reveal.boundingBox();
      assert.ok(revealBox && revealBox.width >= 44 && revealBox.height >= 44);
      assert.ok(revealBox.x >= 0 && revealBox.x + revealBox.width <= 320);
      assert.equal(await gridOpen.getByRole("button", { name: "View anyway", exact: true }).count(), 0);
      await gridOpen.focus();
      await page.keyboard.press("Shift+Tab");
      assert.equal(await reveal.evaluate((button) => document.activeElement === button), true);
      assert.deepEqual([...new Set(state.moderationPhotoReads)], firstDisclosures);
      await Promise.all([
        page.waitForResponse((response) =>
          new URL(response.url()).pathname === "/fixture-moderation-3.png" && response.ok()),
        page.keyboard.press("Enter"),
      ]);
      assert.equal(page.url(), origin + "/search", "opening the photo should not open the listing");
      assert.deepEqual([...new Set(state.moderationPhotoReads)], [...firstDisclosures, "/fixture-moderation-3.png"]);
      await gridOpen.click();
      await page.waitForURL(origin + "/" + productId);
      await reveal.waitFor();
      assert.deepEqual(failures, []);
      return;
    }

    if (catalogRaceSmoke) {
      let attempts = 0;
      let releaseOldRead;
      const release = new Promise((resolve) => { releaseOldRead = resolve; });
      const productPath = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      const controlReplies = async (route) => {
        assert.equal(route.request().method(), "GET");
        const attempt = ++attempts;
        if (attempt === 2) await release;
        if (attempt <= 2) return route.fulfill({ status: 503, json: { message: "Synthetic late catalog outage" } });
        return route.fallback();
      };

      await page.route(productPath, controlReplies);
      try {
        await page.goto(origin);
        const error = page.getByRole("alert").filter({ hasText: "Unable to load feed" });
        await error.waitFor();
        const retry = page.getByRole("button", { name: "Try again", exact: true });
        assert.equal(attempts, 1);
        const late = page.waitForResponse((response) => productPath(new URL(response.url())) && response.status() === 503);
        await retry.evaluate((button) => {
          button.click();
          button.click();
        });
        const card = page.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true });
        await card.waitFor();
        assert.equal(attempts, 3);
        releaseOldRead();
        assert.equal((await late).status(), 503);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await error.count(), 0);
        assert.equal(await card.count(), 1);
        assert.ok(state.catalogReads > 0);
        assert.deepEqual(failures, []);
      } finally {
        releaseOldRead();
        await page.unroute(productPath, controlReplies);
      }
      return;
    }

    if (catalogDeadlineSmoke) {
      const productPath = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      let held = 0;
      let release;
      let staleResponseAttempted = false;
      const gate = new Promise((resolve) => { release = resolve; });
      const stall = async (route) => {
        if (held++) return route.fallback();
        await gate;
        staleResponseAttempted = true;
        await route.fulfill({ status: 200, json: [] }).catch(() => {});
      };
      await page.route(productPath, stall);
      try {
        await page.goto(origin);
        const failed = page.getByRole("alert").filter({ hasText: "Unable to load feed" });
        const retry = page.getByRole("button", { name: "Try again", exact: true });
        const card = page.getByTestId("feed-listing-" + productId);
        await failed.waitFor({ timeout: 10_000 });
        assert.equal(held, 1, "a held catalog is not an automatic full retry");
        assert.equal(staleResponseAttempted, false);
        assert.equal(await card.count(), 0, "do not display unverified photos or sample inventory");
        assert.equal(await visibleText("No posts yet").count(), 0, "the read did not return an empty catalog");
        const timeOrigin = await page.evaluate(() => performance.timeOrigin);
        await retry.press("Enter");
        await card.getByRole("button", { name: "View details for " + fixtureTitle, exact: true }).waitFor();
        assert.equal(await failed.count(), 0);
        assert.equal(await page.evaluate(() => performance.timeOrigin), timeOrigin);
        release();
        assert.ok(held > 1);
        await page.getByRole("tab", { name: /Search$/ }).click();
        await page.getByRole("button", { name: "Open " + fixtureTitle, exact: true }).waitFor();
        await page.getByRole("tab", { name: /Feed$/ }).click();
        await card.waitFor();
        assert.equal(await failed.count(), 0, "the late first response cannot supersede current photos");
        assert.equal(state.saveWrites, 0);
        assert.equal(state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
        await page.unroute(productPath, stall);
      }
      return;
    }

    if (privateViewerDigest) {
      const db = await openFeedbackLedgerFixture();
      const viewer = { origin, viewerId: commerceCreatorId, operatorFixture: db };
      const alert = (name) => page.getByRole("alert").filter({ hasText: name });
      const button = (name) => page.getByRole("button", { name, exact: true });
      try {
        await page.setViewportSize({ width: 320, height: 600 });
        await signInFromProfile();
        state.failCatalog = true;
        await page.goto(origin + "/");
        await alert("Unable to load feed").waitFor();
        await reportForYouReadProblem(page, viewer);
        state.failCatalog = false;
        await button("Try again").press("Enter");
        await page.getByTestId(`feed-listing-${productId}`).waitFor();
        assert.equal(await button("Report feed problem privately").count(), 0);

        state.failSellerProfile = true;
        await page.goto(origin + "/seller/" + sellerId);
        await alert("Couldn’t load this creator").waitFor();
        await reportCreatorPageReadProblem(page, viewer);
        state.failSellerProfile = false;
        await button("Retry creator").press("Enter");
        await button("Open " + fixtureTitle).waitFor();
        assert.equal(await button("Report creator page problem privately").count(), 0);

        state.failCatalog = true;
        await page.goto(origin + "/" + productId);
        await alert("Couldn’t load this listing right now.").waitFor();
        await reportPhotoPageReadProblem(page, viewer);
        state.failCatalog = false;
        await button("Retry listing").press("Enter");
        await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
        assert.equal(await button("Report photo page problem privately").count(), 0);
        await button("Save product").waitFor();
        assert.equal(state.saveWrites + state.likeWrites + state.shopClicks, 0);

        const rows = (await readOperatorLedger(db)).map((row) => ({
          ...row, created_at: new Date(row.created_at).toISOString(),
        }));
        const report = summarizeLedger(rows, { expected: 3 });
        assert.equal(report.exportCountVerified, true);
        assert.deepEqual(report.groups.map((row) => [row.surface, row.kind, row.count]).sort(), [
          ["creator", "blocked", 1], ["feed", "blocked", 1], ["photo", "blocked", 1],
        ]);
        const cli = fileURLToPath(new URL("./summarize-feedback-ledger.mjs", import.meta.url));
        const brief = spawnSync(process.execPath, [cli, "--expected", "3", "--format", "markdown"], {
          input: JSON.stringify(rows), encoding: "utf8",
        });
        assert.equal(brief.status, 0, brief.stderr);
        const nextChecks = brief.stdout.split("## Suggested first checks")[1];
        assert.match(nextChecks, /Feed \/ For You feed not loading:/);
        assert.match(nextChecks, /Creator \/ Creator page not loading:/);
        assert.match(nextChecks, /Photo \/ Photo page not loading:/);
        for (const row of rows) {
          assert.ok(!brief.stdout.includes(row.id) && !brief.stdout.includes(row.body));
          assert.ok(!JSON.stringify(report).includes(row.id) && !JSON.stringify(report).includes(row.body));
        }
        assert.ok(!brief.stdout.includes(origin) && !brief.stdout.includes(productId) && !brief.stdout.includes(sellerId));
        verifyDisposableViewerComparison(rows);
        assert.equal(state.signIns, 1);
        assert.deepEqual(failures, []);
      } finally {
        state.failCatalog = false;
        state.failSellerProfile = false;
        await db.close();
      }
      return;
    }

    if (buyerFeedSafeRecovery) {
      await signInFromProfile();
      await page.goto(origin);
      const blocked = page.getByTestId(`feed-listing-${productId}`);
      const allowed = page.getByTestId(`feed-listing-${otherProductId}`);
      await blocked.waitFor();
      state.blocked = true;
      state.failCatalog = true;
      state.failBlockReads = true;
      await page.reload();
      const error = page.getByRole("alert").filter({ hasText: "Unable to load feed" });
      const report = page.getByRole("button", { name: "Report feed problem privately", exact: true });
      await error.waitFor();
      assert.equal(await blocked.count() + await allowed.count(), 0);
      await reportForYouReadProblem(page, { origin, viewerId: commerceCreatorId });
      assert.equal(await visibleText("No posts yet").count(), 0);

      // Feed availability does not imply that creator visibility is ready.
      let entered;
      const atBlockRead = new Promise((resolve) => { entered = resolve; });
      let release;
      const blockHeld = new Promise((resolve) => { release = resolve; });
      const path = (url) => url.origin === origin && url.pathname === "/rest/v1/seller_blocks";
      await page.route(path, async (route) => {
        entered();
        await blockHeld;
        return route.fulfill({ status: 200, json: [] }).catch(() => {});
      });
      try {
        state.failCatalog = false;
        await page.getByRole("button", { name: "Try again", exact: true }).press("Enter");
        await error.waitFor({ state: "hidden" });
        assert.equal(await report.count(), 0, "catalog recovery closes this report shortcut");
        assert.equal(await blocked.count() + await allowed.count(), 0);
        await page.getByRole("button", { name: "Retry block check", exact: true }).press("Enter");
        await atBlockRead;
        await visibleText("Checking who you’ve blocked…").waitFor();
        assert.equal(await blocked.count() + await allowed.count(), 0);
        await page.getByRole("button", { name: "Retry block check", exact: true }).waitFor({ timeout: 12_000 });
        await page.unroute(path);
        state.failBlockReads = false;
        await page.getByRole("button", { name: "Retry block check", exact: true }).press("Enter");
        await allowed.waitFor();
        release();
        assert.equal(await blocked.count(), 0);
        await allowed.getByRole("button", { name: `View details for ${otherFixtureTitle}`, exact: true }).press("Enter");
        await page.waitForURL(origin + "/" + otherProductId);
        await page.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
        assert.equal(state.blockWrites + state.unblockWrites + state.saveWrites + state.shopClicks, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
      }
      return;
    }
    if (sellerBlockWriteReceipt) {
      await signInFromProfile();
      await page.goto(origin + "/seller/" + sellerId);
      const listing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
      const block = page.getByRole("button", { name: "Block creator", exact: true });
      const unblock = page.getByRole("button", { name: "Unblock creator", exact: true });
      const retry = page.getByRole("button", { name: "Retry block check", exact: true });
      const uncertain = page.getByRole("alert").filter({ hasText: "Couldn’t confirm this change. Retry the block check before trying again." });
      await listing.waitFor();
      const writes = [];
      const releases = [];
      const path = (url) => url.origin === origin && url.pathname === "/rest/v1/seller_blocks";
      await page.route(path, async (route) => {
        const method = route.request().method();
        if (method === "GET") return route.fallback();
        if (method === "POST") {
          assert.deepEqual(route.request().postDataJSON(), { viewer_id: commerceCreatorId, seller_id: sellerId });
        } else {
          assert.equal(method, "DELETE");
          const { searchParams } = new URL(route.request().url());
          assert.equal(searchParams.get("viewer_id"), "eq." + commerceCreatorId);
          assert.equal(searchParams.get("seller_id"), "eq." + sellerId);
        }
        writes.push(method);
        state.blocked = method === "POST";
        await new Promise((resolve) => releases.push(resolve));
        return route.fulfill({ status: method === "POST" ? 201 : 204 }).catch(() => {});
      });
      try {
        await page.clock.install();
        for (const [index, intent] of [block, unblock].entries()) {
          const started = page.waitForRequest((request) => path(new URL(request.url())) && request.method() !== "GET");
          await intent.press("Enter");
          await started;
          await listing.waitFor({ state: "hidden" });
          assert.equal(await retry.count(), 0);
          await page.clock.runFor(5_400);
          await uncertain.waitFor();
          assert.equal(await block.count() + await unblock.count(), 0);
          assert.equal(await listing.count(), 0);
          assert.equal(writes.length, index + 1);
          if (index === 0) state.blocked = false; // First readback races a late commit.
          await retry.press("Enter");
          await uncertain.waitFor({ state: "hidden" });
          if (index === 0) {
            await visibleText("This creator’s posts are hidden here until the block is confirmed. You can try blocking again.").waitFor();
            assert.equal(await listing.count(), 0, "an early readback cannot reveal a creator after an uncertain Block");
            state.blocked = true;
            releases[index]?.();
            await page.reload();
          }
          const confirmed = index === 0 ? unblock : block;
          await confirmed.waitFor();
          await listing.waitFor({ state: index === 0 ? "hidden" : "visible" });
          releases[index]?.();
          assert.equal(writes.length, index + 1);
        }
        assert.deepEqual(writes, ["POST", "DELETE"]);
        assert.deepEqual(failures, []);
      } finally {
        releases.forEach((release) => release());
      }
      return;
    }
    if (sellerBlockReadDeadline) {
      await signInFromProfile();
      await page.goto(origin);
      await page.getByTestId(`feed-listing-${productId}`).waitFor();
      state.blocked = true;
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      let calls = 0;
      const blocks = (url) => url.origin === origin && url.pathname === "/rest/v1/seller_blocks";
      await page.route(blocks, async (route) => {
        if (++calls === 1) {
          await held;
          return route.fulfill({ status: 200, json: [] }).catch(() => {});
        }
        return route.fallback();
      });
      try {
        await page.goto(origin);
        const blocked = page.getByTestId(`feed-listing-${productId}`);
        const allowed = page.getByTestId(`feed-listing-${otherProductId}`);
        await visibleText("Checking who you’ve blocked…").waitFor();
        assert.equal(await blocked.count(), 0);
        assert.equal(await allowed.count(), 0);
        assert.equal(await visibleText("No posts yet").count(), 0);
        const retry = page.getByRole("button", { name: "Retry block check", exact: true });
        await retry.waitFor({ timeout: 9_000 });
        await visibleText("Couldn’t check who you’ve blocked. Other creators’ posts are paused.").waitFor();
        assert.equal(await blocked.count(), 0);
        assert.equal(await allowed.count(), 0);
        assert.ok((await retry.boundingBox())?.height >= 44);
        await retry.press("Enter");
        await allowed.waitFor();
        assert.equal(await blocked.count(), 0);
        release();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await blocked.count(), 0, "a late empty read never exposes the blocked creator");
        assert.equal(await retry.count(), 0);
        assert.equal(calls, 2);
        assert.equal(state.blockWrites + state.unblockWrites, 0);
        assert.deepEqual(failures, []);
      } finally {
        release();
      }
      return;
    }
    if (feedRecoverySmoke) {
      await page.setViewportSize({ width: 320, height: 600 });
      state.failCatalog = true;
      await page.goto(origin);
      const error = page.getByRole("alert").filter({ hasText: "Unable to load feed" });
      await error.waitFor();
      assert.equal(await page.getByRole("button", { name: /View details for / }).count(), 0);
      assert.equal(await visibleText("Synthetic catalog outage").count(), 0);
      const reportFeed = page.getByRole("button", { name: "Report feed problem privately", exact: true });
      assert.equal(await reportFeed.count(), 0, "signed-out viewers cannot use this private shortcut");
      if (feedRecoveryPrivateLedger) {
        await signInFromProfile();
        await page.goto(origin);
        await error.waitFor();
        await reportForYouReadProblem(page, { origin, viewerId: commerceCreatorId });
        assert.equal(await visibleText("No posts yet").count(), 0);
      }
      state.failCatalog = false;
      const readsBeforeRetry = state.catalogReads;
      const retry = page.getByRole("button", { name: "Try again", exact: true });
      const target = await retry.boundingBox();
      assert.ok(target && target.height >= 44 && target.width >= 44 && target.x >= 0 && target.x + target.width <= 320);
      const profilesForFeed = (url) => url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
        url.searchParams.get("user_id")?.startsWith("in.(");
      let noticeProfileRequest;
      const profileRequested = new Promise((resolve) => { noticeProfileRequest = resolve; });
      let releaseProfileReply;
      const allowProfileReply = new Promise((resolve) => { releaseProfileReply = resolve; });
      let released = false;
      const display = "Verified seller display";
      const holdProfileRead = async (route) => {
        noticeProfileRequest();
        await allowProfileReply;
        try {
          await route.fulfill({ status: 200, json: [{ user_id: sellerId, display_name: display, avatar_url: null, bio: null }] });
        } catch (error) {
          if (released) throw error;
          // Cleanup after an assertion failure may cancel the held request.
        }
      };
      await page.route(profilesForFeed, holdProfileRead);
      try {
        await retry.press("Enter");
        await profileRequested;
        const card = page.getByTestId(`feed-listing-${productId}`);
        await card.getByRole("button", { name: `View details for ${fixtureTitle}`, exact: true }).waitFor();
        assert.equal(released, false, "Feed is usable without waiting for seller profile metadata");
        await card.getByRole("button", { name: "View creator profile", exact: true }).waitFor();
        await error.waitFor({ state: "hidden" });
        assert.equal(await reportFeed.count(), 0);
        await page.getByRole("tab", { name: /Search$/ }).click();
        await page.getByRole("heading", { name: "EXPLORE", exact: true }).waitFor();
        assert.equal(released, false, "Search discovery also opens before seller-profile metadata");
        await page.getByRole("tab", { name: /Feed$/ }).click();
        await card.waitFor();
        released = true;
        releaseProfileReply();
        await card.getByRole("button", { name: `View ${display}'s profile`, exact: true }).waitFor();
        assert.equal(await card.count(), 1, "late seller metadata updates the existing listing");
        assert.ok(state.catalogReads > readsBeforeRetry);
      } finally {
        releaseProfileReply();
        await page.unroute(profilesForFeed, holdProfileRead);
      }
      assert.deepEqual(failures, []);
      return;
    }
    if (listingRecoverySmoke) {
      state.failCatalog = true;
      const listingUrl = origin + "/" + productId;
      await page.goto(listingUrl);
      const error = page.getByRole("alert").filter({ hasText: "Couldn’t load this listing right now." });
      const retry = page.getByRole("button", { name: "Retry listing", exact: true });
      const report = page.getByRole("button", { name: "Report photo page problem privately", exact: true });
      await error.waitFor();
      assert.equal(await report.count(), 0, "the outage does not offer a guest report");
      if (photoPrivateReadFeedback) {
        state.failCatalog = false;
        await signInFromProfile();
        state.failCatalog = true;
        await page.setViewportSize({ width: 320, height: 540 });
        await page.goto(listingUrl);
        await error.waitFor();
        if (photoPrivateReadFeedback === "on") {
          await report.waitFor();
          const box = await report.boundingBox();
          assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
          await reportPhotoPageReadProblem(page, { origin, viewerId: commerceCreatorId });
          await retry.waitFor();
          await error.waitFor();
        } else {
          assert.equal(await report.count(), 0, "disabled Ledger offers no shortcut");
        }
      }
      assert.equal(await visibleText("Photo unavailable").count(), 0);
      assert.equal(await page.getByRole("button", { name: "Save product", exact: true }).count(), 0);
      if (listingRetryKeyboardFocus) {
        const [failed] = await Promise.all([
          page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/v1/products" &&
            response.request().method() === "GET" && response.status() === 503),
          retry.press("Enter"),
        ]);
        assert.equal(failed.status(), 503);
        await error.waitFor();
        await retry.and(page.locator(":focus")).waitFor();
        assert.equal(await visibleText("Photo unavailable").count(), 0);
      }
      state.failCatalog = false;
      const readsBeforeRetry = state.catalogReads;
      const productPath = (url) => url.origin === origin && url.pathname === "/rest/v1/products";
      let releaseRetry;
      const retryGate = new Promise((resolve) => { releaseRetry = resolve; });
      const holdRetry = async (route) => { await retryGate; await route.fallback(); };
      await page.route(productPath, holdRetry);
      try {
        await retry.press("Enter");
        await visibleText("Retrying listing…").waitFor();
        assert.equal(await retry.count(), 0, "the same retry cannot be activated while pending");
        assert.equal(await page.getByRole("button", { name: "Find another photo", exact: true }).count(), 0);
        assert.equal(await page.getByRole("button", { name: "Back from listing", exact: true }).count(), 1);
        releaseRetry();
        await visibleText(fixtureTitle).waitFor();
      } finally {
        releaseRetry();
        await page.unroute(productPath, holdRetry);
      }
      await page.getByRole("button", { name: "Save product", exact: true }).waitFor();
      if (listingRetryKeyboardFocus) {
        await page.getByRole("heading", { name: fixtureTitle, exact: true })
          .and(page.locator(":focus")).waitFor({ timeout: 4_000 });
      }
      assert.equal(page.url(), listingUrl);
      assert.ok(state.catalogReads > readsBeforeRetry);
      assert.equal(state.saveWrites, 0);
      assert.equal(await report.count(), 0, "a recovered photo has no outage shortcut");
      const missing = await context.newPage();
      await missing.setViewportSize({ width: 320, height: 480 });
      missing.on("pageerror", (error) => failures.push(error.message));
      state.failCatalog = true;
      await missing.goto(origin + "/" + missingListingId);
      await missing.getByRole("alert").filter({ hasText: "Couldn’t load this listing right now." }).waitFor();
      assert.equal(await missing.getByRole("button", { name: "Find another photo", exact: true }).count(), 0);
      state.failCatalog = false;
      await missing.getByRole("button", { name: "Retry listing", exact: true }).press("Enter");
      await missing.getByRole("alert").filter({ hasText: "Photo unavailable" }).waitFor();
      assert.equal(await missing.getByRole("button", { name: "Retry listing", exact: true }).count(), 0);
      assert.equal(await missing.getByRole("button", { name: "Report photo page problem privately", exact: true }).count(), 0);
      assert.equal(await missing.getByRole("button", { name: "Save product", exact: true }).count(), 0);
      const explore = missing.getByRole("button", { name: "Find another photo", exact: true });
      if (listingRetryKeyboardFocus) await explore.and(missing.locator(":focus")).waitFor({ timeout: 4_000 });
      const target = await explore.boundingBox();
      assert.ok(target && target.height >= 44 && target.x >= 0 && target.x + target.width <= 320);
      await explore.press("Enter");
      await missing.waitForURL(origin + "/search");
      await missing.getByPlaceholder("Photos, creators, categories, brands", { exact: true }).waitFor();
      await missing.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      assert.equal(state.saveWrites, 0);
      await missing.close();
      assert.deepEqual(failures, []);
      return;
    }
    if (browseBackSmoke) {
      for (const [path, label, fallback] of [
        ["/category/accessories", "Back from category", "/categories"],
        ["/brand/" + encodeURIComponent(sellerName), "Back from brand", "/search"],
        ["/seller/" + sellerId, "Back from creator", "/search"],
      ]) {
        const fresh = await context.newPage();
        fresh.on("pageerror", (error) => failures.push(error.message));
        await fresh.goto(origin + path);
        await fresh.getByRole("button", { name: label, exact: true }).click();
        await fresh.waitForURL(origin + fallback);
        await fresh.close();
      }
      await page.goto(origin + "/search");
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill("jewelry");
      await visibleText("Accessories").click();
      await page.waitForURL(origin + "/category/accessories");
      await page.getByRole("button", { name: "Back from category", exact: true }).click();
      await page.waitForURL(origin + "/search");
      assert.deepEqual(failures, []);
      return;
    }
    if (listingMobileSmoke) {
      state.relatedPriceCoverage = true;
      const publicStory = "The fabric looks better in afternoon light.";
      const protectedStory = "Withheld photo story fixture.";
      if (relatedCaptionPreview) {
        state.relatedPublicStory = publicStory;
        state.relatedProtectedStory = protectedStory;
      }
      state.relatedThumbnailUri = origin + [...commercePhotos.keys()][0];
      state.relatedBrokenThumbnailUri = origin + "/fixture-related-missing.png";
      state.relatedProtectedThumbnailUri = stage + "/storage/v1/object/public/product-images/synthetic/synthetic.png";
      if (photoRecoveryJourney) {
        await signInFromProfile();
        state.retryPhotoEnabled = true;
        state.retryPhotoFailures = Number.MAX_SAFE_INTEGER;
      }
      let thumbnailRecovered = false;
      let brokenThumbnailRequests = 0;
      let protectedThumbnailRequests = 0;
      page.on("request", (request) => {
        if (request.url() === state.relatedProtectedThumbnailUri) protectedThumbnailRequests++;
      });
      let releaseRelatedThumb;
      const relatedThumbHold = new Promise((resolve) => { releaseRelatedThumb = resolve; });
      testContext.after(releaseRelatedThumb);
      await page.route((url) => url.href === state.relatedBrokenThumbnailUri, async (route) => {
        brokenThumbnailRequests++;
        if (heldRelatedThumbJourney && brokenThumbnailRequests === 1) {
          await relatedThumbHold;
          // This late success belongs to the expired thumbnail only.
          await route.fulfill({ status: 200, contentType: "image/png", body: commercePhotos.get([...commercePhotos.keys()][1]) })
            .catch(() => {});
          return;
        }
        return route.fulfill(thumbnailRecovered
          ? { status: 200, contentType: "image/png", body: commercePhotos.get([...commercePhotos.keys()][1]) }
          : { status: 404, body: "", headers: { "cache-control": "no-store" } });
      });
      const thumbnailStarted = heldRelatedThumbJourney
        ? page.waitForRequest((request) => request.url() === state.relatedBrokenThumbnailUri) : null;
      const brokenThumbnail = heldRelatedThumbJourney ? null
        : page.waitForResponse((reply) => reply.url() === state.relatedBrokenThumbnailUri);
      await page.setViewportSize({ width: 320, height: 320 });
      const save = page.getByRole("button", { name: "Save product", exact: true });
      await page.goto(origin + "/" + productId, heldRelatedThumbJourney ? { waitUntil: "domcontentloaded" } : undefined);
      await visibleText(fixtureTitle).waitFor();
      const relatedHeading = page.getByRole("heading", { name: "Related posts", exact: true });
      await relatedHeading.waitFor();
      const sourceHeading = page.getByRole("heading", { name: "Optional product source", exact: true });
      await sourceHeading.waitFor();
      assert.equal(await relatedHeading.evaluate((node) => {
        const source = [...document.querySelectorAll('[role="heading"], h1, h2, h3')].find(
          (element) => element.textContent === "Optional product source");
        return !!source && !!(node.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING);
      }), true, "related community photos precede the external source in reading order");
      await visibleText(`External site: ${new URL(origin).host}`).waitFor();
      assert.equal(state.shopClicks, 0, "showing an optional source does not record a handoff");
      const related = page.getByRole("button", { name: `Open related listing: ${otherFixtureTitle}`, exact: true });
      const unpriced = page.getByRole("button", { name: "Open related listing: Fixture Related Without Price", exact: true });
      await related.getByText("$18.25", { exact: true }).waitFor();
      const descriptions = await related.evaluate((row) =>
        (row.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean)
          .map((id) => document.getElementById(id)?.textContent));
      assert.deepEqual(descriptions, relatedCaptionPreview ? [publicStory, "$18.25"] : ["$18.25"],
        "screen readers get the same public caption and price shown on the row");
      if (relatedCaptionPreview) await related.getByText(publicStory, { exact: true }).waitFor();
      await unpriced.waitFor();
      await related.locator("img").waitFor();
      await page.waitForFunction((src) => [...document.images].some((image) =>
        image.src === src && image.complete && image.naturalWidth === 320), state.relatedThumbnailUri);
      if (heldRelatedThumbJourney) {
        await thumbnailStarted;
        try {
          assert.ok(await unpriced.locator("img").count() > 0, "the initial thumbnail has not settled");
          await unpriced.locator("img").waitFor({ state: "hidden", timeout: 19_000 });
        } finally {
          releaseRelatedThumb();
        }
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await unpriced.locator("img").count(), 0, "an expired response cannot restore the thumbnail");
      } else {
        assert.equal((await brokenThumbnail).status(), 404, "the missing public fixture actually attempted to load");
        await unpriced.locator("img").waitFor({ state: "hidden" });
      }
      assert.equal(await unpriced.getByText("Couldn’t load this photo.", { exact: true }).count(), 0);
      const protectedRow = page.getByRole("button", { name: "Open related listing: Fixture Related With Private Photo", exact: true });
      await protectedRow.waitFor();
      assert.equal(await protectedRow.locator("img").count(), 0, "a protected image is not used as a thumbnail");
      assert.equal(await protectedRow.getByText(protectedStory, { exact: true }).count(), 0);
      assert.equal(await protectedRow.getAttribute("aria-describedby"), null);
      assert.equal(await related.count(), 1, "the same title and store destination must not appear twice");
      assert.equal(await unpriced.getByText("Price not listed", { exact: true }).count(), 0);
      assert.equal(await unpriced.getAttribute("aria-describedby"), null);
      assert.equal(await unpriced.getByText(/\$/).count(), 0);
      if (photoRecoveryJourney) {
        const retry = page.getByRole("button", { name: "Retry photo", exact: true });
        await retry.waitFor();
        state.retryPhotoFailures = state.retryPhotoReads;
        await retry.press("Enter");
        const primaryPhoto = page.getByRole("img", { name: `Post photo: ${fixtureTitle}`, exact: true });
        await primaryPhoto.and(page.locator(":focus")).waitFor();
        assert.equal(brokenThumbnailRequests, 1, "recovering the main photo does not re-fetch a failed related thumbnail");
      }
      if (relatedThumbRecovery) {
        // Continue using the existing details action; no extra request is
        // made before the viewer asks to refresh, or for a healthy sibling.
        assert.equal(brokenThumbnailRequests, 1);
        const healthyImage = await related.locator("img").elementHandle();
        const check = page.getByRole("button", { name: "Check optional source link", exact: true });
        const waitForThumbnail = () => page.waitForResponse((reply) => reply.url() === state.relatedBrokenThumbnailUri);
        const [retryFailed] = await Promise.all([waitForThumbnail(), check.press("Enter")]);
        assert.equal(retryFailed.status(), 404);
        await unpriced.locator("img").waitFor({ state: "hidden" });
        assert.equal(brokenThumbnailRequests, 2, "one retry even when the thumbnail still fails");
        thumbnailRecovered = true;
        const [retryRecovered] = await Promise.all([waitForThumbnail(), check.press("Enter")]);
        assert.equal(retryRecovered.status(), 200);
        await page.waitForFunction((src) => [...document.images].some((image) =>
          image.src === src && image.complete && image.naturalWidth > 0), state.relatedBrokenThumbnailUri);
        await visibleText("Source link refreshed. The external site wasn’t opened.").waitFor();
        await check.and(page.locator(":focus")).waitFor();
        assert.equal(await related.locator("img").evaluate((node, original) => node === original, healthyImage), true);
        await check.press("Enter");
        await check.and(page.locator(":focus")).waitFor();
        assert.equal(brokenThumbnailRequests, 3, "an already recovered thumbnail is not retried again");
        assert.equal(protectedThumbnailRequests, 0, "refresh never requests the protected photo");
        assert.equal(state.shopClicks, 0);
        assert.equal(state.saveWrites, 0);
        if (photoRecoveryJourney) {
          // A newly covered photo must drop out on the next catalog read,
          // without another read of its previously public thumbnail.
          state.previouslyFailedRelatedNowCovered = true;
          await check.press("Enter");
          await unpriced.waitFor({ state: "hidden" });
          assert.equal(brokenThumbnailRequests, 3);
          assert.equal(await visibleText("Withheld previously public story fixture.").count(), 0);
          const relatedId = await related.getAttribute("id");
          assert.ok(relatedId);
          await related.press("Enter");
          await page.waitForURL(origin + "/" + otherProductId);
          await page.getByRole("heading", { name: otherFixtureTitle, exact: true }).waitFor();
          await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
          await related.and(page.locator(":focus")).waitFor();
          assert.equal(state.saveWrites + state.likeWrites + state.shopClicks, 0);
          const response = page.waitForResponse((reply) => new URL(reply.url()).pathname === "/rest/v1/product_saves" &&
            reply.request().method() === "POST");
          await save.press("Enter");
          assert.equal((await response).status(), 201);
          const saved = page.getByRole("button", { name: "Remove saved product", exact: true });
          await saved.waitFor();
          await page.reload();
          await saved.waitFor();
          assert.equal(state.saveWrites, 1);
          assert.equal(state.likeWrites + state.shopClicks, 0);
          assert.equal(protectedThumbnailRequests, 0);
          assert.deepEqual(failures, []);
          return;
        }
      }
      await related.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" }));
      const relatedBefore = await related.boundingBox();
      const previousRelatedId = await related.getAttribute("id");
      assert.ok(previousRelatedId && relatedBefore);
      await related.press("Enter");
      await page.waitForURL(origin + "/" + otherProductId);
      await page.getByRole("button", { name: "Back from listing", exact: true }).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.waitForFunction((targetId) => document.activeElement?.id === targetId, previousRelatedId);
      const relatedAfter = await related.boundingBox();
      assert.ok(relatedAfter && Math.abs(relatedAfter.y - relatedBefore.y) <= 2, "Back must retain the spot in related listings");
      const departmentLink = page.getByRole("button", { name: "Browse category: Accessories", exact: true });
      const departmentFocusId = await departmentLink.getAttribute("id");
      assert.ok(departmentFocusId);
      await departmentLink.press("Enter");
      await page.waitForURL(origin + "/category/accessories");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("button", { name: "Back from category", exact: true }).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.waitForFunction((targetId) => document.activeElement?.id === targetId, departmentFocusId);
      const sellerLink = page.getByRole("button", { name: "View creator profile", exact: true });
      const detailSellerId = await sellerLink.getAttribute("id");
      assert.ok(detailSellerId);
      await sellerLink.press("Enter");
      await page.waitForURL(origin + "/seller/" + sellerId);
      await page.getByRole("button", { name: "Back from creator", exact: true }).press("Enter");
      await page.waitForURL(origin + "/" + productId);
      await page.waitForFunction((targetId) => document.activeElement?.id === targetId, detailSellerId);
      const actions = [
        ["Seller", sellerLink],
        ["Category", departmentLink],
        ["Open Link", page.getByRole("button", { name: "Open Link", exact: true })],
        ["Like", page.getByRole("button", { name: "Like product", exact: true })],
        ["Save", save],
        ["Related listing", related],
        ["Share", page.getByRole("button", { name: "Share store link", exact: true })],
        ["Back", page.getByRole("button", { name: "Back from listing", exact: true })],
      ];
      // Simulate larger text while keeping the same narrow viewport.
      for (const [, button] of actions) {
        await button.evaluate((node) => {
          for (const label of node.querySelectorAll("div, span")) {
            if (label instanceof HTMLElement && label.childElementCount === 0) label.style.fontSize = "24px";
          }
        });
      }
      for (const [label, button] of actions) {
        await button.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" }));
        const box = await button.boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= 320, `${label} must scroll fully into the viewport`);
        assert.ok(box.x >= 0 && box.x + box.width <= 320, `${label} must fit across the viewport`);
        assert.ok(box.height >= 44, `${label} must preserve a full-height touch target`);
      }
      await page.getByRole("button", { name: "Back from listing" }).click();
      await page.waitForURL(origin + "/");
      const options = page.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
      await options.press("Enter");
      const feedActions = [
        ["Feed Like", page.getByRole("button", { name: "Like product", exact: true }).first()],
        ["Feed Save", page.getByRole("button", { name: /^(Save product|Remove from saved)$/ }).first()],
        ["Where to find it", page.getByRole("button", { name: /^Open external product page on / }).first()],
        ["Listing options", page.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true })],
      ];
      await feedActions[2][1].getByText("Where to find it", { exact: true }).evaluate((label) => { label.style.fontSize = "24px"; });
      for (const [label, button] of feedActions) {
        await button.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" }));
        const box = await button.boundingBox();
        assert.ok(box && box.height >= 44 && box.width >= 44, `${label} must have its own tap target`);
        assert.ok(box.x >= 0 && box.x + box.width <= 320, `${label} must fit across the Feed`);
      }
      const longPrice = "Call the seller for current pricing and shipping options before ordering";
      state.firstListingPrice = longPrice;
      await page.reload();
      const feedCard = page.getByTestId(`feed-listing-${productId}`);
      const price = feedCard.getByText(longPrice, { exact: true });
      const title = feedCard.getByText(fixtureTitle, { exact: true });
      await price.waitFor();
      await price.evaluate((label) => { label.style.fontSize = "24px"; });
      const [priceBounds, titleBounds] = await Promise.all([price.boundingBox(), title.boundingBox()]);
      assert.ok(priceBounds && titleBounds, "both title and price remain available");
      assert.ok(priceBounds.y >= titleBounds.y + titleBounds.height, "large legacy price moves beneath the title");
      assert.ok(priceBounds.x >= 0 && priceBounds.x + priceBounds.width <= 320, "price is bounded by the viewport");
      const priceHint = await feedCard.getByRole("button", { name: `View ${fixtureTitle}`, exact: true }).evaluate((button) =>
        document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent);
      assert.equal(priceHint, longPrice, "the full price remains accessible");

      state.firstListingPrice = "   ";
      await page.reload();
      await title.waitFor();
      assert.equal(await feedCard.getByText("Price not listed", { exact: true }).count(), 0);
      const missingPriceHint = await feedCard.getByRole("button", { name: `View ${fixtureTitle}`, exact: true }).evaluate((button) =>
        document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent);
      assert.equal(missingPriceHint, undefined);
      await feedCard.getByRole("button", { name: `View ${fixtureTitle}`, exact: true }).click();
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("heading", { name: fixtureTitle, exact: true }).waitFor();
      assert.equal(await page.getByTestId("listing-main-price").count(), 0);
      await page.getByRole("button", { name: "Open Link", exact: true }).waitFor();
      await page.goto(origin + "/search");
      await page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true }).click();
      await page.waitForURL(origin + "/" + productId);
      await page.getByRole("button", { name: "Back from listing" }).click();
      await page.waitForURL(origin + "/search");

      state.firstListingCategory = "watch and bags";
      await page.goto(origin + "/" + productId);
      await visibleText("Category: watch and bags").waitFor();
      assert.equal(await page.getByRole("button", { name: /^Browse category:/ }).count(), 0);
      state.firstListingWithoutSeller = true;
      await page.goto(origin);
      const catalogCard = page.getByTestId(`feed-listing-${productId}`);
      const catalogLabel = catalogCard.getByText("Catalog listing", { exact: true });
      await catalogLabel.waitFor();
      assert.equal(await catalogLabel.evaluate((label) => label.closest('[role="button"], button, a')), null,
        "a catalog-only label is not an unavailable creator button");
      assert.equal(await catalogCard.getByRole("button", { name: /profile$/ }).count(), 0);
      await catalogCard.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true }).press("Enter");
      await catalogCard.getByRole("button", { name: /^Open external product page on / }).waitFor();
      // Repeat in a new tab so no previously loaded route can supply back history.
      const coldPage = await context.newPage();
      coldPage.on("pageerror", (error) => failures.push(error.message));
      await coldPage.goto(origin + "/" + missingListingId);
      await coldPage.getByText("Photo unavailable", { exact: true }).waitFor();
      await coldPage.getByRole("button", { name: "Back from listing" }).click();
      await coldPage.waitForURL(origin + "/");
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (onboardingResumeSmoke) {
      await page.setViewportSize({ width: 320, height: 560 });
      await page.goto(origin + "/upload");
      await page.getByRole("button", { name: "Sign In", exact: true }).click();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      const onboardingUrl = (url) => url.pathname === "/onboarding" && url.searchParams.get("upload") === "1";
      await page.waitForURL(onboardingUrl);
      const categoriesHeading = page.getByRole("heading", { name: "What are you into?", exact: true });
      await categoriesHeading.waitFor();
      await visibleText("Step 1 of 3").waitFor();
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      const assertOneProgressSave = async (label, verifyLocked) => {
        const progressRoute = (url) => url.pathname === "/rest/v1/user_taste_onboarding";
        let release;
        const continueRequest = new Promise((resolve) => { release = resolve; });
        let markRequested;
        const requested = new Promise((resolve) => { markRequested = resolve; });
        let count = 0;
        const hold = async (route) => {
          if (route.request().method() === "POST") {
            count++;
            markRequested();
            await continueRequest;
          }
          await route.fallback();
        };
        const next = page.getByRole("button", { name: label, exact: true });
        await page.route(progressRoute, hold);
        try {
          await next.evaluate((button) => { button.click(); button.click(); });
          await visibleText("Saving picks…").waitFor();
          await requested;
          assert.equal(await next.isDisabled(), true);
          await verifyLocked();
          assert.equal(count, 1);
        } finally {
          release();
          await page.unroute(progressRoute, hold);
        }
      };
      await assertOneProgressSave("Continue to product picks", async () => {
        assert.equal(await page.getByRole("button", { name: /^Deselect / }).first().isDisabled(), true);
      });
      const picksHeading = page.getByRole("heading", { name: "Pick what catches your eye.", exact: true });
      await picksHeading.waitFor();
      await visibleText("Step 2 of 3").waitFor();
      assert.equal(await picksHeading.evaluate((node) => node === document.activeElement), true);
      const firstPick = page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true });
      assert.equal(await firstPick.getAttribute("aria-pressed"), "false");
      await firstPick.press("Enter");
      assert.equal(await page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true }).getAttribute("aria-pressed"), "true");
      await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
      await assertOneProgressSave("Continue to summary", async () => {
        assert.equal(await page.getByRole("button", { name: "Back to categories", exact: true }).isDisabled(), true);
        assert.equal(await page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true }).isDisabled(), true);
      });
      const summaryHeading = page.getByRole("heading", { name: "Your Penchant is taking shape.", exact: true });
      await summaryHeading.waitFor();
      await visibleText("Step 3 of 3").waitFor();
      assert.equal(await summaryHeading.evaluate((node) => node === document.activeElement), true);
      await visibleText("2 photos").waitFor();
      await page.getByRole("button", { name: "Back to product picks", exact: true }).press("Enter");
      await picksHeading.waitFor();
      assert.equal(await picksHeading.evaluate((node) => node === document.activeElement), true);
      await visibleText("2 picked").waitFor();
      assert.equal(state.onboardingCompletions, 0);

      state.fillOnboardingCatalog = true;
      await page.reload();
      await page.waitForURL(onboardingUrl);
      await page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("button", { name: `Deselect ${otherFixtureTitle}`, exact: true }).waitFor();
      assert.equal(await page.getByRole("button", { name: /^(Select|Deselect) / }).count(), 24);
      await visibleText("Pick at least 5 — 3 to go").waitFor();
      assert.equal(state.onboardingCompletions, 0);
      state.fillOnboardingCatalog = false;
      await page.reload();
      await page.waitForURL(onboardingUrl);
      await page.getByRole("button", { name: `Deselect ${fixtureTitle}`, exact: true }).waitFor();
      await page.getByRole("button", { name: `Deselect ${otherFixtureTitle}`, exact: true }).waitFor();
      await visibleText("2 picked").waitFor();
      await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
      await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      await page.waitForURL(origin + "/upload");
      assert.equal(await page.getByPlaceholder("e.g. The lamp over my workbench").inputValue(), "");
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (onboardingRecoverySmoke) {
      state.failCatalog = true;
      await page.goto(origin + "/sign-in");
      const next = (name) => page.getByRole("button", { name, exact: true });
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await next("Sign in").click();
      await page.waitForURL(origin + "/onboarding");
      await visibleText("What are you into?").waitFor();
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      state.failNextOnboardingProgress = true;
      await next("Continue to product picks").click();
      const draftWarning = page.getByRole("alert").filter({ hasText: "this step couldn’t be saved" });
      await draftWarning.waitFor();
      assert.equal(state.onboardingProgressFailures, 1);
      assert.equal(state.onboardingProgress, null);
      await visibleText("Couldn’t load product picks.").waitFor();
      assert.equal(await next("Continue to summary").isDisabled(), true);
      assert.equal(state.onboardingCompletions, 0);

      state.failCatalog = false;
      await next("Retry product picks").click();
      await next(`Select ${fixtureTitle}`).click();
      await next(`Select ${otherFixtureTitle}`).click();
      await visibleText("2 picked").waitFor();
      await next("Continue to summary").click();
      await visibleText("2 photos").waitFor();
      await draftWarning.waitFor({ state: "hidden" });
      assert.equal(state.onboardingProgress.selected_categories.length, 3);
      assert.deepEqual(new Set(state.onboardingProgress.selected_product_ids), new Set([productId, otherProductId]));
      state.failOnboardingCompletion = true;
      await next("Enter PENCHANT").evaluate((button) => { button.click(); button.click(); });
      await visibleText("Couldn’t finish setup. Your picks are still here. Try again.").waitFor();
      assert.equal(state.onboardingCompletionAttempts, 1);
      assert.equal(state.onboardingCompletions, 0);
      await visibleText("2 photos").waitFor();

      await next("Enter PENCHANT").click();
      await page.waitForURL(origin + "/");
      assert.equal(state.onboardingCompletionAttempts, 2);
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (onboardingStateRetrySmoke) {
      const setupLogs = [];
      page.on("console", (message) => {
        if (message.text().startsWith("[PENCHANT Staging setup]")) setupLogs.push(message.text());
      });
      state.failEligibilityRead = true;
      if (stagingSetupDiagnosticSmoke) state.strictOnboardingProductMinimum = true;
      const listingUrl = origin + "/" + productId;
      await page.goto(listingUrl);
      await page.getByRole("button", { name: "Save product", exact: true }).click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("listing") === productId);
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();

      const cannotCheck = visibleText("Couldn’t check your setup status.");
      const retry = page.getByRole("button", { name: "Retry setup check", exact: true });
      await cannotCheck.waitFor();
      assert.equal(state.onboardingCompletions, 0);
      state.failEligibilityRead = false;
      if (stagingSetupDiagnosticSmoke) state.setupStateErrorCode = "PGRST205";
      state.failSetupStateRead = true;
      const failedState = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/rest/v1/user_taste_onboarding" &&
        response.status() === (stagingSetupDiagnosticSmoke ? 404 : 503));
      const diagnostic = stagingSetupDiagnosticSmoke ? page.waitForEvent("console", {
        predicate: (msg) => msg.text() === "[PENCHANT Staging setup] profile: OK; progress: schema mismatch",
      }) : Promise.resolve();
      await retry.click();
      await failedState;
      await diagnostic;
      await cannotCheck.waitFor();
      if (!stagingSetupDiagnosticSmoke) {
        assert.deepEqual(setupLogs, [], "do not log staging setup diagnostics on other environments");
      } else {
        assert.ok(setupLogs.includes("[PENCHANT Staging setup] profile: OK; progress: schema mismatch"));
        assert.ok(setupLogs.every((line) => !line.includes("Synthetic setup state internal detail") && !line.includes(testerEmail)));
      }
      assert.equal(state.onboardingCompletions, 0);
      state.failSetupStateRead = false;
      await retry.click();
      await page.waitForURL((url) => url.pathname === "/onboarding" && url.searchParams.get("listing") === productId);
      await cannotCheck.waitFor({ state: "hidden" });
      await visibleText("What are you into?").waitFor();
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
      await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
      if (stagingSetupDiagnosticSmoke) {
        const choices = page.getByRole("button", { name: /^Select Fixture / });
        for (let i = 0; i < 5; i++) await choices.first().press("Enter");
      } else {
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
      }
      await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
      await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      await page.waitForURL(listingUrl);
      assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (stagingGuestCreator) {
      state.denyGuestCatalog = true;
      const sellerUrl = origin + "/seller/" + sellerId;
      const button = (name) => page.getByRole("button", { name, exact: true });
      await page.goto(sellerUrl);
      const gate = page.getByRole("alert").filter({ hasText: "Sign in to see this creator’s photos" });
      await gate.waitFor();
      assert.equal(await button("Retry creator").count(), 0, "a sign-in gate is not an outage");
      assert.equal(await button(`Open ${fixtureTitle}`).count(), 0);
      await button("Sign in").press("Enter");
      await page.waitForURL(origin + "/sign-in?seller=" + sellerId);
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await button("Sign in").press("Enter");
      await page.waitForURL(sellerUrl);
      await button(`Open ${fixtureTitle}`).waitFor();
      await gate.waitFor({ state: "hidden" });
      assert.equal(state.followWrites, 0);
      state.failSellerProfile = true;
      await page.reload();
      await page.getByRole("alert").filter({ hasText: "Couldn’t load this creator" }).waitFor();
      assert.equal(await gate.count(), 0, "a signed-in read error never becomes a sign-in prompt");
      state.failSellerProfile = false;
      await button("Retry creator").press("Enter");
      await button(`Open ${fixtureTitle}`).waitFor();
      await button("Back from creator").press("Enter");
      await page.getByRole("tab", { name: /Profile$/ }).waitFor();
      assert.notEqual(page.url(), sellerUrl);
      assert.equal(state.signIns, 1);
      assert.equal(state.followWrites + state.saveWrites + state.shopClicks, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (sellerReturnSmoke) {
      const sellerUrl = origin + "/seller/" + sellerId;
      await page.goto(sellerUrl);
      const followSeller = page.getByRole("button", { name: "Follow creator", exact: true });
      await followSeller.click();
      await page.waitForURL((url) => url.pathname === "/sign-in" && url.searchParams.get("seller") === sellerId);
      await visibleText("After signing in, you’ll return to this seller.").waitFor();
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      if (guestOnboardingReturnSmoke) {
        const onboardingSeller = (url) => url.pathname === "/onboarding" && url.searchParams.get("seller") === sellerId;
        await page.waitForURL(onboardingSeller);
        await page.reload();
        await page.waitForURL(onboardingSeller);
        await visibleText("What are you into?").waitFor();
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true }).click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
      }
      await page.waitForURL(sellerUrl);
      await followSeller.waitFor();
      if (guestOnboardingReturnSmoke) assert.equal(state.onboardingCompletions, 1);
      assert.equal(state.signIns, 1);
      assert.equal(state.followAttempts, 0, "sign-in must not perform a follow");
      assert.equal(state.followWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    if (guestListingReturnSmoke) {
      const signInForListing = (url) =>
        url.pathname === "/sign-in" && url.searchParams.get("listing") === productId;
      state.singleListingOnboarding = sparseOnboardingSmoke;
      await page.goto(origin);
      const card = page.getByTestId(`feed-listing-${productId}`);
      await card.getByRole("button", { name: "Save product", exact: true }).click();
      await page.waitForURL(signInForListing);
      await visibleText("After signing in, you’ll return to this listing.").waitFor();
      assert.equal(state.saveWrites, 0);

      await page.goto(origin + "/" + productId);
      await page.getByRole("button", { name: "Save product", exact: true }).click();
      await page.waitForURL(signInForListing);
      await page.getByPlaceholder("Email", { exact: true }).fill(testerEmail);
      const password = page.getByPlaceholder("Password", { exact: true });
      const submit = page.getByRole("button", { name: "Sign in", exact: true });
      await password.fill("offline-wrong-password");
      const authReply = () => page.waitForResponse((r) =>
        r.url() === origin + "/auth/v1/token?grant_type=password" && r.request().method() === "POST");
      const [denied] = await Promise.all([authReply(), submit.click()]);
      assert.equal(denied.status(), 400);
      await page.getByRole("alert").filter({ hasText: "Couldn’t sign in. Check your email and password, then try again." }).waitFor();
      assert.ok(signInForListing(new URL(page.url())));
      assert.equal(state.saveWrites, 0);
      await password.fill(testerPassword);
      const [accepted] = await Promise.all([authReply(), submit.click()]);
      assert.equal(accepted.status(), 200);
      if (guestOnboardingReturnSmoke) {
        const isOnboardingForListing = (url) =>
          url.pathname === "/onboarding" && url.searchParams.get("listing") === productId;
        await page.waitForURL(isOnboardingForListing);
        await page.reload();
        await page.waitForURL(isOnboardingForListing);
        await visibleText("What are you into?").waitFor();
        assert.equal(state.saveWrites, 0);
        for (let i = 0; i < 3; i++) await page.getByRole("button", { name: /^Select / }).first().click();
        await page.getByRole("button", { name: "Continue to product picks", exact: true }).click();
        await page.getByRole("button", { name: `Select ${fixtureTitle}`, exact: true }).click();
        const secondListing = page.getByRole("button", { name: `Select ${otherFixtureTitle}`, exact: true });
        if (sparseOnboardingSmoke) assert.equal(await secondListing.count(), 0);
        else await secondListing.click();
        await page.getByRole("button", { name: "Continue to summary", exact: true }).click();
        await page.getByRole("button", { name: "Enter PENCHANT", exact: true }).click();
        await page.waitForURL(origin + "/" + productId);
        assert.equal(state.onboardingCompletions, 1);
        assert.equal(state.saveWrites, 0, "onboarding must not save the listing");
      }
      await page.waitForURL(origin + "/" + productId);
      assert.equal(state.signIns, 1);
      assert.equal(state.saveWrites, 0, "sign-in must not resume an implicit write");

      const [saved] = await Promise.all([
        page.waitForResponse((r) => r.url() === origin + "/rest/v1/product_saves" && r.request().method() === "POST"),
        page.getByRole("button", { name: "Save product", exact: true }).click(),
      ]);
      assert.equal(saved.status(), 201);
      await page.getByRole("button", { name: "Remove saved product", exact: true }).waitFor();
      assert.equal(state.saveWrites, 1);
      assert.deepEqual(failures, []);
      return;
    }
    await page.goto(`${origin}/profile`);
    await page.getByText("You’re not signed in.", { exact: true }).waitFor();
    await page.getByText("Sign In", { exact: true }).click();
    await page.getByPlaceholder("Email", { exact: true }).fill(
      sellerIndexTrialSmoke ? "penchant-staging-search-viewer@example.com" : testerEmail
    );
    await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
    const [signInResponse] = await Promise.all([
      page.waitForResponse((response) =>
        response.url() === `${origin}/auth/v1/token?grant_type=password` &&
        response.request().method() === "POST"),
      page.getByRole("button", { name: "Sign in", exact: true }).click(),
    ]);
    assert.equal(signInResponse.status(), 200);
    await page.waitForURL(`${origin}/profile`);
    if (savedUnavailableSmoke) {
      const saved = page.getByRole("button", { name: `Open Café Trail Pack`, exact: true });
      const other = page.getByRole("button", { name: `Open Fixture Reading Lamp`, exact: true });
      const someUnavailable = visibleText("Some saved photos aren’t available.");
      const allUnavailable = visibleText("Your saved photos aren’t available");
      const trulyEmpty = visibleText("No saved photos yet");
      const profileUrl = origin + "/profile";
      await page.goto(profileUrl);
      await saved.waitFor();
      await other.waitFor();
      assert.equal(await someUnavailable.count(), 0);
      state.blocked = true;
      await page.reload();
      await someUnavailable.waitFor();
      await other.waitFor();
      assert.equal(await saved.count(), 0);
      assert.equal(await allUnavailable.count(), 0);
      const filter = page.getByPlaceholder("Search Saved", { exact: true });
      await filter.fill("Café");
      await visibleText("No matches in Saved").waitFor();
      await someUnavailable.waitFor();
      assert.equal(await saved.count(), 0, "a filter must not reveal a blocked creator’s photo");
      state.hiddenCatalog = true;
      await page.reload();
      await allUnavailable.waitFor();
      assert.equal(await someUnavailable.count(), 0);
      assert.equal(await trulyEmpty.count(), 0);
      assert.equal(await saved.count(), 0);
      assert.equal(await other.count(), 0);
      assert.equal(await page.getByLabel("0 saved photos", { exact: true }).count(), 0);
      state.failCatalog = true;
      await page.reload();
      await page.getByRole("alert").filter({ hasText: "Couldn’t load Saved right now." }).waitFor();
      assert.equal(await allUnavailable.count(), 0, "an unreadable catalog does not confirm visibility");
      state.failCatalog = false;
      state.hiddenCatalog = false;
      await page.getByRole("button", { name: "Retry Saved", exact: true }).press("Enter");
      await other.waitFor();
      await someUnavailable.waitFor();
      assert.equal(await saved.count(), 0, "catalog retry respects the still-blocked creator");
      state.blocked = false;
      await page.reload();
      await saved.waitFor();
      await other.waitFor();
      assert.equal(await allUnavailable.count(), 0);
      assert.equal(await someUnavailable.count(), 0);
      assert.equal(state.saveWrites, 0);
      assert.equal(state.blockWrites, 0, "this is a read-only fixture change");
      assert.deepEqual(failures, []);
      return;
    }

    if (savedPhotoRetrySmoke) {
      state.retryPhotoEnabled = true;
      state.retryPhotoFailures = Number.MAX_SAFE_INTEGER;
      await page.goto(origin + "/profile");
      const card = page.getByRole("button", { name: "Open Café Trail Pack", exact: true });
      const retry = page.getByRole("button", { name: "Retry photo for Café Trail Pack", exact: true });
      await card.getByText("Couldn’t load this photo.", { exact: true }).waitFor();
      await retry.waitFor();
      assert.equal(await card.getByRole("button", { name: "Retry photo for Café Trail Pack", exact: true }).count(), 0,
        "Retry is not nested inside, or an alias for, opening the photo");
      const bounds = await retry.boundingBox();
      assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44);
      const other = page.getByRole("button", { name: "Open Fixture Reading Lamp", exact: true });
      await other.waitFor();
      assert.equal(await page.getByRole("button", { name: "Retry photo for Fixture Reading Lamp", exact: true }).count(), 0,
        "there is nothing to retry on a post without an attached photo");
      const failedRetry = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/fixture-image-retry.png" && response.status() >= 400);
      await retry.press("Enter");
      await failedRetry;
      await card.getByText("Couldn’t load this photo.", { exact: true }).waitFor();
      await retry.and(page.locator(":focus")).waitFor();
      assert.equal(page.url(), origin + "/profile");
      assert.equal(state.saveWrites, 0);
      state.retryPhotoFailures = state.retryPhotoReads;
      await retry.press("Enter");
      await card.locator('img[src$="/fixture-image-retry.png"]').evaluate((image) => image.decode());
      await retry.waitFor({ state: "hidden" });
      await card.and(page.locator(":focus")).waitFor();
      assert.equal(page.url(), origin + "/profile");
      await page.reload();
      await card.locator('img[src$="/fixture-image-retry.png"]').evaluate((image) => image.decode());
      assert.equal(await retry.count(), 0);
      await other.waitFor();

      // A prolonged unavailable source cannot start an unbounded retry loop.
      const localPhoto = (url) => url.origin === origin && url.pathname === "/fixture-image-retry.png";
      const unavailable = (route) => route.fulfill({
        status: 503, headers: { "Cache-Control": "no-store" }, body: "synthetic photo unavailable",
      });
      await page.route(localPhoto, unavailable);
      try {
        await page.reload();
        await retry.waitFor();
        for (let attempt = 1; attempt <= 2; attempt++) {
          const failed = page.waitForResponse((response) => localPhoto(new URL(response.url())) && response.status() === 503);
          await retry.press("Enter");
          await failed;
          const notice = attempt === 2 ? "This photo is unavailable." : "Couldn’t load this photo.";
          await card.getByText(notice, { exact: true }).waitFor();
        }
        await retry.waitFor({ state: "hidden" });
        await card.and(page.locator(":focus")).waitFor();
        assert.equal(page.url(), origin + "/profile");
        await other.waitFor();
      } finally {
        await page.unroute(localPhoto, unavailable);
      }

      state.moderationPhotoVersion = 1;
      await page.reload();
      await page.getByRole("button", { name: "View anyway", exact: true }).waitFor();
      await card.waitFor();
      assert.equal(state.moderationPhotoReads.length, 0, "retry must not reveal or request covered media");
      assert.equal(await retry.count(), 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }

    if (savedCollectionSmoke) {
      const search = page.getByRole("textbox", { name: "Search saved photos", exact: true });
      const first = page.getByRole("button", { name: "Open Café Trail Pack", exact: true });
      const second = page.getByRole("button", { name: "Open Fixture Reading Lamp", exact: true });
      const unsaved = page.getByRole("button", { name: "Open Unsaved Trail Pack", exact: true });
      await first.waitFor();
      await second.waitFor();
      assert.equal(await unsaved.count(), 0);
      if (savedPrivateListsSmoke) {
        await page.setViewportSize({ width: 320, height: 640 });
        if (createPrivateListFromDetailSmoke) {
          assert.ok(detailPrivateListsSmoke);
          const button = (name) => page.getByRole("button", { name, exact: true });
          const localListName = "Workshop first";
          let attemptedPrivateTransfer = 0;
          await page.route((url) => url.origin === origin && (url.pathname.startsWith("/rest/v1/") ||
            url.pathname.startsWith("/functions/v1/")), (route) => {
            if (/Workshop first/.test(route.request().postData() ?? "") || /Workshop%20first/.test(route.request().url())) attemptedPrivateTransfer++;
            return route.fallback();
          });
          await page.evaluate(() => {
            const set = Storage.prototype.setItem;
            let failOnce = true;
            Storage.prototype.setItem = function(key, value) {
              if (this === sessionStorage && key.startsWith("penchant.saved-photo-lists.v1.") && failOnce) {
                failOnce = false;
                throw new Error("Synthetic on-device list storage interruption");
              }
              return set.call(this, key, value);
            };
          });
          await first.press("Enter");
          await page.waitForURL(origin + "/" + productId);
          await button("Organize in private lists").press("Enter");
          const dialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Organize saved photo", exact: true }) });
          await dialog.getByRole("button", { name: "New list for this photo", exact: true }).press("Enter");
          const editor = dialog.getByRole("textbox", { name: "Name for the new private list", exact: true });
          await editor.and(page.locator(":focus")).waitFor();
          await editor.fill("  " + localListName + "  ");
          const create = dialog.getByRole("button", { name: "Create list and add photo", exact: true });
          await create.press("Enter");
          await dialog.getByRole("alert").filter({ hasText: "Couldn’t change your private lists on this device." }).waitFor();
          assert.equal(await editor.inputValue(), "  " + localListName + "  ", "retry should never require retyping");
          assert.equal(await dialog.getByRole("button", { name: "Remove from list: " + localListName, exact: true }).count(), 0);
          assert.equal(await page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith("penchant.saved-photo-lists.v1."))), false);
          await create.press("Enter");
          await dialog.getByText("Added to " + localListName + ".", { exact: true }).waitFor();
          await dialog.getByRole("button", { name: "Remove from list: " + localListName, exact: true }).waitFor();
          await button("Done organizing").press("Enter");
          await dialog.waitFor({ state: "hidden" });
          await button("Back from listing").press("Enter");
          await page.waitForURL(origin + "/profile");
          await button("Private lists").press("Enter");
          await button("Open private list: " + localListName).press("Enter");
          await first.waitFor();
          await second.waitFor({ state: "hidden" });
          assert.equal(attemptedPrivateTransfer, 0);
          assert.equal(state.saveWrites, 0, "organizing privately must not send a Save change");
          assert.deepEqual(failures, []);
          return;
        }
        let localListName = "Weekend gear";
        const button = (name) => page.getByRole("button", { name, exact: true });
        const toggle = button("Private lists");
        let openList = button("Open private list: " + localListName);
        const all = button("All saved photos");
        const create = button("New private list");
        const choose = button("Organize Café Trail Pack into private lists");
        const dialog = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Organize saved photo", exact: true }) });
        let attemptedTransfer = 0;
        await page.route((url) => url.origin === origin && (url.pathname.startsWith("/rest/v1/") ||
          url.pathname.startsWith("/functions/v1/")), (route) => {
          if (/Weekend gear|Winter kit/.test(route.request().postData() ?? "") || /Weekend%20gear|Winter%20kit/.test(route.request().url())) attemptedTransfer++;
          return route.fallback();
        });
        await toggle.press("Enter");
        await create.press("Enter");
        await page.getByRole("textbox", { name: "Private list name", exact: true }).fill(localListName);
        await button("Create list").press("Enter");
        await openList.waitFor();
        await visibleText("No available photos in this collection").waitFor();
        assert.equal(await first.count(), 0);
        assert.equal(await second.count(), 0);
        await all.press("Enter");
        if (detailPrivateListsSmoke) {
          await first.press("Enter");
          await page.waitForURL((url) => url.pathname !== "/profile");
          await button("Organize in private lists").press("Enter");
        } else await choose.press("Enter");
        await dialog.waitFor();
        await dialog.getByRole("button", { name: "Done organizing", exact: true }).and(page.locator(":focus")).waitFor();
        await dialog.getByRole("button", { name: "Add to list: " + localListName, exact: true }).press("Enter");
        await dialog.getByRole("button", { name: "Remove from list: " + localListName, exact: true }).waitFor();
        await button("Done organizing").press("Enter");
        await dialog.waitFor({ state: "hidden" });
        if (detailPrivateListsSmoke) {
          await button("Back from listing").press("Enter");
          await page.waitForURL(origin + "/profile");
          await openList.waitFor();
        } else await choose.and(page.locator(":focus")).waitFor();
        await openList.press("Enter");
        await first.waitFor();
        await second.waitFor({ state: "hidden" });
        if (savedPrivateListRename) {
          const rename = button("Rename this list");
          const nameInput = page.getByRole("textbox", { name: "Private list name", exact: true });
          await rename.press("Enter");
          assert.equal(await nameInput.inputValue(), localListName);
          await nameInput.fill("Discarded draft name");
          await button("Cancel rename").press("Enter");
          await openList.waitFor();
          assert.equal(await button("Open private list: Discarded draft name").count(), 0);
          await rename.press("Enter");
          await nameInput.fill("  Winter kit  ");
          await button("Save list name").press("Enter");
          await openList.waitFor({ state: "hidden" });
          localListName = "Winter kit";
          openList = button("Open private list: " + localListName);
          await openList.waitFor();
          assert.equal(await openList.getAttribute("aria-pressed"), "true");
          await first.waitFor();
          assert.equal(await second.count(), 0, "renaming a list does not erase membership");
        }
        await search.fill("reading lamp");
        await visibleText("No matches in Saved").waitFor();
        assert.equal(await first.count(), 0);
        assert.equal(await second.count(), 0);
        await button("Clear saved filters").press("Enter");
        await first.waitFor();
        await second.waitFor();
        await page.reload();
        await toggle.press("Enter");
        await openList.press("Enter");
        await first.waitFor();
        await second.waitFor({ state: "hidden" });
        assert.equal(await openList.getAttribute("aria-pressed"), "true");
        const signOut = button("Sign Out");
        const signIn = async (email) => {
          await button("Sign In").press("Enter");
          await page.getByPlaceholder("Email", { exact: true }).fill(email);
          await page.getByPlaceholder("Password", { exact: true }).fill(testerPassword);
          await button("Sign in").press("Enter");
          await page.waitForURL(origin + "/profile");
          await toggle.press("Enter");
          await create.waitFor();
        };
        await signOut.press("Enter");
        await signIn(commerceBuyerEmail);
        assert.equal(await openList.count(), 0);
        assert.equal(await visibleText("Showing list: " + localListName).count(), 0);
        await signOut.press("Enter");
        await signIn(testerEmail);
        await openList.press("Enter");
        await first.waitFor();
        await second.waitFor({ state: "hidden" });
        await button("Remove this list").press("Enter");
        await visibleText("Remove this list? Your photos will stay in Saved.").waitFor();
        await button("Keep private list").press("Enter");
        await first.waitFor();
        await openList.waitFor();
        await button("Remove this list").press("Enter");
        await button("Delete private list").press("Enter");
        await openList.waitFor({ state: "hidden" });
        await first.waitFor();
        await second.waitFor();
        assert.equal(await unsaved.count(), 0);
        assert.equal(attemptedTransfer, 0);
        assert.equal(state.saveWrites, 0);
        assert.equal(state.savedDeleteAttempts ?? 0, 0);
        assert.deepEqual(failures, []);
        return;
      }
      if (savedActionsSmoke) {
        const holdMutation = async (method, run, during) => {
          let resolveGate;
          const gate = new Promise((resolve) => { resolveGate = resolve; });
          let requests = 0;
          const savePath = (url) => url.origin === origin && url.pathname === "/rest/v1/product_saves";
          const hold = async (route) => {
            if (route.request().method() === method) {
              requests++;
              await gate;
            }
            await route.fallback();
          };
          await page.route(savePath, hold);
          try {
            await run();
            await during();
          } finally {
            resolveGate();
            await page.unroute(savePath, hold);
          }
          return () => requests;
        };
        const remove = page.getByRole("button", { name: "Remove Café Trail Pack from Saved", exact: true });
        const deleteRequests = await holdMutation("DELETE", async () => {
          await remove.focus();
          await remove.evaluate((button) => { button.click(); button.click(); });
        }, async () => {
          await visibleText("Removing from Saved…").waitFor();
          assert.equal(await visibleText("Removed from Saved.").count(), 0);
        });
        await visibleText("Couldn’t remove that item from Saved. Try again.").waitFor();
        assert.equal(await remove.evaluate((node) => node === document.activeElement), true);
        await first.waitFor();
        await second.waitFor();
        assert.equal(state.savedDeleteAttempts, 1);
        assert.equal(deleteRequests(), 1);
        assert.equal(state.savedDeletes, 0);
        assert.equal(state.saveWrites, 0);
        const selectedCategory = page.getByRole("button", { name: "Saved category: Accessories", exact: true });
        await selectedCategory.click();
        await second.waitFor({ state: "hidden" });
        await remove.press("Enter");
        await visibleText("Removed from Saved.").waitFor();
        await first.waitFor({ state: "hidden" });
        await visibleText("No matches in Saved").waitFor();
        assert.equal(await selectedCategory.getAttribute("aria-pressed"), "true");
        assert.equal(await second.count(), 0, "removing the last category item does not widen the filter");
        assert.equal(state.savedDeletes, 1);
        const undo = page.getByRole("button", { name: "Undo", exact: true });
        await undo.waitFor();
        assert.equal(await undo.evaluate((node) => node === document.activeElement), true);
        state.failNextSave = true;
        const restoreRequests = await holdMutation("POST", async () => {
          await undo.evaluate((button) => { button.click(); button.click(); });
        }, async () => {
          await visibleText("Adding back to Saved…").waitFor();
          assert.equal(await undo.getAttribute("aria-busy"), "true");
          assert.equal(await undo.evaluate((node) => node === document.activeElement), true);
          assert.equal(await visibleText("Added back to Saved.").count(), 0);
        });
        await visibleText("Couldn’t undo the removal. Try again.").waitFor();
        assert.equal(restoreRequests(), 1);
        assert.equal(await undo.evaluate((node) => node === document.activeElement), true);
        assert.equal(state.restores, 0);
        await page.keyboard.press("Enter");
        const restored = visibleText("Added back to Saved.");
        await restored.waitFor();
        assert.equal(await restored.evaluate((node) => node === document.activeElement), true);
        await first.waitFor();
        assert.equal(await selectedCategory.getAttribute("aria-pressed"), "true");
        assert.equal(await second.count(), 0);
        await page.getByRole("button", { name: "Clear saved filters", exact: true }).click();
        await second.waitFor();
        await undo.waitFor({ state: "hidden" });
        assert.equal(state.restores, 1);
        assert.equal(state.savedDeleteAttempts, 2);
        assert.deepEqual(new Set(state.savedActionIds), new Set([productId, otherProductId]));
        assert.equal(state.saveWrites, 0);

        // A subsequent isolated read starts with only one bookmark.
        state.savedActionIds = [productId];
        await page.reload();
        await first.waitFor();
        await page.getByLabel("1 saved photo", { exact: true }).waitFor();
        await selectedCategory.press("Enter");
        await remove.press("Enter");
        await visibleText("Removed from Saved.").waitFor();
        await visibleText("No matches in Saved").waitFor();
        await search.waitFor();
        assert.equal(await selectedCategory.getAttribute("aria-pressed"), "true");
        assert.equal(await first.count(), 0);
        await page.getByRole("button", { name: "Clear saved filters", exact: true }).press("Enter");
        await visibleText("No saved photos yet").waitFor();
        const savedHeading = page.getByRole("heading", { name: "Saved", exact: true });
        assert.equal(await savedHeading.evaluate((node) => node === document.activeElement), true);
        await page.getByRole("button", { name: "Browse Feed", exact: true }).waitFor();
        await undo.press("Enter");
        // The optimistic tile can reappear before the fixture has committed Undo.
        await visibleText("Added back to Saved.").waitFor();
        await first.waitFor();
        assert.deepEqual(state.savedActionIds, [productId]);
        assert.equal(await page.getByRole("button", { name: "All saved", exact: true }).getAttribute("aria-pressed"), "true");

        assert.deepEqual(failures, []);
        return;
      }
      await search.fill("cafe trail");
      await first.waitFor();
      await second.waitFor({ state: "hidden" });
      await visibleText("1 of 2").waitFor();
      const home = page.getByRole("button", { name: "Saved category: Home", exact: true });
      await home.click();
      await visibleText("No matches in Saved").waitFor();
      await page.getByRole("button", { name: "Clear saved search", exact: true }).click();
      await second.waitFor();
      await first.waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Clear saved filters", exact: true }).click();
      await first.waitFor();
      await second.waitFor();

      // In a new render after the seller is blocked, even an exact query
      // cannot recover their saved card or expose its category.
      state.blocked = true;
      await page.reload();
      await second.waitFor();
      assert.equal(await page.getByRole("button", { name: "Saved category: Accessories", exact: true }).count(), 0);
      await search.fill("cafe trail");
      await visibleText("No matches in Saved").waitFor();
      assert.equal(await first.count(), 0);
      assert.equal(await unsaved.count(), 0);
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    await page.getByRole("tab", { name: /Feed$/ }).click();
    await page.waitForURL(`${origin}/`);
    await page.getByLabel("For You feed", { exact: true }).waitFor();
    await visibleText(fixtureTitle).waitFor();
    assert.equal(await visibleText("Staging test build").count(), mockStagingHost ? 1 : 0,
      "show the Staging label only on the designated backend");
    const fixtureFeedCard = page.getByTestId(`feed-listing-${productId}`);
    if (photoReplacementSmoke) {
      await page.goto(`${origin}/edit/${otherProductId}`);
      await visibleText("Not allowed").waitFor();
      assert.equal(await page.getByRole("button", { name: "Choose replacement photo", exact: true }).count(), 0);
      await page.goto(`${origin}/edit/${productId}`);
      await visibleText("Replace listing photo").waitFor();
      const titleField = page.getByRole("textbox", { name: taggedReplacement ? "Caption" : "Title", exact: true });
      const choose = async (name) => {
        const [picker] = await Promise.all([
          page.waitForEvent("filechooser"), page.getByRole("button", { name, exact: true }).click(),
        ]);
        await picker.setFiles(combinedPhotoSmoke
          ? { name: "replacement.jpg", mimeType: "image/jpeg", buffer: replacementJpeg }
          : { name: "replacement.png", mimeType: "image/png", buffer: png });
        await visibleText("Replacement selected, not yet saved.").waitFor();
      };
      await choose("Choose replacement photo");
      const back = page.getByRole("button", { name: /Back$/ });
      const discard = page.getByRole("heading", { name: "Discard unsaved changes?", exact: true });
      await back.press("Enter");
      await discard.waitFor();
      await visibleText("Leaving now won’t change the post. The selected replacement photo and any unsaved text edits will be lost.").waitFor();
      await page.getByRole("button", { name: "Keep editing", exact: true }).press("Enter");
      await discard.waitFor({ state: "hidden" });
      await back.and(page.locator(":focus")).waitFor();
      await visibleText("Replacement selected, not yet saved.").waitFor();
      await page.getByRole("button", { name: "Clear replacement selection", exact: true }).press("Enter");
      await visibleText("Replacement selection cleared. The current photo is unchanged.").waitFor();
      assert.deepEqual(replacementCounts, { uploads: 0, requests: 0, commits: 0 });
      assert.equal(photoFixture.ownerUrl, oldPhoto);

      await choose("Choose replacement photo");
      let textWrites = 0;
      const postText = "Saved text; replacement still pending";
      await page.route((url) => url.origin === origin && url.pathname === "/rest/v1/products", (route) => {
        const request = route.request();
        if (request.method() !== "PATCH") return route.fallback();
        const q = new URL(request.url()).searchParams;
        assert.equal(q.get("id"), "eq." + productId);
        assert.equal(q.get("user_id"), "eq." + owner);
        assert.deepEqual(request.postDataJSON(), { title: postText });
        textWrites++;
        return route.fulfill({ status: 200, json: { id: productId, user_id: owner, title: postText } });
      });
      await titleField.fill(postText);
      await page.getByRole("button", { name: "Save changes", exact: true }).press("Enter");
      await visibleText("Post text saved. Your replacement photo is still selected and hasn’t been saved.").waitFor();
      assert.equal(page.url(), origin + "/edit/" + productId);
      assert.equal(textWrites, 1);
      assert.deepEqual(replacementCounts, { uploads: 0, requests: 0, commits: 0 });
      await titleField.fill("Unsaved text edits");
      const savePhoto = page.getByRole("button", { name: "Save replacement photo", exact: true });
      await savePhoto.click();
      await visibleText("Couldn’t upload the replacement. The old photo is still in place. Try again.").waitFor();
      assert.deepEqual(replacementCounts, { uploads: 1, requests: 0, commits: 0 });
      assert.equal(photoFixture.ownerUrl, oldPhoto);
      await savePhoto.evaluate((button) => { button.click(); button.click(); });
      if (replacementLostAck) {
        await visibleText("Couldn’t confirm the replacement. Check the current photo before trying again.").waitFor({ timeout: 12000 });
        if (replacementHeldReceipt) assert.equal(replacementResponseReleased, false, "reconciliation starts before the old response is released");
        assert.equal(await savePhoto.count(), 0, "an unconfirmed replacement cannot be submitted again");
        const check = page.getByRole("button", { name: "Check replacement photo", exact: true });
        await check.press("Enter");
        await visibleText("The latest photo doesn’t confirm this replacement. Nothing was submitted again.").waitFor();
        assert.equal(await savePhoto.count(), 0);
        await check.press("Enter");
        await visibleText("Found the replacement photo. Nothing was saved again.").waitFor();
        assert.equal(await check.count(), 0);
        assert.equal(replacementReadbacks, 2);
        if (replacementHeldReceipt) releaseReplacementResponse();
      } else {
        await visibleText("Replacement photo saved.").waitFor();
      }
      assert.deepEqual(replacementCounts, { uploads: 2, requests: 1, commits: 1 });
      assert.notEqual(photoFixture.ownerUrl, oldPhoto);
      assert.equal(await titleField.inputValue(), "Unsaved text edits");

      if (combinedPhotoSmoke) {
        const savedUrl = photoFixture.ownerUrl;
        const savedPath = new URL(savedUrl).pathname.split("/product-images/")[1];
        assert.ok(savedPath.endsWith(".jpg"));
        previewStatus = 503;
        const productPage = `${origin}/${productId}`;
        await page.goto(productPage);
        await visibleText("Private photo unavailable").waitFor();
        assert.equal(await page.locator('img[src^="blob:"]').count(), 0);
        assert.equal(photoFixture.ownerUrl, savedUrl, "preview outage must not undo the save");
        assert.equal(replacementCounts.commits, 1);
        previewStatus = 200;
        await page.getByRole("button", { name: "Retry photo", exact: true }).click();
        const renderedJpeg = () => page.waitForFunction(() =>
          Array.from(document.images).some((image) =>
            image.src.startsWith("blob:") && image.naturalWidth === 24 && image.naturalHeight === 18));
        await renderedJpeg();
        await page.reload();
        await renderedJpeg();
        assert.ok(replacementPreviewPaths.length >= 3);
        assert.ok(replacementPreviewPaths.every((path) => path === savedPath));
        assert.equal(replacementCounts.commits, 1, "reopening or retrying preview must not resave");
        await page.goto(`${origin}/edit/${productId}`);
        await visibleText("Replace listing photo").waitFor();
        assert.equal(await titleField.inputValue(), fixtureTitle, "saving a photo must not save the draft title");
      }

      const observed = stagingPath(owner).replace("a1.png", "c3.png");
      photoFixture.ownerUrl = observed;
      const loadedObserved = page.waitForResponse(async (response) => {
        if (response.request().method() !== "GET" || new URL(response.url()).pathname !== "/rest/v1/products" ||
          !response.ok()) return false;
        const rows = await response.json().catch(() => null);
        return Array.isArray(rows) && rows.some((photo) => photo.id === productId && photo.image_url === observed);
      });
      await page.getByRole("button", { name: "Refresh post", exact: true }).click();
      await loadedObserved;
      await page.getByRole("button", { name: "Refresh post", exact: true }).and(page.locator(":not([aria-disabled='true'])")).waitFor();
      await choose("Choose replacement photo");
      const concurrent = stagingPath(owner).replace("a1.png", "b2.png");
      photoFixture.ownerUrl = concurrent; // changed again after the new choice
      await savePhoto.click();
      await visibleText("The listing photo changed elsewhere. Reopen this listing and check the current photo before trying again.").waitFor();
      assert.equal(photoFixture.ownerUrl, concurrent);
      assert.equal(await savePhoto.count(), 0);
      assert.deepEqual(replacementCounts, { uploads: 3, requests: 2, commits: 1 });
      assert.deepEqual(replacementBaselines, [oldPhoto, observed], "a new selection uses the visibly refreshed baseline");
      assert.deepEqual(failures, []);
      return;
    }
    if (privatePhotoSmoke) {
      await fixtureFeedCard.locator('img[src^="blob:"]').waitFor();
      await page.waitForFunction(() =>
        [...document.images].some((image) => image.src.startsWith("blob:") && image.naturalWidth === 1));
      await visibleText("Private photo unavailable").waitFor();
      assert.equal(privateReads, 1, "only the owner card requests authenticated photo bytes");

      const retryPhoto = page.getByRole("button", { name: "Retry photo", exact: true });
      const placeholder = visibleText("Private photo unavailable");
      const productPage = `${origin}/${productId}`;
      previewStatus = 503;
      await page.goto(productPage);
      await placeholder.waitFor();
      await retryPhoto.waitFor();
      assert.equal(privateReads, 2, "temporary failure should not start an automatic retry");
      previewStatus = 200;
      await retryPhoto.click();
      await page.waitForFunction(() =>
        [...document.images].some((image) => image.src.startsWith("blob:") && image.naturalWidth === 1));
      assert.equal(privateReads, 3, "one manual retry returns a fresh photo");
      assert.equal(await retryPhoto.count(), 0);

      previewStatus = 503;
      await page.reload();
      await retryPhoto.waitFor();
      const failedRead = () => page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/functions/v1/private-listing-photo" && response.status() === 503);
      await Promise.all([failedRead(), retryPhoto.click()]);
      await retryPhoto.waitFor();
      await Promise.all([failedRead(), retryPhoto.click()]);
      await placeholder.waitFor();
      await retryPhoto.waitFor({ state: "hidden" });
      assert.equal(privateReads, 6, "a failed preview may only be retried twice per screen visit");

      for (const status of [401, 403, 404, 429, 200]) {
        previewStatus = status;
        photoCacheControl = status === 200 ? "private, x-no-store" : "private, no-store";
        await page.reload();
        await placeholder.waitFor();
        assert.equal(await retryPhoto.count(), 0, "denials, missing bytes and invalid 200 responses must not be retried");
        assert.equal(await page.locator('img[src^="blob:"]').count(), 0);
      }
      assert.equal(privateReads, 11);

      // Browser cannot decode a native HEIC selection. A staged upload with
      // a HEIC container header must stop before any Storage request.
      await page.route((url) => url.origin === origin && url.pathname.startsWith("/rest/v1/catalog_"),
        (route) => route.fulfill({ status: 200, json: [] }));
      await page.goto(`${origin}/upload`);
      const draftTitle = page.getByPlaceholder("e.g. The lamp over my workbench");
      await draftTitle.fill("Private HEIC upload fixture");
      await page.getByRole("button", { name: "Category: Home", exact: true }).click();
      await page.getByRole("button", { name: "More details (optional)", exact: true }).press("Enter");
      await page.getByPlaceholder("https://example.com/item").fill("https://fixture-store.example.invalid/item");
      const [chooser] = await Promise.all([page.waitForEvent("filechooser"), visibleText("Photo Library").click()]);
      await chooser.setFiles({
        name: "fixture.heic", mimeType: "image/heic",
        buffer: Buffer.from("00000018667479706d69663100000000686569636d696166", "hex"),
      });
      await visibleText("Photo selected").waitFor();
      await visibleText("Publish to Feed").click();
      await page.getByText(/To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy\.$/).filter({ visible: true }).waitFor();
      await visibleText("The photo wasn’t uploaded. To upload this HEIC photo, use the iPhone app or choose a JPEG or PNG copy. Your draft is still here.").waitFor();
      assert.equal(await draftTitle.inputValue(), "Private HEIC upload fixture");
      assert.deepEqual(failures, []);
      return;
    }
    if (searchBrowseSmoke) {
      const listing = (label) => page.getByRole("button", { name: `Open ${label}`, exact: true });
      const category = (label) => page.getByRole("button", { name: `Browse ${label} category`, exact: true });
      await page.goto(`${origin}/search`);
      const search = page.getByPlaceholder("Photos, creators, categories, brands", { exact: true });
      await search.fill("  FiXtUrE    TrAiL   PaCk ");
      await visibleText("PHOTOS").waitFor();
      await listing(fixtureTitle).waitFor();
      const matches = await page.getByRole("button", { name: /^Open / }).all();
      assert.equal(await matches[0].getAttribute("aria-label"), `Open ${fixtureTitle}`);
      await listing(fixtureTitle).click();
      await page.waitForURL(`${origin}/${productId}`);

      await page.goto(`${origin}/search`);
      const accentListing = listing("Crème Brûlée Dish");
      await search.fill("creme brulee");
      await accentListing.waitFor();
      await listing(fixtureTitle).waitFor({ state: "hidden" });
      await Promise.all([
        page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === origin && url.pathname === "/rest/v1/user_profiles" &&
            Boolean(url.searchParams.get("or")?.includes("burlee"));
        }),
        search.fill("burlée"),
      ]);
      await accentListing.waitFor();
      await search.fill("brxxee");
      await visibleText("No results for “brxxee”").waitFor();
      await accentListing.waitFor({ state: "hidden" });

      if (sellerAccentSmoke) {
        const waitForSellerRpc = (query) => page.waitForResponse((response) => {
          const url = new URL(response.url());
          const expectedRpc = "/rest/v1/rpc/search_sellers_by_name" + (sellerIndexTrialSmoke ? "_index_trial" : "");
          return url.origin === origin && url.pathname === expectedRpc &&
            url.searchParams.get("search_query") === query;
        });

        await Promise.all([waitForSellerRpc("cafe noel"), search.fill("cafe noel")]);
        await visibleText("Café Noël").waitFor();
        await search.fill("zzzz917q");
        await visibleText("No results for “zzzz917q”").waitFor();
        await Promise.all([waitForSellerRpc("cafe noel"), search.fill("Café Noël")]);
        await visibleText("Café Noël").waitFor();
        await Promise.all([waitForSellerRpc("cafe"), search.fill("cafe")]);
        await visibleText("Cafe Imports").waitFor();
        assert.equal(await visibleText("Cafe Imports").count(), 1, "merge should deduplicate seller IDs");
        state.failAccentRead = true;
        const [missingRpc] = await Promise.all([waitForSellerRpc("outfitters"), search.fill("outFITters")]);
        assert.equal(missingRpc.status(), 404);
      } else {
        await search.fill("outFITters");
      }
      await visibleText("BRANDS").waitFor();
      await visibleText("CREATORS").waitFor();
      await listing(fixtureTitle).waitFor();
      await listing(otherFixtureTitle).waitFor({ state: "hidden" });
      const filter = (name) => page.getByRole("button", { name: `Filter results to ${name}`, exact: true });
      await filter("sellers").click();
      await visibleText("CREATORS").waitFor();
      await visibleText("BRANDS").waitFor({ state: "hidden" });
      await listing(fixtureTitle).waitFor({ state: "hidden" });
      await filter("brands").click();
      await visibleText("BRANDS").waitFor();
      await visibleText("CREATORS").waitFor({ state: "hidden" });
      await filter("products").click();
      await listing(fixtureTitle).waitFor();
      await visibleText("BRANDS").waitFor({ state: "hidden" });
      await filter("categories").click();
      await visibleText("No categories match “outfitters”").waitFor();
      await page.getByRole("button", { name: "Show all results", exact: true }).click();
      await visibleText("CREATORS").waitFor();
      await listing(fixtureTitle).waitFor();
      await search.fill("nothing-matches-472");
      await visibleText("No results for “nothing matches 472”").waitFor();
      await page.getByLabel("Clear search", { exact: true }).click();
      await visibleText("EXPLORE").waitFor();
      await search.fill("jewelry");
      await visibleText("Accessories").click();
      await page.waitForURL(`${origin}/category/accessories`);
      await listing(fixtureTitle).waitFor();
      await listing(otherFixtureTitle).waitFor();

      await page.goto(`${origin}/categories`);
      const departments = page.getByPlaceholder("Search categories & departments...", { exact: true });
      await departments.fill("not-a-category");
      await visibleText("No categories match “not-a-category”").waitFor();
      await visibleText("Clear Filter").click();
      await category("Electronics").waitFor();
      await departments.fill("   jewelry  ");
      await category("Electronics").waitFor({ state: "hidden" });
      await category("Accessories").click();
      await page.waitForURL(`${origin}/category/accessories`);
      await listing(fixtureTitle).waitFor();
      await listing(otherFixtureTitle).waitFor();
      await listing("Fixture Blank Label").waitFor({ state: "hidden" });

      await page.getByRole("button", { name: "Filter by brand Fixture Outfitters", exact: true }).click();
      await listing(otherFixtureTitle).waitFor({ state: "hidden" });
      await listing(fixtureTitle).waitFor();
      await page.getByPlaceholder("Search in Accessories...", { exact: true }).fill("  hAT ");
      await visibleText("No posts match these filters").waitFor();
      await page.getByRole("button", { name: "Clear all filters", exact: true }).click();
      await listing(fixtureTitle).waitFor();
      await listing(otherFixtureTitle).waitFor();

      for (const [slug, label] of [["home", "Home"], ["automotive", "Automotive"]]) {
        await page.goto(`${origin}/category/${slug}`);
        await visibleText(`No ${label} posts yet`).waitFor();
      }
      await page.goto(`${origin}/category/electronics`);
      await listing("Fixture Pocket Phone").waitFor();
      await page.goto(`${origin}/categories`);
      await page.getByRole("button", { name: "Browse all photos", exact: true }).click();
      await page.waitForURL(`${origin}/category/all`);
      await listing("Fixture Unsorted Plate").waitFor();
      await listing("Fixture Lounge Carpet").waitFor();
      assert.equal(state.saveWrites, 0);
      assert.deepEqual(failures, []);
      return;
    }
    const more = fixtureFeedCard.getByRole("button", { name: `More options for ${fixtureTitle}`, exact: true });
    await more.click();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    await fixtureFeedCard.getByRole("button", { name: "Report listing", exact: true }).click();
    await visibleText("Report product").waitFor();
    const feedDraft = page.getByRole("textbox", { name: "Add details (optional)", exact: true });
    await feedDraft.fill("Discarded Feed report draft");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await feedDraft.waitFor({ state: "hidden" });
    assert.equal(state.reportAttempts, 0);
    assert.equal(state.reportWrites, 0);
    assert.equal(page.url(), origin + "/");

    const waitForFeedSave = () => page.waitForResponse((response) =>
      response.url() === `${origin}/rest/v1/product_saves` &&
      response.request().method() === "POST");
    state.failNextSave = true;
    const [failedFeedSave] = await Promise.all([
      waitForFeedSave(), fixtureFeedCard.getByRole("button", { name: "Save product", exact: true }).click(),
    ]);
    assert.equal(failedFeedSave.status(), 503);
    await fixtureFeedCard.getByRole("alert").filter({ hasText: "Couldn’t update your save. Try again." }).waitFor();
    assert.equal(await fixtureFeedCard.getByRole("button", { name: "Remove from saved", exact: true }).count(), 0);
    const [saveResponse] = await Promise.all([
      waitForFeedSave(),
      fixtureFeedCard.getByRole("button", { name: "Save product", exact: true }).click(),
    ]);
    assert.equal(saveResponse.status(), 201);
    await page.getByRole("button", { name: "Remove from saved", exact: true }).waitFor();

    await page.getByRole("tab", { name: /Profile$/ }).click();
    await page.waitForURL(`${origin}/profile`);
    await visibleText("Saved").waitFor();
    const savedProduct = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
    await savedProduct.waitFor();
    const readsBeforeReload = state.savedReads;
    await page.reload();
    await visibleText(testerEmail).waitFor();
    await savedProduct.waitFor();
    assert.equal(state.signIns, 1, "persisted auth should not repeat password login");
    assert.equal(state.saveWrites, 1, "save must be recorded by the fixture backend");
    assert.ok(state.savedReads > readsBeforeReload, "reload must hydrate saves from the backend");

    state.failProfileRead = true;
    await visibleText("Edit Profile").click();
    await page.waitForURL(`${origin}/edit-profile`);
    const editableName = page.getByRole("textbox", { name: "Display Name", exact: true });
    const editableBio = page.getByRole("textbox", { name: "Bio", exact: true });
    const profileSave = page.getByRole("button", { name: "Save Changes", exact: true });
    await page.getByRole("alert").filter({ hasText: "Couldn’t load your profile" }).waitFor();
    assert.equal(await profileSave.count(), 0, "failed profile load must not expose an empty overwrite form");
    state.failProfileRead = false;
    await page.getByRole("button", { name: "Retry profile", exact: true }).click();
    await editableName.waitFor();
    await page.getByRole("heading", { name: "Edit Profile", exact: true }).waitFor();
    assert.equal(await editableName.getAttribute("aria-required"), "true");
    assert.equal(await editableBio.inputValue(), "Fixture Bio");
    assert.equal(await editableName.inputValue(), "Fixture Tester");
    const chooseAvatar = async () => {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"), page.getByRole("button", { name: "Change Photo", exact: true }).click(),
      ]);
      await chooser.setFiles({ name: "avatar.png", mimeType: "image/png", buffer: fixtureAvatarPng });
      await visibleText("Photo selected. It uploads when you save.").waitFor();
    };
    await editableName.fill("Unsaved profile draft");
    await chooseAvatar();
    assert.equal(state.avatarAttempts, 0, "selecting or previewing a photo cannot upload it");
    const confirmProfileDiscard = page.getByRole("heading", { name: "Discard unsaved profile edits?", exact: true });
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await confirmProfileDiscard.waitFor();
    await page.getByRole("button", { name: "Keep editing", exact: true }).click();
    await confirmProfileDiscard.waitFor({ state: "hidden" });
    assert.equal(await editableName.inputValue(), "Unsaved profile draft");
    await visibleText("Photo selected. It uploads when you save.").waitFor();
    await page.evaluate(() => window.history.back());
    await confirmProfileDiscard.waitFor();
    await page.getByRole("button", { name: "Discard changes", exact: true }).click();
    await page.waitForURL(`${origin}/profile`);
    assert.equal(state.profileSaveAttempts, 0, "discarding a profile draft does not write");
    await visibleText("Edit Profile").click();
    await editableName.waitFor();
    assert.equal(await editableName.inputValue(), "Fixture Tester", "reopening restores only the saved profile");
    assert.equal(state.avatarAttempts, 0);
    assert.equal(await visibleText("Photo selected. It uploads when you save.").count(), 0);

    await editableName.fill("   ");
    await profileSave.click();
    await visibleText("Enter a display name before saving.").waitFor();
    assert.equal(await editableName.evaluate((input) => input === document.activeElement), true);
    assert.equal(await editableName.getAttribute("aria-invalid"), "true");
    assert.equal(state.profileSaveAttempts, 0);
    await editableName.fill("  Fixture Tester  ");
    const avatarField = page.getByRole("textbox", { name: "Avatar Image URL", exact: true });
    await avatarField.fill("photo.png");
    await profileSave.click();
    await visibleText("Enter a full HTTP or HTTPS image URL, or leave it blank.").waitFor();
    assert.equal(await avatarField.evaluate((input) => input === document.activeElement), true);
    assert.equal(await avatarField.getAttribute("aria-invalid"), "true");
    assert.equal(state.profileSaveAttempts, 0, "invalid avatar input must not send a profile write");
    await avatarField.fill("");
    assert.notEqual(await avatarField.getAttribute("aria-invalid"), "true");
    const brokenPreview = origin + "/profile-preview-broken.png";
    const workingPreview = origin + "/profile-preview-working.png";
    await page.route(brokenPreview, (route) => route.fulfill({ status: 404, body: "" }));
    await page.route(workingPreview, (route) => route.fulfill({ status: 200, contentType: "image/png", body: fixtureAvatarPng }));
    await avatarField.fill(brokenPreview);
    const previewMessage = page.getByRole("alert").filter({ hasText: "Couldn’t load this photo preview." });
    await previewMessage.waitFor();
    assert.equal(await avatarField.inputValue(), brokenPreview, "a preview failure does not erase the draft");
    assert.equal(await page.getByRole("img", { name: "Profile photo preview", exact: true }).count(), 0);
    const [previewResponse] = await Promise.all([
      page.waitForResponse((response) => response.url() === workingPreview),
      avatarField.fill(workingPreview),
    ]);
    assert.equal(previewResponse.status(), 200);
    await page.getByRole("img", { name: "Profile photo preview", exact: true }).waitFor();
    assert.equal(await previewMessage.count(), 0, "a new image gets an independent preview");
    assert.equal(state.profileSaveAttempts, 0, "previewing an image does not save it");
    await avatarField.fill("");
    await editableBio.fill("  Updated fixture bio  ");
    await chooseAvatar();
    const waitForAvatarUpload = () => page.waitForResponse((response) =>
      new URL(response.url()).origin === origin &&
      /^\/storage\/v1\/object\/product-images\/[^/]+\/avatar-/.test(new URL(response.url()).pathname) &&
      response.request().method() === "POST");
    const [avatarRejected] = await Promise.all([waitForAvatarUpload(), profileSave.click()]);
    assert.equal(avatarRejected.status(), 503);
    await visibleText("Couldn’t upload the photo. Your edits are still here. Try again.").waitFor();
    assert.equal(state.avatarAttempts, 1);
    assert.equal(state.profileSaveAttempts, 0);

    const waitForProfileWrite = () => page.waitForResponse((response) =>
      new URL(response.url()).origin === origin &&
      new URL(response.url()).pathname === "/rest/v1/user_profiles" &&
      response.request().method() === "POST");
    const [profileRejected] = await Promise.all([waitForProfileWrite(), profileSave.evaluate((button) => {
      button.click();
      button.click();
    })]);
    assert.equal(profileRejected.status(), 503);
    await visibleText("Couldn’t save your profile. Your edits are still here. Try again.").waitFor();
    assert.equal(state.profileSaveAttempts, 1);
    assert.equal(state.profileWrites, 0);
    assert.equal(state.avatarAttempts, 2);
    assert.equal(await editableBio.inputValue(), "  Updated fixture bio  ");

    const [profileSaved] = await Promise.all([waitForProfileWrite(), profileSave.click()]);
    assert.equal(profileSaved.status(), 201);
    await visibleText("Profile saved.").waitFor();
    assert.equal(state.profileSaveAttempts, 2);
    assert.equal(state.profileWrites, 1);
    assert.equal(state.avatarAttempts, 2, "retry after profile rejection must reuse the same stored photo");
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.waitForURL(`${origin}/profile`);
    await visibleText("Edit Profile").click();
    await editableBio.waitFor();
    assert.equal(await editableBio.inputValue(), "Updated fixture bio", "reopening reads the stored, trimmed bio");
    assert.equal(await avatarField.inputValue(), origin + state.storedAvatarPath);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await savedProduct.click();
    await page.getByRole("button", { name: `Open related listing: ${otherFixtureTitle}`, exact: true }).click();
    await page.waitForURL(`${origin}/${otherProductId}`);
    await visibleText(otherFixtureTitle).waitFor();
    await page.getByRole("button", { name: "Back from listing", exact: true }).click();
    await page.waitForURL(`${origin}/${productId}`);
    const [popup, shopRecorded] = await Promise.all([
      context.waitForEvent("page", { timeout: 12_000 }),
      page.waitForResponse((response) =>
        response.url() === `${origin}/rest/v1/user_events` &&
        response.request().method() === "POST" &&
        response.request().postDataJSON().event_type === "shop_click"),
      page.getByRole("button", { name: "Open Link", exact: true }).click(),
    ]);
    await popup.getByRole("heading", { name: "Fixture Store", exact: true }).waitFor();
    assert.equal(popup.url(), origin + storePath);
    assert.equal(shopRecorded.status(), 201);
    assert.equal(state.shopClicks, 1);
    await popup.close();

    await page.setViewportSize({ width: 320, height: 455 });
    const like = page.getByRole("button", { name: "Like product", exact: true });
    const waitForLike = () => page.waitForResponse((response) =>
      response.url() === `${origin}/rest/v1/product_likes` && response.request().method() === "POST");
    const [failedLike] = await Promise.all([waitForLike(), like.click()]);
    assert.equal(failedLike.status(), 503);
    await visibleText("Couldn’t update your like. Try again.").waitFor();
    assert.equal(state.likeWrites, 0);
    const [acceptedLike] = await Promise.all([waitForLike(), like.click()]);
    assert.equal(acceptedLike.status(), 201);
    await page.getByRole("button", { name: "Unlike product", exact: true }).waitFor();
    await visibleText("Couldn’t update your like. Try again.").waitFor({ state: "hidden" });
    assert.equal(state.likeWrites, 1);

    const report = page.getByRole("button", { name: "Report", exact: true });
    const submit = page.getByRole("button", { name: "Submit", exact: true });
    const details = page.getByRole("textbox", { name: "Add details (optional)", exact: true });
    const spam = page.getByRole("radio", { name: "Spam", exact: true });
    await report.click();
    await visibleText("Report product").waitFor();
    assert.equal(await submit.isDisabled(), true, "a report needs a reason");
    await spam.click();
    await details.fill("Discarded draft");
    await details.scrollIntoViewIfNeeded();
    const submitBounds = await submit.boundingBox();
    assert.ok(submitBounds && submitBounds.y + submitBounds.height <= 455,
      "the footer remains reachable with the details field in view");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await visibleText("Report product").waitFor({ state: "hidden" });
    assert.equal(state.reportWrites, 0);

    await report.click();
    await visibleText("Report product").waitFor();
    assert.equal(await submit.isDisabled(), true, "reopening should not restore a canceled reason");
    assert.equal(await details.inputValue(), "");
    await spam.click();
    await details.fill(`  ${fixtureReportDetails}  `);
    const waitForReportWrite = () => page.waitForResponse((response) =>
      response.url() === `${origin}/rest/v1/product_reports` &&
      response.request().method() === "POST");
    state.failNextReport = true;
    const [failedReport] = await Promise.all([waitForReportWrite(), submit.evaluate((button) => {
      button.click();
      button.click();
    })]);
    assert.equal(failedReport.status(), 503);
    await page.getByRole("alert").filter({ hasText: "We couldn't submit your report" }).waitFor();
    assert.equal(state.reportAttempts, 1, "double taps send just one attempt");
    assert.equal(state.reportWrites, 0);
    assert.equal(state.reportEvents, 0);
    assert.equal(await spam.getAttribute("aria-checked"), "true");
    assert.equal(await details.inputValue(), `  ${fixtureReportDetails}  `);
    const [reportResponse, reportEvent] = await Promise.all([
      waitForReportWrite(),
      page.waitForResponse((response) =>
        response.url() === `${origin}/rest/v1/user_events` &&
        response.request().method() === "POST" &&
        response.request().postDataJSON().event_type === "product_report"),
      submit.click(),
    ]);
    assert.equal(reportResponse.status(), 201);
    assert.equal(reportEvent.status(), 201);
    await visibleText("Report submitted").waitFor();
    assert.equal(state.reportWrites, 1);
    assert.equal(state.reportEvents, 1);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await visibleText("Report submitted").waitFor({ state: "hidden" });

    await report.click();
    await spam.click();
    await details.fill(fixtureReportDetails);
    const [duplicateReport] = await Promise.all([waitForReportWrite(), submit.click()]);
    assert.equal(duplicateReport.status(), 409);
    await visibleText("You’ve already sent a report with this reason.").waitFor();
    assert.equal(state.reportAttempts, 3);
    assert.equal(state.reportWrites, 1);
    assert.equal(state.reportEvents, 1);
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole("button", { name: "View creator profile", exact: true }).click();
    const listing = page.getByRole("button", { name: `Open ${fixtureTitle}`, exact: true });
    await listing.waitFor();
    const block = page.getByRole("button", { name: "Block creator", exact: true });
    await block.click();
    await visibleText("Creator blocked. Their posts are hidden for you.").waitFor();
    await listing.waitFor({ state: "hidden" });
    assert.equal(state.blockWrites, 1);

    const readsBeforeBlockedReload = state.blockReads;
    state.failBlockReads = true;
    await page.goto(origin);
    const paused = visibleText("Couldn’t check who you’ve blocked. Other creators’ posts are paused.");
    await paused.waitFor();
    await visibleText(fixtureTitle).waitFor({ state: "hidden" });
    assert.equal(state.blocked, true);
    state.failBlockReads = false;
    await page.getByRole("button", { name: "Retry block check", exact: true }).click();
    await visibleText(otherFixtureTitle).waitFor();
    await paused.waitFor({ state: "hidden" });
    await visibleText(fixtureTitle).waitFor({ state: "hidden" });
    assert.ok(state.blockReads > readsBeforeBlockedReload, "block state must load again after reload");

    await page.goto(`${origin}/search`);
    const search = page.getByPlaceholder("Photos, creators, categories, brands");
    await search.fill("fixture trail");
    await search.press("Enter");
    await page.getByText("PHOTOS", { exact: true }).waitFor();
    await page.getByRole("button", { name: `Open ${otherFixtureTitle}`, exact: true }).waitFor();
    await listing.waitFor({ state: "hidden" });

    await page.goto(`${origin}/${otherProductId}`);
    await visibleText(otherFixtureTitle).waitFor();
    assert.equal(await page.getByRole("button", { name: `Open related listing: ${fixtureTitle}`, exact: true }).count(), 0,
      "a blocked seller cannot reappear through a recommendation");
    await page.goto(`${origin}/${productId}`);
    await visibleText("Photo unavailable").waitFor();
    await visibleText(fixtureTitle).waitFor({ state: "hidden" });
    await page.goto(`${origin}/profile`);
    await page.getByText("Blocked creators", { exact: true }).waitFor();
    await listing.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: `Manage block for ${sellerName}`, exact: true }).click();
    await page.getByRole("button", { name: "Unblock creator", exact: true }).click();
    await listing.waitFor();
    assert.equal(state.unblockWrites, 1);
    await page.goto(`${origin}/profile`);
    await listing.waitFor();
    assert.equal(state.saveWrites, 1, "blocking and unblocking must not change saved records");

    // Normal buyer action: follow from the seller page, then use the Following tab.
    const followingFeed = page.getByLabel("Following feed", { exact: true });
    const sellerUrl = `${origin}/seller/${sellerId}`;
    const emptyFollowing = visibleText("You're not following anyone yet");
    const follow = page.getByRole("button", { name: "Follow creator", exact: true });
    const unfollow = page.getByRole("button", { name: "Unfollow creator", exact: true });
    const followers = (count) => page.getByRole("button", { name: `View ${count} ${count === 1 ? "follower" : "followers"}`, exact: true });
    const toggleFollow = async (control, method, status) => {
      const [reply] = await Promise.all([
        page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.origin === origin && url.pathname === "/rest/v1/user_follows" &&
            response.request().method() === method;
        }),
        control.click(),
      ]);
      assert.equal(reply.status(), status);
    };

    await page.goto(origin);
    await followingFeed.click();
    await emptyFollowing.waitFor();
    state.failSellerProfile = true;
    await page.goto(sellerUrl);
    await visibleText("Couldn’t load this creator").waitFor();
    assert.equal(await page.getByText("Internal seller fixture").count(), 0);
    assert.equal(await listing.count(), 0);
    state.failSellerProfile = false;
    state.failSellerCounts = true;
    await page.getByRole("button", { name: "Retry creator", exact: true }).click();
    await listing.waitFor();
    await visibleText("Some follower counts are unavailable.").waitFor();
    const listingFilter = page.getByPlaceholder("Search this creator’s posts", { exact: true });
    await listingFilter.fill("TRÁIL bags");
    await listing.waitFor();
    await visibleText("1 of 1").waitFor();
    await listingFilter.fill("a missing product");
    await visibleText("No posts match").waitFor();
    await listing.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Clear post filter", exact: true }).click();
    await listing.waitFor();
    assert.equal(await listingFilter.inputValue(), "");
    assert.equal(await followers(0).count(), 0, "an unavailable follower count is not zero");
    await page.getByRole("button", { name: "View followers", exact: true }).waitFor();

    state.failSellerCounts = false;
    await page.reload();
    await follow.waitFor();
    await followers(0).waitFor();
    await toggleFollow(follow, "POST", 503);
    await visibleText("Couldn’t update this follow. Try again.").waitFor();
    await follow.waitFor();
    await followers(0).waitFor();
    assert.equal(state.followAttempts, 1);
    assert.equal(state.followWrites, 0);

    await toggleFollow(follow, "POST", 201);
    await followers(1).waitFor();
    await unfollow.waitFor();
    assert.equal(state.followAttempts, 2);
    assert.equal(state.followWrites, 1);
    state.failSellerFollowingList = true;
    await followers(1).click();
    await page.waitForURL((url) => url.pathname === "/seller-follows" && url.searchParams.get("userId") === sellerId);
    await visibleText("Fixture Tester").waitFor();
    await page.getByRole("tab", { name: "Following", exact: true }).click();
    await visibleText("Couldn’t load following.").waitFor();
    assert.equal(await visibleText("Not following anyone yet").count(), 0);
    assert.equal(await visibleText("Synthetic following-list outage").count(), 0);
    await page.getByRole("tab", { name: "Followers (1)", exact: true }).click();
    await visibleText("Fixture Tester").waitFor();
    await page.getByRole("tab", { name: "Following", exact: true }).click();

    state.failSellerFollowingList = false;
    await page.getByRole("button", { name: "Retry Following", exact: true }).click();
    await visibleText("Not following anyone yet").waitFor();
    await page.getByRole("tab", { name: "Following (0)", exact: true }).waitFor();
    await visibleText("Followers (1)").click();
    await visibleText("Fixture Tester").waitFor();
    const readsBeforeFollowingHome = state.followReads;
    await page.goto(origin);
    await followingFeed.click();
    await visibleText(fixtureTitle).waitFor();
    await visibleText(otherFixtureTitle).waitFor({ state: "hidden" });
    assert.ok(state.followReads > readsBeforeFollowingHome);

    const readsBeforeFollowingReload = state.followReads;
    state.failFollowReads = true;
    await page.reload();
    await followingFeed.click();
    await visibleText("Couldn’t load Following").waitFor();
    await emptyFollowing.waitFor({ state: "hidden" });
    await visibleText(fixtureTitle).waitFor({ state: "hidden" });
    await page.getByLabel("For You feed", { exact: true }).click();
    await visibleText(fixtureTitle).waitFor();
    await followingFeed.click();
    await visibleText("Couldn’t load Following").waitFor();

    state.failFollowReads = false;
    const catalogReadsBeforeFollowRetry = state.catalogReads;
    await page.getByRole("button", { name: "Retry Following", exact: true }).click();
    await visibleText(fixtureTitle).waitFor();
    await visibleText(otherFixtureTitle).waitFor({ state: "hidden" });
    assert.ok(state.followReads > readsBeforeFollowingReload);
    assert.equal(state.catalogReads, catalogReadsBeforeFollowRetry, "retry reloads follows, not the product catalog");
    assert.equal(state.signIns, 1, "follow state should reload without requiring sign-in again");

    await page.goto(sellerUrl);
    await followers(1).waitFor();
    await toggleFollow(unfollow, "DELETE", 204);
    await follow.waitFor();
    await followers(0).waitFor();
    assert.equal(state.unfollowWrites, 1);
    await page.goto(origin);
    await followingFeed.click();
    await emptyFollowing.waitFor();
    await visibleText(fixtureTitle).waitFor({ state: "hidden" });
    assert.equal(state.saveWrites, 1, "following and unfollowing must not alter saves");

    await exerciseSellerListing({ page, origin });
    await exerciseSellerEdit({ page, origin });
    await page.goto(`${origin}/profile`);

    const deleteLink = page.getByRole("button", { name: "Delete account", exact: true });
    const destructive = page.getByRole("button", { name: "Permanently delete my account", exact: true });
    if (!exerciseAccountDeletion) {
      assert.equal(await deleteLink.count(), 0);
      await page.goto(`${origin}/delete-account`);
      await visibleText("Account deletion isn’t available in this build.").waitFor();
      assert.equal(await destructive.count(), 0);
      assert.equal(state.deletionAttempts, 0);
      assert.equal(state.localSignOuts, 0);
    } else {
      const fixtureHistoryKey = "penchant.recently-viewed.v1.00000000-0000-4000-8000-000000000001";
      await page.getByRole("button", { name: "Recently Viewed", exact: true }).click();
      await page.getByRole("button", { name: "Turn on history", exact: true }).click();
      await page.getByRole("button", { name: "Turn off and clear", exact: true }).waitFor();
      // History requires an actually rendered photo, not just its caption.
      state.retryPhotoEnabled = true;
      state.retryPhotoFailures = state.retryPhotoReads;
      await page.goto(origin + "/" + productId);
      await visibleText(fixtureTitle).waitFor();
      await page.locator(`img[src="${origin}/fixture-image-retry.png"]`).filter({ visible: true }).first()
        .evaluate((image) => image.decode());
      await page.waitForFunction((key) => !!localStorage.getItem(key), fixtureHistoryKey);
      await page.goto(origin + "/profile");
      const phrase = page.getByPlaceholder("DELETE", { exact: true });
      const passwordInput = page.getByPlaceholder("Account password", { exact: true });
      await deleteLink.click();
      await visibleText("This permanently deletes your PENCHANT account. You can’t undo it.").waitFor();
      assert.equal(await destructive.isDisabled(), true);
      await passwordInput.fill(testerPassword);
      await phrase.fill("delete");
      assert.equal(await destructive.isDisabled(), true, "the explicit confirmation must match");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await deleteLink.waitFor();
      assert.equal(state.deletionAttempts, 0);

      await deleteLink.click();
      assert.equal(await phrase.inputValue(), "", "canceled confirmation must be cleared");
      assert.equal(await passwordInput.inputValue(), "", "canceled password must be cleared");
      await phrase.fill("DELETE");
      await passwordInput.fill("offline-wrong-password");
      await destructive.click();
      await visibleText("Couldn’t verify your password. Check it and try again.").waitFor();
      assert.equal(state.invalidPasswords, 1);
      assert.equal(state.deletionAttempts, 0, "failed reauth must not send a deletion request");
      assert.equal(await passwordInput.inputValue(), "");
      await passwordInput.fill(testerPassword);
      await destructive.click();
      await visibleText("Deletion not confirmed").waitFor();
      assert.equal(state.deletionAttempts, 1);
      assert.equal(state.localSignOuts, 0);
      assert.equal(await destructive.count(), 0, "do not offer a retry after an unconfirmed response");

      const confirmAgain = async () => {
        await page.getByRole("button", { name: "Back to profile", exact: true }).click();
        await deleteLink.click();
        await phrase.fill("DELETE");
        await passwordInput.fill(testerPassword);
        await destructive.click();
      };
      // A new request is always an explicit fresh login and confirmation.
      await confirmAgain();
      await visibleText("Deletion not confirmed").waitFor();
      assert.equal(state.deletionAttempts, 2, "HTTP 202 is not deletion confirmation");
      assert.equal(state.accountDeleted, false);
      assert.ok(await page.evaluate((key) => !!localStorage.getItem(key), fixtureHistoryKey),
        "an unconfirmed deletion must not wipe local history");
      assert.equal(state.localSignOuts, 0);

      await confirmAgain();
      await visibleText("Account deleted").waitFor();
      await visibleText("This device couldn’t finish signing out. Try signing out again.").waitFor();
      assert.equal(state.signIns, 4);
      assert.equal(state.deletionAttempts, 3);
      assert.equal(state.accountDeleted, true);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), fixtureHistoryKey), null);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key + ".permission"), fixtureHistoryKey), null);
      assert.equal(state.localSignOuts, 1);
      await page.getByRole("button", { name: "Retry sign out", exact: true }).click();
      const done = page.getByRole("button", { name: "Done", exact: true });
      await done.waitFor();
      assert.equal(state.localSignOuts, 2);
      assert.equal(state.deletionAttempts, 3, "session cleanup must not send another delete request");
      assert.equal(state.signIns, 4, "session cleanup must not sign in again");
      await done.click();
      await visibleText("You’re not signed in.").waitFor();
      await page.reload();
      await visibleText("You’re not signed in.").waitFor();
    }
    assert.deepEqual(failures, [], "fixture/browser failures or unexpected network activity");
  } catch (error) {
    if (failures.length) testContext.diagnostic(`Fixture/browser failures: ${failures.join(", ")}`);
    if (page && !page.isClosed()) {
      const body = await page.locator("body").innerText({ timeout: 1000 }).catch(() => "");
      testContext.diagnostic(`Fixture state: ${JSON.stringify(state)}; page: ${page.url()}; body: ${body.slice(0, 450)}`);
    }
    throw error;
  } finally {
    releaseReplacementResponse();
    finishing = true;
    await browser?.close();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await rm(tmp, { recursive: true, force: true });
  }
});
