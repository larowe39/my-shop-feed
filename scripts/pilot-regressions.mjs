import { spawnSync } from "node:child_process";
import { closeSync, openSync, writeSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { offlineFixtureParentEnvironment } from "./fixtures/offline-environment.mjs";

const suites = Object.freeze({
  core: {},
  phoneTabSymbols: { PENCHANT_SMOKE_PHONE_TAB_SYMBOLS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerKeyboard: { PENCHANT_SMOKE_TAGGED_COMPOSER: "keyboard", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerAccentedProduct: { PENCHANT_SMOKE_TAGGED_COMPOSER: "accented-product", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerAccentedBrand: { PENCHANT_SMOKE_TAGGED_COMPOSER: "accented-brand", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerCatalog: { PENCHANT_SMOKE_TAGGED_COMPOSER: "catalog", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerFallback: { PENCHANT_SMOKE_TAGGED_COMPOSER: "fallback", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerStarter: { PENCHANT_SMOKE_TAGGED_COMPOSER: "starter", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerNestedStarter: { PENCHANT_SMOKE_TAGGED_COMPOSER: "nested-starter", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerModelAndAlias: { PENCHANT_SMOKE_TAGGED_COMPOSER: "lookup", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerChangeBrand: { PENCHANT_SMOKE_TAGGED_COMPOSER: "brand-change", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerProductDiscovery: { PENCHANT_SMOKE_TAGGED_COMPOSER: "discovery", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerRejectionPrivateLedger: { PENCHANT_SMOKE_TAGGED_COMPOSER: "discovery-retry-ledger", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerRecoveredProductDiscovery: { PENCHANT_SMOKE_TAGGED_COMPOSER: "discovery-retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedCaptionEdit: { PENCHANT_SMOKE_TAGGED_COMPOSER: "caption-edit", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerCaptionBackup: { PENCHANT_SMOKE_TAGGED_COMPOSER: "caption-backup", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerSlowCatalog: { PENCHANT_SMOKE_TAGGED_COMPOSER: "slow-catalog", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerManualCategory: { PENCHANT_SMOKE_TAGGED_COMPOSER: "manual-category", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pickedPhotoNavigationBoundary: { PENCHANT_SMOKE_TAGGED_COMPOSER: "photo-scan-boundary", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pickedPhotoViewerLoop: { PENCHANT_SMOKE_TAGGED_COMPOSER: "photo-barcode-viewer", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pickedPhotoSuggestBrand: { PENCHANT_SMOKE_TAGGED_COMPOSER: "photo-barcode-brand", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pickedPhotoBarcodeSuggestion: { PENCHANT_SMOKE_TAGGED_COMPOSER: "photo-barcode", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  taggedComposerBarcodeLookup: { PENCHANT_SMOKE_TAGGED_COMPOSER: "barcode-lookup", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoReady: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "ready", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoRetry: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoHidden: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "hidden", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoBlocked: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "blocked", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedHistory: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-history", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedRetry: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedBlocked: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-blocked", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedKnownHidden: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-known-hidden", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedSignOut: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-signout", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  olderDirectPhotoSavedMultipage: { PENCHANT_SMOKE_OLDER_DIRECT_PHOTO: "saved-multipage", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  viewerSourceRecheck: { PENCHANT_SMOKE_CLEAR_OPTIONAL_DETAILS: "1", PENCHANT_SMOKE_SOURCE_RECHECK: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  clearOptionalPhotoDetails: { PENCHANT_SMOKE_CLEAR_OPTIONAL_DETAILS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  workshopCategoryHandoff: { PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  workshopFirstCategoryPhoto: { PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF: "1", PENCHANT_SMOKE_WORKSHOP_EMPTY_CATEGORY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  workshopRestoreUnavailableSave: { PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF: "1", PENCHANT_SMOKE_WORKSHOP_EMPTY_CATEGORY: "1", PENCHANT_SMOKE_WORKSHOP_RESTORE_SAVE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  workshopRestorePhotoLibraries: { PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF: "1", PENCHANT_SMOKE_WORKSHOP_EMPTY_CATEGORY: "1", PENCHANT_SMOKE_WORKSHOP_RESTORE_SAVE: "1", PENCHANT_SMOKE_WORKSHOP_RESTORE_HISTORY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  savedCaptionWorkshop: { PENCHANT_SMOKE_SAVED_CAPTION_WORKSHOP: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  populatedCollectionRefresh: { PENCHANT_SMOKE_COLLECTION_CAPTION_SEARCH: "1", PENCHANT_SMOKE_POPULATED_COLLECTION_REFRESH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  sparseRelatedEscape: { PENCHANT_SMOKE_SPARSE_RELATED_ESCAPE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  collectionCaptionSearch: { PENCHANT_SMOKE_COLLECTION_CAPTION_SEARCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  collectionFreshPhotos: { PENCHANT_SMOKE_COLLECTION_FRESH_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingBrandSignIn: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingCategorySignIn: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingBrandSetupBack: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1", PENCHANT_SMOKE_STAGE_BRAND_SETUP_BACK: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingCategoryCancelSignIn: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_CATEGORY_RETURN: "1", PENCHANT_SMOKE_STAGE_CANCEL_SIGNIN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingCategoryPhotoSaveLedger: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1", PENCHANT_SMOKE_STAGE_CATEGORY_PHOTO_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSetupBlockedLedger: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1", PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSetupPhotoRetryBudget: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1", PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER: "1", PENCHANT_SMOKE_STAGE_SETUP_PHOTO_RETRY_BUDGET: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingReturningPhotoSource: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_RETURNING_PHOTO_SOURCE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingReturningPhotoHistory: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_RETURNING_PHOTO_HISTORY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingCategoryReturningSignIn: { PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1", PENCHANT_SMOKE_STAGE_CATEGORY_RETURN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studio: { PENCHANT_SMOKE_LISTING_OWNERSHIP: "1", PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  skipTasteSetup: { PENCHANT_SMOKE_SKIP_TASTE_SETUP: "1" },
  sparseOnboarding: { PENCHANT_SMOKE_SPARSE_ONBOARDING: "1" },
  listingSignInOnboarding: { PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  buyerKeyboardSignIn: { PENCHANT_SMOKE_SIGN_IN_REQUIRED: "1" },
  buyerPasswordVisibility: { PENCHANT_SMOKE_PASSWORD_VISIBILITY: "1" },
  buyerPendingSignIn: { PENCHANT_SMOKE_PENDING_AUTH_PROBE: "status", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  buyerShortSignIn: { PENCHANT_SMOKE_AUTH_SHORT_VIEWPORT: "1" },
  buyerSignupConfirmation: { PENCHANT_SMOKE_SIGNUP_CONFIRMATION: "1" },
  onboardingResume: { PENCHANT_SMOKE_ONBOARDING_RESUME: "1" },
  stagingSetupDiagnostic: { PENCHANT_SMOKE_STAGING_SETUP_DIAGNOSTIC: "1" },
  setupRetry: { PENCHANT_SMOKE_ONBOARDING_STATE_RETRY: "1" },
  onboardingRetry: { PENCHANT_SMOKE_ONBOARDING_RECOVERY: "1" },
  discoveryRanking: { PENCHANT_SMOKE_DISCOVERY_RANKING: "1" },
  catalogDeadline: { PENCHANT_SMOKE_CATALOG_READ_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  feedRecovery: { PENCHANT_SMOKE_FEED_RECOVERY: "1" },
  catalogRace: { PENCHANT_SMOKE_CATALOG_RACE: "1" },
  emptyFeedFreshPhotos: { PENCHANT_SMOKE_EMPTY_FEED_FRESH_PHOTOS: "1" },
  emptyFeed: { PENCHANT_SMOKE_EMPTY_FEED: "1" },
  followingOnboarding: { PENCHANT_SMOKE_FOLLOWING_DISCOVERY: "1", PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  followingRefresh: { PENCHANT_SMOKE_FOLLOWING_REFRESH: "1" },
  followingReadDeadline: { PENCHANT_SMOKE_FOLLOWING_READ_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  followingRecoveryPrivateLedger: { PENCHANT_SMOKE_FOLLOWING_READ_DEADLINE: "1", PENCHANT_SMOKE_FOLLOWING_PRIVATE_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  followingRecoveryNarrowTouchLedger: { PENCHANT_SMOKE_FOLLOWING_READ_DEADLINE: "1", PENCHANT_SMOKE_FOLLOWING_PRIVATE_LEDGER: "1", PENCHANT_SMOKE_FOLLOWING_TOUCH_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  followingRecovery: { PENCHANT_SMOKE_FOLLOWING_RECOVERY: "1" },
  followingDiscovery: { PENCHANT_SMOKE_FOLLOWING_DISCOVERY: "1" },
  savedReadDeadline: { PENCHANT_SMOKE_SAVED_READ_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pendingBookmarkDetail: { PENCHANT_SMOKE_BOOKMARK_PENDING_PROBE: "detail", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pendingBookmarkFeed: { PENCHANT_SMOKE_BOOKMARK_PENDING_PROBE: "feed", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkReceiptPrivateLedger: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "ledger", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkReceiptNavigation: { PENCHANT_SMOKE_BOOKMARK_NAVIGATION: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkPointReceipt: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "page-targeted", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkPointReceiptReadRetry: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "page-read-retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkLostReceiptApplied: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "applied", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkLostReceiptNotApplied: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "not-applied", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkLostReceiptReadRetry: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "read-retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkLostReceiptRemoved: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "removed", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  bookmarkLostReceiptProfileRemove: { PENCHANT_SMOKE_BOOKMARK_LOST_RECEIPT: "profile-remove", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  reactionReadGuard: { PENCHANT_SMOKE_REACTION_READ_GUARD: "1" },
  savedRetry: { PENCHANT_SMOKE_SAVED_READ_RETRY: "1" },
  savedActions: { PENCHANT_SMOKE_SAVED_ACTIONS: "1" },
  savedOrder: { PENCHANT_SMOKE_SAVED_ORDER: "1" },
  stagingGuestListing: { PENCHANT_SMOKE_STAGING_GUEST_LISTING: "1" },
  stagingGuestCreator: { PENCHANT_SMOKE_STAGE_GUEST_CREATOR: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingGuestSearch: { PENCHANT_SMOKE_STAGING_GUEST_SEARCH: "1" },
  stagingGuestSearchOnboarding: { PENCHANT_SMOKE_STAGING_GUEST_SEARCH: "1", PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  stagingFirstPhotoViewer: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSparsePhotoRecovery: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_SPARSE_RECOVERY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingReviewedPhotoRecovery: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_REVIEWED_RECOVERY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingPhotoReviewRace: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_PHOTO_REVIEW_RACE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingCurrentPhotoPicks: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_CURRENT_PICKS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSetupAccountBoundary: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_SETUP_ACCOUNT_BOUNDARY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSetupMediaAccountBoundary: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_SETUP_ACCOUNT_BOUNDARY: "1", PENCHANT_SMOKE_STAGE_SETUP_MEDIA_ACCOUNT: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingFirstPhotoOnlyViewer: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_PHOTO_ONLY_SETUP: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingLedgerGuestFirstSetup: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_PHOTO_ONLY_SETUP: "1", PENCHANT_SMOKE_LEDGER_GUEST_FIRST_SETUP: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingLedgerGuestNarrowSetup: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_PHOTO_ONLY_SETUP: "1", PENCHANT_SMOKE_LEDGER_GUEST_FIRST_SETUP: "1", PENCHANT_SMOKE_LEDGER_GUEST_NARROW_SETUP: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingSparePhotoHeld: { PENCHANT_SMOKE_STAGE_FIRST_PHOTO_VIEWER: "1", PENCHANT_SMOKE_STAGE_PHOTO_ONLY_SETUP: "1", PENCHANT_SMOKE_STAGE_SPARE_PHOTO_HELD: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stagingGuestFeed: { PENCHANT_SMOKE_STAGING_GUEST_FEED: "1" },
  stagingIndicator: { PENCHANT_SMOKE_STAGING_INDICATOR: "1" },
  storeShare: { PENCHANT_SMOKE_STORE_SHARE: "1" },
  discoveryPresentation: { PENCHANT_SMOKE_DISCOVERY_PRESENTATION: "1" },
  outboundIntent: { PENCHANT_SMOKE_OUTBOUND_INTENT: "1" },
  externalSourceSession: { PENCHANT_SMOKE_SOURCE_SESSION: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  storeDestination: { PENCHANT_SMOKE_STORE_RETRY: "1" },
  listingRetryKeyboardFocus: { PENCHANT_SMOKE_LISTING_RECOVERY: "1", PENCHANT_SMOKE_LISTING_RETRY_KEYBOARD_FOCUS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  listingRecovery: { PENCHANT_SMOKE_LISTING_RECOVERY: "1" },
  shortListing: { PENCHANT_SMOKE_LISTING_MOBILE: "1" },
  relatedCaptionPreview: { PENCHANT_SMOKE_LISTING_MOBILE: "1", PENCHANT_SMOKE_RELATED_CAPTION_PREVIEW: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  listingPrice: { PENCHANT_SMOKE_LISTING_PRICE: "1" },
  sellerFollowSession: { PENCHANT_SMOKE_SELLER_FOLLOW_SESSION: "1" },
  sellerFollowRetryFocus: { PENCHANT_SMOKE_SELLER_FOLLOW_RETRY_FOCUS: "1" },
  sellerFollowersReturn: { PENCHANT_SMOKE_SELLER_FOLLOWERS_RETURN: "1" },
  sellerScrollReturn: { PENCHANT_SMOKE_SELLER_SCROLL_RETURN: "1" },
  sellerLoadRecovery: { PENCHANT_SMOKE_SELLER_LOAD_RECOVERY: "1" },
  sellerImpressions: { PENCHANT_SMOKE_SELLER_IMPRESSIONS: "1" },
  sellerPriceOrder: { PENCHANT_SMOKE_SELLER_PRICE_ORDER: "1" },
  creatorCaptionBrowse: { PENCHANT_SMOKE_CREATOR_CAPTION_BROWSE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorCaptionReturn: { PENCHANT_SMOKE_CREATOR_CAPTION_BROWSE: "1", PENCHANT_SMOKE_CREATOR_CAPTION_RETURN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorPhotoPath: { PENCHANT_SMOKE_CREATOR_PHOTO_PATH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorPrivatePhotoFeedback: { PENCHANT_SMOKE_CREATOR_PHOTO_FEEDBACK: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorPhotoRefresh: { PENCHANT_SMOKE_CREATOR_CAPTION_BROWSE: "1", PENCHANT_SMOKE_CREATOR_PHOTO_REFRESH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorIdentitySeparation: { PENCHANT_SMOKE_CREATOR_IDENTITY_SEPARATION: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorPhotoCredit: { PENCHANT_SMOKE_CREATOR_IDENTITY_SEPARATION: "1", PENCHANT_SMOKE_CREATOR_PHOTO_CREDIT: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  creatorDraftAccountBoundary: { PENCHANT_SMOKE_DRAFT_ACCOUNT_BOUNDARY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pendingPhotoPublish: { PENCHANT_SMOKE_PENDING_PHOTO_PUBLISH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  pickerNavigationBoundary: { PENCHANT_SMOKE_PENDING_PHOTO_PUBLISH: "1", PENCHANT_SMOKE_PICKER_NAVIGATION_BOUNDARY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioLocalPhotoReadDeadline: { PENCHANT_SMOKE_STUDIO_LOCAL_PHOTO_READ_DEADLINE: "1", PENCHANT_SMOKE_TAGGED_COMPOSER: "read-deadline", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioPhotoStorageDeadline: { PENCHANT_SMOKE_STUDIO_PHOTO_STORAGE_DEADLINE: "1", PENCHANT_SMOKE_TAGGED_COMPOSER: "storage-deadline", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioPublishEditViewerReceipts: { PENCHANT_SMOKE_STUDIO_PUBLISH_RECEIPT_DEADLINE: "1", PENCHANT_SMOKE_STUDIO_RECEIPT_LOOP: "1", PENCHANT_SMOKE_TAGGED_COMPOSER: "publish-deadline", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioPublishReceiptDeadline: { PENCHANT_SMOKE_STUDIO_PUBLISH_RECEIPT_DEADLINE: "1", PENCHANT_SMOKE_TAGGED_COMPOSER: "publish-deadline", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioPublishProgress: { PENCHANT_SMOKE_STUDIO_PUBLISH_PROGRESS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  studioReviewAccountSwitch: { PENCHANT_SMOKE_SELLER_PUBLISH: "1",
    PENCHANT_SMOKE_STUDIO_REVIEW_ACCOUNT_SWITCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  sellerReceiptAccountSwitch: { PENCHANT_SMOKE_SELLER_PUBLISH: "1", PENCHANT_SMOKE_SELLER_RECEIPT_ACCOUNT_SWITCH: "1" },
  sellerRecoverReceipt: { PENCHANT_SMOKE_SELLER_PUBLISH: "1", PENCHANT_SMOKE_SELLER_RECEIPT_RECOVERY: "1" },
  sellerPublish: { PENCHANT_SMOKE_SELLER_PUBLISH: "1" },
  communitySafetyPilot: { PENCHANT_SMOKE_COMMUNITY_SAFETY_PILOT: "1" },
  socialCommunityPilot: { PENCHANT_SMOKE_SOCIAL_COMMUNITY_PILOT: "1" },
  creatorSearchCommunityPilot: { PENCHANT_SMOKE_CREATOR_SEARCH_COMMUNITY: "1" },
  creatorSecondVisit: { PENCHANT_SMOKE_CREATOR_RETURN: "1" },
  creatorPublishAndReturn: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1" },
  creatorReturnFeedCaption: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_COMMUNITY_SAFETY_PILOT: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1" },
  creatorSavedReturn: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1", PENCHANT_SMOKE_CREATOR_SAVED_RETURN: "1" },
  creatorLibraryVisibility: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1", PENCHANT_SMOKE_CREATOR_SAVED_RETURN: "1", PENCHANT_SMOKE_JOINED_CREATOR_LIBRARY: "1" },
  creatorLibraryFreshSearch: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1", PENCHANT_SMOKE_CREATOR_SAVED_RETURN: "1", PENCHANT_SMOKE_JOINED_CREATOR_LIBRARY: "1", PENCHANT_SMOKE_CREATOR_FRESH_SEARCH: "1" },
  creatorViewingHistory: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1", PENCHANT_SMOKE_CREATOR_SAVED_RETURN: "1", PENCHANT_SMOKE_CREATOR_VIEWING_HISTORY: "1", PENCHANT_SMOKE_CREATOR_FRESH_SEARCH: "1" },
  creatorHistoryCaptionSearch: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_CREATOR_RETURN_CAPTION: "1", PENCHANT_SMOKE_CREATOR_SAVED_RETURN: "1", PENCHANT_SMOKE_CREATOR_VIEWING_HISTORY: "1", PENCHANT_SMOKE_HISTORY_CAPTION_SEARCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off", PENCHANT_SMOKE_CREATOR_FRESH_SEARCH: "1" },
  creatorReturnSafety: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1", PENCHANT_SMOKE_COMMUNITY_SAFETY_PILOT: "1" },
  creatorPublishAndRefresh: { PENCHANT_SMOKE_CREATOR_PUBLISH_AND_RETURN: "1", PENCHANT_SMOKE_CREATOR_PUBLISH_AND_REFRESH: "1" },
  coldStartPilot: { PENCHANT_SMOKE_COLD_START_PILOT: "1" },
  captionEditDiscoveryContinuity: { PENCHANT_SMOKE_CAPTION_EDIT_CONTINUITY: "1" },
  captionEditCollectionContinuity: { PENCHANT_SMOKE_CAPTION_EDIT_CONTINUITY: "1", PENCHANT_SMOKE_CAPTION_EDIT_COLLECTION: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  savedCaptionEditRefresh: { PENCHANT_SMOKE_CAPTION_EDIT_CONTINUITY: "1", PENCHANT_SMOKE_CAPTION_EDIT_SAVED_REFRESH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  savedCaptionSchemaFallback: { PENCHANT_SMOKE_SAVED_CAPTION_SCHEMA_FALLBACK: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  approvedPhotoCaptionSearch: { PENCHANT_SMOKE_SEARCH_PHOTO_CAPTION: "1" },
  photoCaptionFallback: { PENCHANT_SMOKE_PHOTO_CAPTION_FALLBACK: "1" },
  feedPhotoCaption: { PENCHANT_SMOKE_FEED_PHOTO_CAPTION: "1" },
  photoCaptionPilot: { PENCHANT_SMOKE_PHOTO_CAPTION_PILOT: "1" },
  photoLedPilot: { PENCHANT_SMOKE_PHOTO_LED_PILOT: "1" },
  sharePublicPost: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1" },
  sharePublicPostDeadline: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_POST_DEADLINE: "1" },
  inviteGuestEmptyDiscovery: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_EMPTY_DISCOVERY: "1" },
  inviteGuestFindAnotherPhoto: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1" },
  inviteGuestFindAuthoredPhotoAfterOutage: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_ALTERNATIVE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteGuestFindAuthoredPhotoAfterHeldCatalog: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_ALTERNATIVE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_HELD_CATALOG: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteDelayedAuthWithdrawnPrivateSearch: { PENCHANT_SMOKE_INVITE_DELAYED_AUTH: "1", PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_ALTERNATIVE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_HELD_CATALOG: "1", PENCHANT_SMOKE_INVITE_PRIVATE_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteDelayedAuthPhotoOnly: { PENCHANT_SMOKE_INVITE_DELAYED_AUTH: "1", PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_INVITE_WITHOUT_OPTIONAL_TERMS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteGuestRecoverAndReportPrivately: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_ALTERNATIVE: "1", PENCHANT_SMOKE_INVITE_AUTHORED_HELD_CATALOG: "1", PENCHANT_SMOKE_INVITE_PRIVATE_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteGuestFindByCaption: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_ALTERNATE: "1", PENCHANT_SMOKE_GUEST_CAPTION_ALTERNATE: "1" },
  inviteGuestHiddenDuringSignIn: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1" },
  inviteGuestColdSearchKeyboardFocus: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_INVITE_FOCUS_COLD_SEARCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteGuestColdSearchPointerPass: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_REVOKED: "1", PENCHANT_SMOKE_INVITE_POINTER_COLD_SEARCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  inviteGuestSave: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1" },
  inviteGuestWithoutOptionalTerms: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1", PENCHANT_SMOKE_GUEST_SHARED_POST_SAVE: "1", PENCHANT_SMOKE_INVITE_WITHOUT_OPTIONAL_TERMS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  shareNewCreatorPhoto: { PENCHANT_SMOKE_SHARE_NEW_CREATOR_PHOTO: "1" },
  sharePublicCreatorPhoto: { PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1", PENCHANT_SMOKE_SHARE_PUBLIC_CAPTION: "1" },
  studioPrivateFeedback: { PENCHANT_SMOKE_STUDIO_PRIVATE_FEEDBACK: "1" },
  studioRecoveryPrivateFeedback: { PENCHANT_SMOKE_STUDIO_PRIVATE_FEEDBACK: "1",
    PENCHANT_SMOKE_STUDIO_FEEDBACK_AFTER_UPLOAD_REJECTION: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  ledgerSessionBoundary: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_SESSION_BOUNDARY: "1" },
  ledgerGuestSearchReturn: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_GUEST_SEARCH_RETURN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  ledgerGuestPhotoDefaultReturn: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_GUEST_SEARCH_RETURN: "1", PENCHANT_SMOKE_LEDGER_GUEST_PHOTO_DEFAULT: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  ledgerGuestProfileReturn: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_GUEST_SEARCH_RETURN: "1", PENCHANT_SMOKE_LEDGER_GUEST_PROFILE_RETURN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  ledgerNetworkDeadline: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_DRAFT_CHOICE: "1", PENCHANT_SMOKE_LEDGER_NETWORK_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  feedbackLedger: { PENCHANT_SMOKE_LEDGER: "1" },
  feedbackLedgerDraftChoice: { PENCHANT_SMOKE_LEDGER: "1", PENCHANT_SMOKE_LEDGER_DRAFT_CHOICE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  commerceJourney: { PENCHANT_SMOKE_COMMERCE_JOURNEY: "1" },
  sellerFirstListing: { PENCHANT_SMOKE_SELLER_FIRST_LISTING: "1" },
  uploadValidation: { PENCHANT_SMOKE_UPLOAD_VALIDATION: "1" },
  stageAuthorPendingText: { PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT: "1", PENCHANT_SMOKE_STAGE_AUTHOR_PENDING_TEXT: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  stageBrowserHeicDraftRecovery: { PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  captionEditPendingPrivateLedger: { PENCHANT_SMOKE_CAPTION_EDIT_CONFLICT: "1", PENCHANT_SMOKE_PENDING_POST_EDIT: "ledger", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  captionEditPending: { PENCHANT_SMOKE_CAPTION_EDIT_CONFLICT: "1", PENCHANT_SMOKE_PENDING_POST_EDIT: "status", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditWriteDeadline: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "held", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditWriteGateway: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "gateway", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditLostReceiptApplied: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "applied", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditLostReceiptNotApplied: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "not-applied", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditLostReceiptViewer: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "returning-viewer", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  postEditLostReceiptReadRetry: { PENCHANT_SMOKE_POST_EDIT_LOST_RECEIPT: "read-retry", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  captionEditConflict: { PENCHANT_SMOKE_CAPTION_EDIT_CONFLICT: "1" },
  sellerEdit: { PENCHANT_SMOKE_SELLER_EDIT_SESSION: "1" },
  signOutRetry: { PENCHANT_SMOKE_SIGN_OUT_RETRY: "1" },
  historyRecovery: { PENCHANT_SMOKE_HISTORY_RECOVERY: "1" },
  creatorBlockPreservesLibraries: { PENCHANT_SMOKE_HISTORY_BLOCK_RETURN: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  viewingHistoryLoadedPhoto: { PENCHANT_SMOKE_HISTORY_LOADED_PHOTO: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  viewingHistoryAccountSwitch: { PENCHANT_SMOKE_HISTORY_ACCOUNT_SWITCH: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  viewingHistoryUnavailable: { PENCHANT_SMOKE_HISTORY_UNAVAILABLE: "1" },
  viewingHistoryTabClear: { PENCHANT_SMOKE_HISTORY_TAB_CLEAR: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  viewingHistory: { PENCHANT_SMOKE_RECENTLY_VIEWED: "1" },
  viewingHistoryOnboarding: { PENCHANT_SMOKE_RECENTLY_VIEWED: "1", PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  foregroundDwell: { PENCHANT_SMOKE_DWELL_VIEWER: "1" },
  savedPhotoRetry: { PENCHANT_SMOKE_SAVED_PHOTO_RETRY: "1" },
  savedUnavailable: { PENCHANT_SMOKE_SAVED_UNAVAILABLE: "1" },
  savedEmpty: { PENCHANT_SMOKE_SAVED_EMPTY: "1" },
  savedCatalogRecovery: { PENCHANT_SMOKE_SAVED_RECOVERY: "1" },
  searchFollow: { PENCHANT_SMOKE_SEARCH_FOLLOW: "1" },
  reactionSession: { PENCHANT_SMOKE_REACTION_OWNERSHIP: "1" },
  profileSignIn: { PENCHANT_SMOKE_PROFILE_RETURN: "1" },
  profileOnboarding: { PENCHANT_SMOKE_PROFILE_RETURN: "1", PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1" },
  profileControls: { PENCHANT_SMOKE_PROFILE_CONTROLS: "1" },
  profileReadDeadline: { PENCHANT_SMOKE_PROFILE_READ_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfilePendingSave: { PENCHANT_SMOKE_EDIT_PROFILE_PENDING_SAVE: "reject", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfilePendingSavePrivateLedger: { PENCHANT_SMOKE_EDIT_PROFILE_PENDING_SAVE: "ledger", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfilePendingSaveConfirmed: { PENCHANT_SMOKE_EDIT_PROFILE_PENDING_SAVE: "success", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfileAccountBoundary: { PENCHANT_SMOKE_EDIT_PROFILE_ACCOUNT_BOUNDARY: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfileReadDeadline: { PENCHANT_SMOKE_EDIT_PROFILE_READ_DEADLINE: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  editProfileRecoveryPrivateLedger: { PENCHANT_SMOKE_EDIT_PROFILE_READ_DEADLINE: "1", PENCHANT_SMOKE_EDIT_PROFILE_PRIVATE_LEDGER: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "off" },
  profileRetry: { PENCHANT_SMOKE_PROFILE_RETRY: "1" },
  reportKeyboard: { PENCHANT_SMOKE_REPORT_KEYBOARD: "1" },
  feedOptions: { PENCHANT_SMOKE_FEED_OPTIONS: "1" },
  feedImpressions: { PENCHANT_SMOKE_FEED_IMPRESSIONS: "1" },
  gridImpressions: { PENCHANT_SMOKE_GRID_IMPRESSIONS: "1" },
  replacedGridPhotoRace: { PENCHANT_SMOKE_REPLACED_GRID_PHOTO_RACE: "1" },
  searchFreshAccountBoundary: { PENCHANT_SMOKE_SEARCH_FRESH_ACCOUNT_BOUNDARY: "1" },
  searchFreshPhotos: { PENCHANT_SMOKE_SEARCH_FRESH_PHOTOS: "1" },
  searchRecovery: { PENCHANT_SMOKE_SEARCH_RECOVERY: "1" },
  searchControls: { PENCHANT_SMOKE_SEARCH_PRIVACY: "1" },
  searchMetadata: { PENCHANT_SMOKE_SEARCH_METADATA: "1" },
  searchMetadataStall: { PENCHANT_SMOKE_SEARCH_METADATA: "1", PENCHANT_SMOKE_SEARCH_METADATA_STALL: "1" },
  sellerMissingAction: { PENCHANT_SMOKE_SELLER_MISSING_ACTION: "1" },
  searchMissingAction: { PENCHANT_SMOKE_SEARCH_MISSING_ACTION: "1" },
  searchMissingReturn: { PENCHANT_SMOKE_SEARCH_MISSING_RETURN: "1" },
  searchBrowseReturn: { PENCHANT_SMOKE_SEARCH_BROWSE_RETURN: "1" },
  searchPriceOrder: { PENCHANT_SMOKE_SEARCH_PRICE_ORDER: "1" },
  brandLink: { PENCHANT_SMOKE_BRAND_ENCODING: "1" },
  browseRecovery: { PENCHANT_SMOKE_BROWSE_RECOVERY: "1" },
  sparseBrandJourney: { PENCHANT_SMOKE_SPARSE_BRAND_JOURNEY: "1" },
  searchFilterEscape: { PENCHANT_SMOKE_SEARCH_FILTER_ESCAPE: "1" },
  departmentReturn: { PENCHANT_SMOKE_DEPARTMENT_RETURN: "1" },
  browsePriceOrder: { PENCHANT_SMOKE_BROWSE_PRICE_ORDER: "1" },
  followStatusGuard: { PENCHANT_SMOKE_FOLLOW_STATUS_GUARD: "1" },
  sellerSearchRetry: { PENCHANT_SMOKE_SELLER_SEARCH_RETRY: "1" },
  authorPhotoReviewAccountBoundary: { PENCHANT_SMOKE_AUTHOR_REVIEW_ACCOUNT_BOUNDARY: "1" },
  authorPhotoReviewRefresh: { PENCHANT_SMOKE_AUTHOR_REVIEW_REFRESH: "1" },
  authorPhotoReview: { PENCHANT_SMOKE_AUTHOR_PHOTO_REVIEW: "1" },
  coveredPhoto: { PENCHANT_SMOKE_MODERATED_PHOTO: "1" },
  listingPhotoRetry: { PENCHANT_SMOKE_LISTING_PHOTO_RETRY: "1" },
  photoRetry: { PENCHANT_SMOKE_FEED_PHOTO_RETRY: "1" },
  mockPrivatePhoto: { PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT: "1" },
  mockReplacementLostReceipt: { PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT: "1", PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK: "1" },
  mockTaggedReplacementLostReceipt: { PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT: "1", PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK: "1", PENCHANT_SMOKE_TAGGED_REPLACEMENT: "1" },
});

const groups = Object.freeze({
  quick: ["core"],
  photoSuggestionPilot: [
    "taggedComposerCatalog", "pickedPhotoBarcodeSuggestion", "pickedPhotoSuggestBrand",
    "pickedPhotoNavigationBoundary", "pickedPhotoViewerLoop", "taggedComposerRejectionPrivateLedger",
  ],
  recovery: ["studio", "onboardingResume", "setupRetry", "onboardingRetry", "catalogRace", "emptyFeed", "savedRetry", "sellerEdit", "signOutRetry", "viewingHistory", "profileRetry"],
  media: ["coveredPhoto", "photoRetry", "mockPrivatePhoto"],
  discovery: ["emptyFeed", "catalogRace", "feedImpressions"],
  buyerPilotReadiness: [
    "buyerShortSignIn", "buyerKeyboardSignIn", "buyerPasswordVisibility", "buyerSignupConfirmation", "listingSignInOnboarding",
    "feedRecovery", "searchMetadata", "searchBrowseReturn", "sparseBrandJourney", "searchFilterEscape",
    "savedActions", "core",
  ],
  buyerBrowse: [
    "searchControls", "searchMetadata", "sellerSearchRetry", "followingDiscovery",
    "searchPriceOrder", "browsePriceOrder", "sellerPriceOrder", "savedOrder", "viewingHistory",
  ],
  listingDetails: [
    "shortListing", "listingPrice", "brandLink", "listingRecovery", "stagingGuestListing",
    "storeDestination", "storeShare", "reactionReadGuard", "listingPhotoRetry", "reportKeyboard",
  ],
  searchContinuation: ["stagingGuestSearch", "stagingGuestSearchOnboarding", "searchRecovery", "searchBrowseReturn"],
  discoveryNavigation: [
    "searchControls", "searchBrowseReturn", "searchMissingReturn", "searchMissingAction", "sellerMissingAction", "searchPriceOrder", "sellerSearchRetry", "searchRecovery",
    "departmentReturn", "browseRecovery", "browsePriceOrder", "brandLink", "sparseBrandJourney", "searchFilterEscape",
  ],
  savedPhotoLibrary: [
    "savedCaptionWorkshop", "savedCaptionEditRefresh", "savedCaptionSchemaFallback",
    "creatorHistoryCaptionSearch", "viewingHistoryAccountSwitch", "viewingHistoryTabClear",
  ],
  buyerLibrary: [
    "savedEmpty", "savedRetry", "savedCatalogRecovery", "savedOrder", "savedActions",
    "viewingHistory", "historyRecovery", "reactionReadGuard",
  ],
  sellerNavigation: [
    "sellerLoadRecovery", "sellerPriceOrder", "sellerScrollReturn", "sellerImpressions",
    "sellerFollowersReturn", "sellerFollowRetryFocus", "sellerFollowSession",
  ],
  shopFreeCommunityPilot: ["socialCommunityPilot", "communitySafetyPilot", "coldStartPilot", "emptyFeed", "feedbackLedger"],
  firstCommunityPilot: ["socialCommunityPilot", "coldStartPilot", "feedbackLedger", "sharePublicPost", "uploadValidation"],
  communityPilot: ["coldStartPilot", "photoLedPilot", "skipTasteSetup", "feedbackLedger", "sharePublicPost", "photoCaptionFallback"],
  communityReview: [
    "coldStartPilot", "creatorReturnFeedCaption", "shareNewCreatorPhoto",
    "inviteGuestFindAnotherPhoto", "searchMissingAction", "feedbackLedger",
  ],
  creatorViewerWorkshopReview: [
    "coldStartPilot", "sellerRecoverReceipt", "creatorLibraryFreshSearch",
    "studioPrivateFeedback", "feedbackLedger", "viewingHistoryAccountSwitch",
  ],
  returningPhotoLibrary: [
    "creatorLibraryFreshSearch", "searchFreshPhotos", "savedUnavailable",
    "viewingHistoryUnavailable", "viewingHistoryAccountSwitch",
  ],

  returningPhotoPilotRehearsal: [
    "stagingReturningPhotoHistory", "viewingHistoryAccountSwitch", "viewingHistoryUnavailable",
  ],
  returningPhotoSourceIntegration: [
    "stagingReturningPhotoSource", "viewingHistoryLoadedPhoto", "externalSourceSession",
  ],
  linkedPhotoPilotRehearsal: [
    "stagingPhotoReviewRace", "stagingGuestCreator", "stagingSetupBlockedLedger",
    "creatorPrivatePhotoFeedback",
  ],
  stagingEntryRecovery: [
    "stagingPhotoReviewRace", "stagingSetupAccountBoundary", "stagingGuestCreator",
    "stagingCategoryCancelSignIn", "sellerLoadRecovery",
  ],
  firstViewAndPrivateFeedback: [
    "stagingSetupBlockedLedger", "stagingBrandSetupBack", "stagingCategoryPhotoSaveLedger", "brandLink",
  ],
  collectionContinuity: [
    "collectionFreshPhotos", "stagingBrandSignIn", "stagingCategorySignIn", "stagingCategoryReturningSignIn",
    "browseRecovery", "sparseBrandJourney", "viewingHistory",
  ],
  creatorPhotoPilotReview: [
    "creatorPhotoCredit", "creatorCaptionBrowse", "creatorCaptionReturn",
    "creatorPhotoRefresh", "collectionCaptionSearch", "creatorPrivatePhotoFeedback",
  ],
  workshopPhotoDiscovery: [
    "workshopCategoryHandoff", "populatedCollectionRefresh", "collectionCaptionSearch",
    "relatedCaptionPreview", "sparseRelatedEscape", "captionEditCollectionContinuity",
    "stagingCategoryReturningSignIn",
  ],
  photoFirstAuthorAndBrowse: [
    "clearOptionalPhotoDetails", "browsePriceOrder", "sparseBrandJourney", "browseRecovery", "sellerEdit",
  ],
  photoPilotFirstRunResilience: [
    "stagingSparsePhotoRecovery", "stageBrowserHeicDraftRecovery", "creatorViewingHistory",
    "viewingHistoryTabClear", "sellerRecoverReceipt", "feedbackLedger",
  ],
  workshopCaptionOperatorReview: ["inviteGuestFindByCaption", "feedbackLedger", "coldStartPilot"],
  photoCaptionContinuity: [
    "captionEditDiscoveryContinuity", "approvedPhotoCaptionSearch", "creatorLibraryFreshSearch", "searchFreshAccountBoundary",
    "searchFreshPhotos", "searchMetadata", "searchPriceOrder",
  ],
  photoFirstDiscovery: [
    "approvedPhotoCaptionSearch", "creatorLibraryFreshSearch", "searchMetadata", "searchBrowseReturn",
    "sellerSearchRetry", "searchFreshPhotos", "searchPriceOrder",
  ],
  photoAccountContinuity: [
    "sellerReceiptAccountSwitch", "authorPhotoReviewAccountBoundary", "viewingHistoryAccountSwitch",
  ],
  workshopPhotoContinuity: [
    "coldStartPilot", "emptyFeedFreshPhotos", "authorPhotoReviewRefresh", "creatorLibraryFreshSearch",
  ],
  photoReadRefresh: ["emptyFeedFreshPhotos", "authorPhotoReviewRefresh", "stagingGuestFeed", "listingRecovery"],
  photoPilotWithPrivateFeedback: [
    "authorPhotoReview", "coldStartPilot", "creatorReturnFeedCaption", "shareNewCreatorPhoto",
    "inviteGuestEmptyDiscovery", "feedbackLedger", "emptyFeed",
  ],
  commercePilot: ["commerceJourney", "sellerFirstListing", "savedActions", "storeDestination", "outboundIntent", "discoveryPresentation"],
  studioEndToEndRecoveryGate: [
    "studioLocalPhotoReadDeadline", "studioPhotoStorageDeadline", "studioPublishReceiptDeadline",
    "studioPublishEditViewerReceipts", "postEditWriteDeadline", "postEditWriteGateway", "postEditLostReceiptNotApplied",
  ],
  studioPublishRecoveryGate: [
    "studioLocalPhotoReadDeadline", "studioPhotoStorageDeadline", "studioPublishReceiptDeadline",
    "postEditLostReceiptViewer", "postEditLostReceiptNotApplied",
  ],
  sellerStudio: ["uploadValidation", "sellerPublish", "sellerFirstListing", "sellerEdit", "studio", "signOutRetry"],
  mobileCreatorRelease: ["stagingIndicator", "taggedComposerCaptionBackup", "stageBrowserHeicDraftRecovery",
    "studioPublishProgress", "taggedComposerRecoveredProductDiscovery", "sellerReceiptAccountSwitch", "mockPrivatePhoto"],
  creatorControlsContinuity: ["taggedComposerKeyboard", "taggedComposerAccentedBrand", "taggedComposerManualCategory",
    "taggedComposerFallback", "taggedComposerRejectionPrivateLedger", "ledgerSessionBoundary"],
  creatorReplacementContinuity: ["mockReplacementLostReceipt", "mockPrivatePhoto", "stageAuthorPendingText", "viewingHistory"],
  photoLedPilotRehearsal: ["stageBrowserHeicDraftRecovery", "taggedComposerRecoveredProductDiscovery",
    "taggedCaptionEdit", "mockTaggedReplacementLostReceipt", "inviteGuestSave", "stagingCategoryPhotoSaveLedger"],
  creatorCatalogContinuity: ["taggedComposerSlowCatalog", "taggedComposerManualCategory", "taggedComposerBarcodeLookup",
    "taggedComposerModelAndAlias", "taggedComposerRecoveredProductDiscovery", "studioPublishProgress",
    "studioReviewAccountSwitch", "stageAuthorPendingText"],
  profileSignInContexts: [
    "savedEmpty", "savedCatalogRecovery", "searchControls", "searchFollow", "reactionSession", "studio",
  ],
  profileLibrary: [
    "profileControls", "profileOnboarding", "profileRetry", "savedActions", "savedRetry", "historyRecovery",
  ],
  feedNavigation: [
    "followingDiscovery", "followingOnboarding", "followingRecovery", "feedRecovery", "emptyFeed", "feedImpressions", "stagingGuestFeed", "feedOptions", "discoveryRanking",
  ],
  all: Object.keys(suites),
});

const profileName = "scripts/test-iphone-beta-web.mjs";
const workspace = fileURLToPath(new URL("..", import.meta.url));
const isOwn = (object, key) => Object.hasOwn(object, key);
const receiptRevision = /^[a-f0-9]{40}$/;

export function cleanReceiptSource(directory = workspace, base = process.env) {
  const env = Object.fromEntries(Object.entries(base).filter(([key]) => !/^git_/i.test(key)));
  const git = (...args) => spawnSync("git", ["--no-pager", "-c", "core.fsmonitor=false", ...args], {
    cwd: directory, env: { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_REPLACE_OBJECTS: "1" },
    timeout: 10000, encoding: "utf8", windowsHide: true, maxBuffer: 1024 * 1024,
  });
  const head = git("rev-parse", "--verify", "HEAD");
  const status = git("status", "--porcelain", "--untracked-files=normal");
  return head.status === 0 && receiptRevision.test(head.stdout.trim()) &&
    status.status === 0 && !status.stdout.trim() ? head.stdout.trim() : null;
}

export function selectChecks(args) {
  const requested = [];
  let plan = false;
  let list = false;
  let keepGoing = false;
  let evidencePath;
  let sourceSha;
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === "--plan") plan = true;
    else if (flag === "--list") list = true;
    else if (flag === "--keep-going") keepGoing = true;
    else if (flag === "--evidence") {
      if (evidencePath !== undefined) throw new Error("Supply one evidence file.");
      evidencePath = args[++index];
      if (!evidencePath || evidencePath.startsWith("-") || !evidencePath.endsWith(".ndjson") || /[\r\n]/.test(evidencePath)) {
        throw new Error("Provide an unused .ndjson evidence file.");
      }
    } else if (flag === "--evidence-for") {
      const value = args[++index];
      if (sourceSha !== undefined || !receiptRevision.test(value ?? "")) throw new Error("Provide one exact Git revision.");
      sourceSha = value;
    } else if (flag === "--suite" || flag === "--group") {
      const name = args[++index];
      const names = flag === "--suite" ? suites : groups;
      if (!name || !isOwn(names, name)) throw new Error(`Unknown ${flag.slice(2)}: ${name ?? "(missing)"}`);
      requested.push(...(flag === "--suite" ? [name] : groups[name]));
    } else {
      throw new Error(`Unknown argument: ${flag}`);
    }
  }
  if (sourceSha !== undefined && (!evidencePath || list)) throw new Error("Revision-bound proof needs an evidence file.");
  return { names: [...new Set(requested.length ? requested : groups.quick)], plan, list,
    ...(keepGoing ? { keepGoing } : {}),
    ...(evidencePath === undefined ? {} : { evidencePath }), ...(sourceSha === undefined ? {} : { sourceSha }),
  };
}

export function environmentForCheck(base, name) {
  if (!isOwn(suites, name)) throw new Error(`Unknown suite: ${name}`);
  const env = offlineFixtureParentEnvironment(base);
  return {
    ...env,
    CI: "1",
    EXPO_OFFLINE: "1",
    EXPO_NO_DOTENV: "1",
    EXPO_NO_TELEMETRY: "1",
    ...suites[name],
  };
}

export function runPilotChecks(argv = process.argv.slice(2), run = spawnSync, reporter = console, observeRevision = cleanReceiptSource) {
  let selection;
  try {
    selection = selectChecks(argv);
  } catch (error) {
    reporter.error(error.message);
    return 2;
  }
  if (selection.list) {
    for (const [group, names] of Object.entries(groups)) reporter.log(`${group}: ${names.join(", ")}`);
    return 0;
  }
  let evidence;
  if (!selection.plan && selection.sourceSha) {
    const output = relative(workspace, resolve(selection.evidencePath));
    if (!isAbsolute(output) && output !== ".." && !output.startsWith(".." + sep)) {
      reporter.error("Write exact-revision receipts outside the worktree.");
      return 2;
    }
    if (observeRevision() !== selection.sourceSha) {
      reporter.error("The clean checkout does not match the requested revision.");
      return 2;
    }
  }
  if (!selection.plan && selection.evidencePath) {
    try {
      evidence = openSync(selection.evidencePath, "wx", 0o600);
    } catch {
      reporter.error("Could not create a new evidence file. Existing files are not overwritten.");
      return 2;
    }
  }
  const record = (row) => {
    if (evidence !== undefined) writeSync(evidence, JSON.stringify(row) + "\n");
  };
  try {
    if (selection.sourceSha) record({ event: "source", sourceSha: selection.sourceSha });
    let firstFailureExit = 0;
    let failed = 0;
    let passed = 0;
    for (const name of selection.names) {
      reporter.log(`${selection.plan ? "Would run" : "Running"} ${name} (isolated browser fixture)`);
      if (selection.plan) continue;
      const startedAt = new Date().toISOString();
      const started = performance.now();
      record({ suite: name, event: "started", at: startedAt });
      let result;
      try {
        result = run(process.execPath, ["--test", profileName], {
          cwd: workspace, env: environmentForCheck(process.env, name), stdio: "inherit",
        });
      } catch {
        result = { error: true, status: null, signal: null };
      }
      const elapsed = Math.round(performance.now() - started);
      const finishedAt = new Date().toISOString();
      const drifted = selection.sourceSha && observeRevision() !== selection.sourceSha;
      const status = drifted ? "interrupted" : result.error ? "failed" : result.signal || result.status == null ? "interrupted"
        : result.status === 0 ? "passed" : "failed";
      record({ suite: name, event: "finished", at: finishedAt, durationMs: elapsed, status });
      if (drifted) {
        reporter.error("The checkout changed during the run; the check is not an exact-revision pass.");
        return 1;
      }
      if (status !== "passed") {
        reporter.error(`Pilot check failed: ${name}`);
        // Continue only after a fixture itself finished with a failing exit.
        // A launch failure, signal or revision change must never lead us into
        // another test whose result could be mistaken for this same run.
        if (!selection.keepGoing || result.error || status === "interrupted") return firstFailureExit || result.status || 1;
        firstFailureExit ||= result.status || 1;
        failed++;
      } else {
        passed++;
      }
    }
    if (failed) {
      reporter.error(`Isolated browser checks: ${passed} passed, ${failed} failed.`);
      return firstFailureExit;
    }
    if (!selection.plan) {
      reporter.log(`Passed ${selection.names.length} isolated browser ${selection.names.length === 1 ? "check" : "checks"}.`);
    }
    return 0;
  } catch {
    reporter.error("Could not record pilot evidence. No result was assumed for unfinished tests.");
    return 1;
  } finally {
    if (evidence !== undefined) closeSync(evidence);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runPilotChecks();
}
