import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { offlineFixtureParentEnvironment } from "./fixtures/offline-environment.mjs";
import { offlineNativeEnvironment } from "./check-native-pilot.mjs";
import { cleanReceiptSource, environmentForCheck, runPilotChecks, selectChecks } from "./pilot-regressions.mjs";

test("picks an explicit deduplicated group in a stable order", () => {
  assert.deepEqual(selectChecks([]), { names: ["core"], plan: false, list: false });
  assert.deepEqual(selectChecks(["--group", "discovery", "--suite", "catalogRace", "--plan"]), {
    names: ["emptyFeed", "catalogRace", "feedImpressions"], plan: true, list: false,
  });
  assert.throws(() => selectChecks(["--suite", "constructor"]), /Unknown suite/);
  assert.throws(() => selectChecks(["--group"]), /Unknown group/);
});

test("buyer browsing groups the isolated Search, category, brand, Saved, and history checks", () => {
  const options = selectChecks(["--group", "buyerBrowse", "--suite", "browsePriceOrder"]);
  assert.deepEqual(options, {
    names: [
      "searchControls", "searchMetadata", "sellerSearchRetry", "followingDiscovery",
      "searchPriceOrder", "browsePriceOrder", "sellerPriceOrder", "savedOrder", "viewingHistory",
    ],
    list: false, plan: false,
  });
  for (const name of options.names) {
    const env = environmentForCheck({ SUPABASE_ACCESS_TOKEN: "not-for-tests", EXPO_PUBLIC_SUPABASE_URL: "not-for-tests" }, name);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("listing details can be planned without running a hosted or device check", () => {
  const messages = [];
  const reporter = { log(message) { messages.push(message); }, error() { assert.fail("unexpected plan error"); } };
  const args = ["--group", "listingDetails", "--suite", "listingRecovery", "--plan"];
  assert.equal(runPilotChecks(args, () => assert.fail("plan must not run"), reporter), 0);
  assert.deepEqual(messages, [
    "shortListing", "listingPrice", "brandLink", "listingRecovery", "stagingGuestListing",
    "storeDestination", "storeShare", "reactionReadGuard", "listingPhotoRetry", "reportKeyboard",
  ].map((name) => `Would run ${name} (isolated browser fixture)`));
  for (const name of selectChecks(args).names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("Profile recovery is in the offline group and ignores inherited report smoke flags", () => {
  const selected = selectChecks(["--group", "recovery", "--suite", "profileRetry", "--plan"]);
  assert.equal(selected.names.filter((name) => name === "profileRetry").length, 1);
  const env = environmentForCheck({ PENCHANT_SMOKE_REPORT_KEYBOARD: "1", EXPO_PUBLIC_SUPABASE_URL: "not-for-tests" }, "profileRetry");
  assert.equal(env.PENCHANT_SMOKE_PROFILE_RETRY, "1");
  assert.equal(env.PENCHANT_SMOKE_REPORT_KEYBOARD, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.EXPO_OFFLINE, "1");
});

test("seller Studio covers draft validation, publish, edits, and sign-in recovery in isolation", () => {
  const choice = selectChecks(["--group", "sellerStudio", "--suite", "sellerPublish", "--plan"]);
  assert.deepEqual(choice, {
    names: ["uploadValidation", "sellerPublish", "sellerFirstListing", "sellerEdit", "studio", "signOutRetry"], plan: true, list: false,
  });
  for (const name of choice.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_SERVICE_ROLE_KEY: "not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
      PENCHANT_SMOKE_SELLER_INDEX_TRIAL: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.PENCHANT_SMOKE_SELLER_INDEX_TRIAL, undefined);
  }
});

test("mobile creator release rehearses setup, caption backup, photo recovery and account isolation", () => {
  const { names } = selectChecks(["--group", "mobileCreatorRelease", "--keep-going"]);
  assert.deepEqual(names, ["stagingIndicator", "taggedComposerCaptionBackup", "stageBrowserHeicDraftRecovery",
    "studioPublishProgress", "taggedComposerRecoveredProductDiscovery", "sellerReceiptAccountSwitch", "mockPrivatePhoto"]);
  for (const name of names) {
    const env = environmentForCheck({ PENCHANT_STAGING_PUBLIC_KEY: "do-not-use", EXPO_PUBLIC_SUPABASE_URL: "hosted" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_STAGING_PUBLIC_KEY, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("creator catalog continuity keeps optional tagging and post review on isolated fixtures", () => {
  const selected = selectChecks(["--group", "creatorCatalogContinuity", "--keep-going"]);
  assert.deepEqual(selected.names, ["taggedComposerSlowCatalog", "taggedComposerManualCategory", "taggedComposerBarcodeLookup",
    "taggedComposerModelAndAlias", "taggedComposerRecoveredProductDiscovery", "studioPublishProgress",
    "studioReviewAccountSwitch", "stageAuthorPendingText"]);
  for (const name of selected.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "hosted" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("replacement continuity keeps confirmation, private preview, pending review and history offline", () => {
  const selected = selectChecks(["--group", "creatorReplacementContinuity"]);
  assert.deepEqual(selected.names, ["mockReplacementLostReceipt", "mockPrivatePhoto", "stageAuthorPendingText", "viewingHistory"]);
  for (const name of selected.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "hosted", PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK: "misconfigured" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK, name === "mockReplacementLostReceipt" ? "1" : undefined);
  }
});

test("combined photo-first replacement relies only on its own fixture flags", () => {
  const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "hosted", EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1" },
    "mockTaggedReplacementLostReceipt");
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT, undefined);
  assert.equal(env.PENCHANT_SMOKE_TAGGED_REPLACEMENT, "1");
  assert.equal(env.PENCHANT_SMOKE_STAGING_REPLACEMENT_LOST_ACK, "1");
  assert.equal(environmentForCheck({ PENCHANT_SMOKE_TAGGED_REPLACEMENT: "1" }, "mockPrivatePhoto").PENCHANT_SMOKE_TAGGED_REPLACEMENT, undefined);
});

test("photo-led pilot rehearses the original post through optional sharing and private feedback offline", () => {
  const plan = selectChecks(["--group", "photoLedPilotRehearsal", "--keep-going"]);
  assert.deepEqual(plan.names, ["stageBrowserHeicDraftRecovery", "taggedComposerRecoveredProductDiscovery",
    "taggedCaptionEdit", "mockTaggedReplacementLostReceipt", "inviteGuestSave", "stagingCategoryPhotoSaveLedger"]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "hosted",
      EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT: "1",
      PENCHANT_SMOKE_TAGGED_REPLACEMENT: "1",
    }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_PHOTO_REPLACEMENT, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.PENCHANT_SMOKE_TAGGED_REPLACEMENT, name === "mockTaggedReplacementLostReceipt" ? "1" : undefined);
  }
});

test("the photo rejection feedback rehearsal uses an isolated Ledger fixture", () => {
  const { names } = selectChecks(["--suite", "studioRecoveryPrivateFeedback"]);
  assert.deepEqual(names, ["studioRecoveryPrivateFeedback"]);
  const env = environmentForCheck({ SUPABASE_SERVICE_ROLE_KEY: "not-for-tests",
    EXPO_PUBLIC_SUPABASE_URL: "hosted", PENCHANT_SMOKE_ENABLE_ACCOUNT_DELETION: "1" }, names[0]);
  assert.equal(env.PENCHANT_SMOKE_STUDIO_PRIVATE_FEEDBACK, "1");
  assert.equal(env.PENCHANT_SMOKE_STUDIO_FEEDBACK_AFTER_UPLOAD_REJECTION, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
});

test("creator controls verify optional tags and private upload feedback without hosted settings", () => {
  const plan = selectChecks(["--group", "creatorControlsContinuity"]);
  assert.deepEqual(plan.names, ["taggedComposerKeyboard", "taggedComposerAccentedBrand", "taggedComposerManualCategory",
    "taggedComposerFallback", "taggedComposerRejectionPrivateLedger", "ledgerSessionBoundary"]);
  for (const name of plan.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "hosted", EXPO_PUBLIC_ENABLE_LEDGER: "1" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("Profile sign-in contexts include browsing and session fixture checks without hosted configuration", () => {
  const args = ["--group", "profileSignInContexts", "--suite", "studio", "--plan"];
  const plan = selectChecks(args);
  assert.deepEqual(plan.names, ["savedEmpty", "savedCatalogRecovery", "searchControls", "searchFollow", "reactionSession", "studio"]);
  assert.equal(plan.plan, true);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("Profile library groups account navigation, Saved recovery, and local history cleanup", () => {
  const plan = selectChecks(["--group", "profileLibrary", "--suite", "savedActions", "--plan"]);
  assert.deepEqual(plan.names, [
    "profileControls", "profileOnboarding", "profileRetry", "savedActions", "savedRetry", "historyRecovery",
  ]);
  assert.equal(plan.plan, true);
  for (const name of plan.names) {
    const env = environmentForCheck({
      SUPABASE_SERVICE_ROLE_KEY: "not-for-tests", EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
      PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "1",
    }, name);
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("Feed navigation groups keyboard, returns, outage, and ranking checks", () => {
  const plan = selectChecks(["--group", "feedNavigation", "--suite", "followingRecovery", "--plan"]);
  assert.deepEqual(plan.names, [
    "followingDiscovery", "followingOnboarding", "followingRecovery", "feedRecovery", "emptyFeed", "feedImpressions", "stagingGuestFeed", "feedOptions", "discoveryRanking",
  ]);
  assert.equal(plan.plan, true);
  for (const suite of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_SERVICE_ROLE_KEY: "not-for-tests",
    }, suite);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  }
});

test("clears inherited hosted keys and smoke flags but keeps the browser override", () => {
  const env = environmentForCheck({
    PATH: "/bin", PENCHANT_CHROMIUM_PATH: "/tmp/chromium", EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
    SUPABASE_SERVICE_ROLE_KEY: "not-for-tests", PENCHANT_SMOKE_REPORT_OWNERSHIP: "1",
  }, "savedRetry");
  assert.equal(env.PATH, "/bin");
  assert.equal(env.PENCHANT_CHROMIUM_PATH, "/tmp/chromium");
  assert.equal(env.CI, "1");
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.EXPO_NO_DOTENV, "1");
  assert.equal(env.PENCHANT_SMOKE_SAVED_READ_RETRY, "1");
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.PENCHANT_SMOKE_REPORT_OWNERSHIP, undefined);
});

test("stops the requested group on the first failure", () => {
  const calls = [];
  const errors = [];
  const reporter = { log() {}, error(message) { errors.push(message); } };
  const status = runPilotChecks(["--group", "media"], (command, args, options) => {
    calls.push({ command, args, options });
    return { status: 7 };
  }, reporter);
  assert.equal(status, 7);
  assert.deepEqual(errors, ["Pilot check failed: coveredPhoto"]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, process.execPath);
  assert.deepEqual(calls[0].args, ["--test", "scripts/test-iphone-beta-web.mjs"]);
  assert.equal(calls[0].options.env.PENCHANT_SMOKE_MODERATED_PHOTO, "1");
});

test("keep-going records later isolated results but still exits nonzero", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-keep-going-"));
  const evidence = join(dir, "pilot.ndjson");
  const messages = [];
  const reporter = { log(message) { messages.push(message); }, error(message) { messages.push(message); } };
  try {
    const statuses = [7, 0, 3];
    const status = runPilotChecks(["--suite", "core", "--suite", "photoCaptionPilot", "--suite", "feedbackLedger",
      "--keep-going", "--evidence", evidence], () => ({ status: statuses.shift() }), reporter);
    assert.equal(status, 7);
    assert.deepEqual(statuses, []);
    const results = readFileSync(evidence, "utf8").trim().split("\n").map(JSON.parse).filter((row) => row.event === "finished");
    assert.deepEqual(results.map(({ suite, status }) => [suite, status]),
      [["core", "failed"], ["photoCaptionPilot", "passed"], ["feedbackLedger", "failed"]]);
    assert.equal(messages.at(-1), "Isolated browser checks: 1 passed, 2 failed.");
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("keep-going never starts later fixtures after a signal or launch failure", () => {
  for (const result of [{ status: null, signal: "SIGTERM" }, { error: Error("launch unavailable"), status: null }]) {
    let started = 0;
    assert.equal(runPilotChecks(["--suite", "core", "--suite", "photoCaptionPilot", "--keep-going"],
      () => { started++; return result; }, { log() {}, error() {} }), 1);
    assert.equal(started, 1);
  }
});

test("a dry plan performs no processes or environment actions", () => {
  const messages = [];
  const reporter = { log(message) { messages.push(message); }, error() { assert.fail("unexpected plan error"); } };
  const status = runPilotChecks(["--suite", "viewingHistory", "--plan"], () => assert.fail("plan must not run"), reporter);
  assert.equal(status, 0);
  assert.deepEqual(messages, ["Would run viewingHistory (isolated browser fixture)"]);
});

test("seller navigation isolates the full buyer-facing seller regression set", () => {
  const args = ["--group", "sellerNavigation", "--suite", "sellerFollowersReturn", "--plan"];
  const plan = selectChecks(args);
  assert.equal(plan.plan, true);
  assert.deepEqual(plan.names, [
    "sellerLoadRecovery", "creatorProfileDeadline", "creatorCountDeadline", "sellerPriceOrder", "sellerScrollReturn", "sellerImpressions",
    "sellerFollowersReturn", "sellerFollowRetryFocus", "sellerFollowSession",
  ]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
      SUPABASE_ACCESS_TOKEN: "not-for-tests",
      PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("discovery navigation groups keyboard return and browse outages without hosted settings", () => {
  const plan = selectChecks(["--group", "discoveryNavigation", "--suite", "browseRecovery", "--plan"]);
  assert.equal(plan.plan, true);
  assert.deepEqual(plan.names, [
    "searchControls", "searchBrowseReturn", "searchMissingReturn", "searchMissingAction", "sellerMissingAction", "searchPriceOrder", "sellerSearchRetry", "searchRecovery",
    "departmentReturn", "browseRecovery", "browsePriceOrder", "brandLink", "sparseBrandJourney", "searchFilterEscape",
  ]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      SUPABASE_ACCESS_TOKEN: "not-for-tests",
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
      PENCHANT_SMOKE_STAGING_GUEST_FEED: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGING_GUEST_FEED, undefined);
  }
});

test("buyer library groups bookmark, history and reaction recovery without hosted settings", () => {
  const plan = selectChecks(["--group", "buyerLibrary", "--suite", "savedOrder", "--plan"]);
  assert.equal(plan.plan, true);
  assert.deepEqual(plan.names, [
    "savedEmpty", "savedRetry", "savedCatalogRecovery", "savedOrder", "savedActions",
    "viewingHistory", "historyRecovery", "reactionReadGuard",
  ]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      SUPABASE_ACCESS_TOKEN: "not-for-tests",
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
      PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("Search continuation fixtures isolate staging sign-in, required setup and ordinary recovery", () => {
  assert.deepEqual(selectChecks(["--group", "searchContinuation", "--plan"]).names,
    ["stagingGuestSearch", "stagingGuestSearchOnboarding", "searchRecovery", "searchBrowseReturn"]);
  const input = { PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN: "1", EXPO_PUBLIC_SUPABASE_URL: "not-for-tests" };
  for (const [name, setup] of [["stagingGuestSearch", undefined], ["stagingGuestSearchOnboarding", "1"]]) {
    const environment = environmentForCheck(input, name);
    assert.equal(environment.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(environment.EXPO_OFFLINE, "1");
    assert.equal(environment.PENCHANT_SMOKE_STAGING_GUEST_SEARCH, "1");
    assert.equal(environment.PENCHANT_SMOKE_GUEST_ONBOARDING_RETURN, setup);
  }
});

test("buyer pilot readiness checks sign-in, discovery, listing return and Saved together", () => {
  assert.deepEqual(selectChecks(["--group", "buyerPilotReadiness", "--plan"]).names, [
    "buyerShortSignIn", "buyerKeyboardSignIn", "buyerPasswordVisibility", "buyerSignupConfirmation", "listingSignInOnboarding",
    "feedRecovery", "searchMetadata", "searchBrowseReturn", "sparseBrandJourney", "searchFilterEscape",
    "savedActions", "core",
  ]);
  const short = environmentForCheck({ PENCHANT_SMOKE_PASSWORD_VISIBILITY: "1" }, "buyerShortSignIn");
  assert.equal(short.PENCHANT_SMOKE_AUTH_SHORT_VIEWPORT, "1");
  assert.equal(short.PENCHANT_SMOKE_PASSWORD_VISIBILITY, undefined);
  const auth = environmentForCheck({ PENCHANT_SMOKE_PASSWORD_VISIBILITY: "1" }, "buyerKeyboardSignIn");
  assert.equal(auth.PENCHANT_SMOKE_SIGN_IN_REQUIRED, "1");
  assert.equal(auth.PENCHANT_SMOKE_PASSWORD_VISIBILITY, undefined);
  const password = environmentForCheck({ PENCHANT_SMOKE_SIGN_IN_REQUIRED: "1" }, "buyerPasswordVisibility");
  assert.equal(password.PENCHANT_SMOKE_PASSWORD_VISIBILITY, "1");
  assert.equal(password.PENCHANT_SMOKE_SIGN_IN_REQUIRED, undefined);
});

test("the sparse brand journey uses only its own synthetic fixture", () => {
  const env = environmentForCheck({ PENCHANT_SMOKE_BROWSE_RECOVERY: "1" }, "sparseBrandJourney");
  assert.equal(env.PENCHANT_SMOKE_SPARSE_BRAND_JOURNEY, "1");
  assert.equal(env.PENCHANT_SMOKE_BROWSE_RECOVERY, undefined);
});

test("fresh seller workflow has an isolated sign-up and first-listing fixture", () => {
  const env = environmentForCheck({ PENCHANT_SMOKE_SELLER_PUBLISH: "1" }, "sellerFirstListing");
  assert.equal(env.PENCHANT_SMOKE_SELLER_FIRST_LISTING, "1");
  assert.equal(env.PENCHANT_SMOKE_SELLER_PUBLISH, undefined);
});

test("commerce pilot certifies a full synthetic cross-account shopping journey alongside adjacent regressions", () => {
  assert.deepEqual(selectChecks(["--group", "commercePilot"]).names, [
    "commerceJourney", "sellerFirstListing", "savedActions", "storeDestination", "outboundIntent", "discoveryPresentation",
  ]);
  const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "https://example.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "never-inherit", PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT: "1" }, "commerceJourney");
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
  assert.equal(env.PENCHANT_SMOKE_STAGING_PHOTO_REPLACEMENT, undefined);
  assert.equal(env.PENCHANT_SMOKE_COMMERCE_JOURNEY, "1");
});

test("the Windows-compatible local build environment strips inherited project flags and tokens", () => {
  const supplied = {
    Path: "/bin",
    PENCHANT_CHROMIUM_PATH: "/tmp/chromium",
    TEMP: "parent-temp",
    tmpdir: "alternate-parent-temp",
    EXPO_PUBLIC_SUPABASE_URL: "https://not-a-fixture.invalid",
    expo_public_photo_post_captions: "1",
    supabase_service_role_key: "fixture-not-a-secret",
    PENCHANT_STAGING_PUBLIC_KEY: "fixture-not-a-secret",
    penchant_smoke_guest_shared_post_save: "1",
    Expo_Token: "fixture-not-a-secret",
    EAS_TOKEN: "fixture-not-a-secret",
  };
  const localWeb = offlineFixtureParentEnvironment(supplied, { isolateTemp: true });
  assert.deepEqual(localWeb, { Path: "/bin", PENCHANT_CHROMIUM_PATH: "/tmp/chromium" });
  const runner = environmentForCheck(supplied, "core");
  assert.equal(runner.TEMP, "parent-temp", "runner preserves temp until selecting the isolated child directory");
  assert.equal(runner.EXPO_OFFLINE, "1");
  assert.equal(runner.EXPO_NO_DOTENV, "1");
  for (const key of Object.keys(supplied).slice(4)) assert.equal(runner[key], undefined, key);
  const native = offlineNativeEnvironment(supplied, "/tmp/local-fixture");
  assert.equal(native.EXPO_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(native.EXPO_PUBLIC_SUPABASE_ANON_KEY, "offline-test-only");
  assert.equal(native.TEMP, "/tmp/local-fixture");
  assert.equal(native.tmpdir, undefined);
  assert.equal(native.Expo_Token, undefined);
});

test("community review plans the whole photo journey without starting any hosted checks", () => {
  const args = ["--group", "communityReview", "--plan"];
  const selected = selectChecks(args);
  assert.deepEqual(selected, { plan: true, list: false, names: [
    "coldStartPilot", "creatorReturnFeedCaption", "shareNewCreatorPhoto",
    "inviteGuestFindAnotherPhoto", "searchMissingAction", "feedbackLedger",
  ] });
  const spoken = [];
  assert.equal(runPilotChecks(args, () => assert.fail("preview plan must not start any suite"),
    { log: (line) => spoken.push(line), error: () => assert.fail("unexpected error") }), 0);
  assert.equal(spoken.length, selected.names.length);
  assert.ok(spoken.every((line) => line.includes("Would run") && line.includes("isolated browser fixture")));
  for (const name of selected.names) {
    const env = environmentForCheck({ penchant_staging_public_key: "dummy", Expo_Token: "dummy" }, name);
    assert.equal(env.penchant_staging_public_key, undefined);
    assert.equal(env.Expo_Token, undefined);
    assert.equal(env.EXPO_OFFLINE, "1");
  }
});

test("evidence records real starts and outcomes, and never lists checks that did not run", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-evidence-"));
  const evidence = join(dir, "pilot.ndjson");
  const reporter = { log() {}, error() {} };
  try {
    const args = ["--suite", "core", "--suite", "photoCaptionPilot", "--suite", "ledgerSmoke", "--evidence", evidence];
    const selected = ["--suite", "core", "--suite", "photoCaptionPilot", "--suite", "feedbackLedger", "--evidence", evidence];
    assert.throws(() => selectChecks(args), /Unknown suite/);
    assert.equal(runPilotChecks([...selected, "--plan"], () => assert.fail("plan cannot start a check"), reporter), 0);
    assert.equal(existsSync(evidence), false);
    let calls = 0;
    assert.equal(runPilotChecks(selected, () => ++calls === 1
      ? { status: 0 } : { status: null, signal: "SIGTERM", secret: "do not record runner output" }, reporter), 1);
    const raw = readFileSync(evidence, "utf8");
    const rows = raw.trim().split("\n").map(JSON.parse);
    assert.deepEqual(rows.map(({ suite, event, status }) => [suite, event, status]), [
      ["core", "started", undefined], ["core", "finished", "passed"],
      ["photoCaptionPilot", "started", undefined], ["photoCaptionPilot", "finished", "interrupted"],
    ]);
    assert.ok(rows.filter((row) => row.event === "finished").every((row) => Number.isInteger(row.durationMs) && row.durationMs >= 0));
    assert.ok(rows.every((row) => /Z$/.test(row.at)));
    assert.doesNotMatch(raw, /do not record runner output|SUPABASE|feedbackLedger/);
    assert.equal(runPilotChecks(selected, () => assert.fail("existing evidence must not be overwritten"), reporter), 2);
    assert.equal(readFileSync(evidence, "utf8"), raw);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});

test("the private feedback review group keeps the photo journey and outage checks local", () => {
  const plan = selectChecks(["--group", "photoPilotWithPrivateFeedback", "--plan"]);
  assert.deepEqual(plan.names, [
    "authorPhotoReview", "coldStartPilot", "creatorReturnFeedCaption", "shareNewCreatorPhoto",
    "inviteGuestEmptyDiscovery", "feedbackLedger", "emptyFeed",
  ]);
  assert.equal(plan.plan, true);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "fixture-not-for-tests",
      SUPABASE_ACCESS_TOKEN: "fixture-not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("the first-run resilience plan keeps browser-only Stage cases and local privacy cases distinct", () => {
  const { names, plan } = selectChecks(["--group", "photoPilotFirstRunResilience", "--plan"]);
  assert.equal(plan, true);
  assert.deepEqual(names, ["stagingSparsePhotoRecovery", "stageBrowserHeicDraftRecovery", "creatorViewingHistory",
    "viewingHistoryTabClear", "sellerRecoverReceipt", "feedbackLedger"]);
  const inherited = {
    EXPO_PUBLIC_SUPABASE_URL: "not-for-tests",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    SUPABASE_ACCESS_TOKEN: "not-for-tests",
    PENCHANT_SMOKE_STAGE_SPARSE_RECOVERY: "1",
    PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT: "1",
  };
  for (const name of names) {
    const env = environmentForCheck(inherited, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    for (const key of ["EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS", "SUPABASE_ACCESS_TOKEN"]) {
      assert.equal(env[key], undefined);
    }
    assert.equal(env.PENCHANT_SMOKE_STAGE_SPARSE_RECOVERY, name === "stagingSparsePhotoRecovery" ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT, name === "stageBrowserHeicDraftRecovery" ? "1" : undefined);
  }
});

test("collection continuity distinguishes normal reads from synthetic Staging sign-in routes", () => {
  const { names, plan } = selectChecks(["--group", "collectionContinuity", "--plan"]);
  assert.equal(plan, true);
  assert.deepEqual(names, [
    "collectionFreshPhotos", "stagingBrandSignIn", "stagingCategorySignIn", "stagingCategoryReturningSignIn",
    "browseRecovery", "sparseBrandJourney", "viewingHistory",
  ]);
  for (const name of names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "ignore-hosted-url",
      SUPABASE_SERVICE_ROLE_KEY: "ignore-service-key",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
      PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN: "1",
      PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_COLLECTION_SIGNIN, name.startsWith("staging") ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_COLLECTION_ONBOARDING, name === "stagingCategorySignIn" ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_CATEGORY_RETURN, name === "stagingCategoryReturningSignIn" ? "1" : undefined);
  }
});

test("workshop photo discovery has one offline entry point with independent fixture switches", () => {
  const { names, plan } = selectChecks(["--group", "workshopPhotoDiscovery", "--plan"]);
  assert.equal(plan, true);
  assert.deepEqual(names, [
    "workshopCategoryHandoff", "populatedCollectionRefresh", "collectionCaptionSearch",
    "relatedCaptionPreview", "sparseRelatedEscape", "captionEditCollectionContinuity",
    "stagingCategoryReturningSignIn",
  ]);
  for (const name of names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "ignore-hosted",
      SUPABASE_ACCESS_TOKEN: "ignore-token",
      PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF: "1",
      PENCHANT_SMOKE_RELATED_CAPTION_PREVIEW: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
    assert.equal(env.PENCHANT_SMOKE_WORKSHOP_CATEGORY_HANDOFF, name === "workshopCategoryHandoff" ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_RELATED_CAPTION_PREVIEW, name === "relatedCaptionPreview" ? "1" : undefined);
  }
});

test("one photo-library rehearsal keeps Saved, old-schema fallback, and device history separate", () => {
  const { names, plan } = selectChecks(["--group", "savedPhotoLibrary", "--plan"]);
  assert.equal(plan, true);
  assert.deepEqual(names, [
    "savedCaptionWorkshop", "savedCaptionEditRefresh", "savedCaptionSchemaFallback",
    "creatorHistoryCaptionSearch", "viewingHistoryAccountSwitch", "viewingHistoryTabClear",
  ]);
  for (const name of names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "ignore-hosted",
      SUPABASE_ACCESS_TOKEN: "ignore-token",
      PENCHANT_SMOKE_SAVED_CAPTION_WORKSHOP: "1",
      PENCHANT_SMOKE_HISTORY_CAPTION_SEARCH: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
    assert.equal(env.PENCHANT_SMOKE_SAVED_CAPTION_WORKSHOP, name === "savedCaptionWorkshop" ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_HISTORY_CAPTION_SEARCH, name === "creatorHistoryCaptionSearch" ? "1" : undefined);
  }
});

test("first-time viewing and private feedback group uses only isolated checkout flags", () => {
  const plan = selectChecks(["--group", "firstViewAndPrivateFeedback", "--plan"]);
  assert.deepEqual(plan.names, [
    "stagingSetupBlockedLedger", "stagingBrandSetupBack", "stagingCategoryPhotoSaveLedger", "brandLink",
  ]);
  const host = { EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_PUBLIC_ENABLE_LEDGER: "not-for-tests",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests" };
  for (const name of plan.names) {
    const env = environmentForCheck(host, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER, name === "stagingSetupBlockedLedger" ? "1" : undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_CATEGORY_PHOTO_LEDGER, name === "stagingCategoryPhotoSaveLedger" ? "1" : undefined);
  }
});

test("Staging entry recovery rehearses independent actor, auth, and catalog states offline", () => {
  const plan = selectChecks(["--group", "stagingEntryRecovery", "--plan"]);
  assert.deepEqual(plan.names, [
    "stagingPhotoReviewRace", "stagingSetupAccountBoundary", "stagingGuestCreator",
    "stagingCategoryCancelSignIn", "sellerLoadRecovery",
  ]);
  for (const name of plan.names) {
    const env = environmentForCheck({ SUPABASE_ACCESS_TOKEN: "not-for-tests",
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "not-for-tests" }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("creator photo review integrates read, retry, and private feedback without hosted flags", () => {
  const run = selectChecks(["--group", "creatorPhotoPilotReview", "--plan"]);
  assert.deepEqual(run.names, [
    "creatorPhotoCredit", "creatorCaptionBrowse", "creatorCaptionReturn",
    "creatorPhotoRefresh", "collectionCaptionSearch", "creatorPrivatePhotoFeedback",
  ]);
  const fake = {
    EXPO_PUBLIC_SUPABASE_URL: "unapproved-example",
    EXPO_PUBLIC_ENABLE_LEDGER: "host-value-not-for-tests",
    SUPABASE_ACCESS_TOKEN: "not-for-tests",
  };
  for (const name of run.names) {
    const env = environmentForCheck(fake, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_CREATOR_PHOTO_FEEDBACK, name === "creatorPrivatePhotoFeedback" ? "1" : undefined);
  }
});

test("the linked rehearsal does not combine hosted configuration with a fixture", () => {
  const { names, plan } = selectChecks(["--group", "linkedPhotoPilotRehearsal", "--plan"]);
  assert.equal(plan, true);
  assert.deepEqual(names, ["stagingPhotoReviewRace", "stagingGuestCreator",
    "stagingSetupBlockedLedger", "creatorPrivatePhotoFeedback"]);
  const fake = { EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_PUBLIC_ENABLE_LEDGER: "not-for-tests",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "not-for-tests" };
  for (const name of names) {
    const env = environmentForCheck(fake, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("returning photo rehearsal isolates gated browsing, account history and withdrawal checks", () => {
  const plan = selectChecks(["--group", "returningPhotoPilotRehearsal", "--plan"]);
  assert.deepEqual(plan.names, [
    "stagingReturningPhotoHistory", "viewingHistoryAccountSwitch", "viewingHistoryUnavailable",
  ]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
      PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGE_SETUP_PHOTO_LEDGER, undefined);
  }
});

test("photo-load history checks ignore deployment settings and account-deletion flags", () => {
  const plan = selectChecks(["--suite", "viewingHistoryLoadedPhoto", "--plan"]);
  assert.deepEqual(plan.names, ["viewingHistoryLoadedPhoto"]);
  const env = environmentForCheck({
    EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    PENCHANT_SMOKE_ACCOUNT_DELETION: "1", SUPABASE_ACCESS_TOKEN: "not-for-tests",
  }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_HISTORY_LOADED_PHOTO, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
});

test("photo and optional source integration runs only selected isolated fixtures", () => {
  const plan = selectChecks(["--group", "returningPhotoSourceIntegration", "--plan"]);
  assert.deepEqual(plan.names, ["stagingReturningPhotoSource", "viewingHistoryLoadedPhoto", "externalSourceSession"]);
  for (const name of plan.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1" }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("creator library blocking rehearses opted-in history with no hosted feature flags", () => {
  const plan = selectChecks(["--suite", "creatorBlockPreservesLibraries", "--plan"]);
  assert.deepEqual(plan.names, ["creatorBlockPreservesLibraries"]);
  const env = environmentForCheck({
    EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "1",
  }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_HISTORY_BLOCK_RETURN, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
  assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
});

test("creator draft account boundaries use isolated, non-deleting fixture accounts", () => {
  const plan = selectChecks(["--suite", "creatorDraftAccountBoundary", "--plan"]);
  assert.deepEqual(plan.names, ["creatorDraftAccountBoundary"]);
  const env = environmentForCheck({
    EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    PENCHANT_SMOKE_ACCOUNT_DELETION: "1", PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1",
  }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_DRAFT_ACCOUNT_BOUNDARY, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
});

test("Studio picker navigation and account switching remain separate offline cases", () => {
  const plan = selectChecks(["--suite", "pickerNavigationBoundary", "--suite", "creatorDraftAccountBoundary", "--plan"]);
  assert.deepEqual(plan.names, ["pickerNavigationBoundary", "creatorDraftAccountBoundary"]);
  for (const name of plan.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
      PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "1",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
    assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    if (name === "pickerNavigationBoundary") {
      assert.equal(env.PENCHANT_SMOKE_PICKER_NAVIGATION_BOUNDARY, "1");
      assert.equal(env.PENCHANT_SMOKE_PENDING_PHOTO_PUBLISH, "1");
      assert.equal(env.PENCHANT_SMOKE_DRAFT_ACCOUNT_BOUNDARY, undefined);
    }
  }
});

test("Studio publish-stage announcements run against a mock upload and insert only", () => {
  const plan = selectChecks(["--suite", "studioPublishProgress", "--plan"]);
  assert.deepEqual(plan.names, ["studioPublishProgress"]);
  const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1" }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_STUDIO_PUBLISH_PROGRESS, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
});

test("a newly posted pending photo can exercise only synthetic Stage text editing", () => {
  const plan = selectChecks(["--suite", "stageAuthorPendingText", "--plan"]);
  assert.deepEqual(plan.names, ["stageAuthorPendingText"]);
  const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_DELETION: "1" }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_STAGE_AUTHOR_PENDING_TEXT, "1");
  assert.equal(env.PENCHANT_SMOKE_STAGE_BROWSER_HEIC_DRAFT, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
});

test("source recheck only brings up isolated author and viewer fixtures", () => {
  const plan = selectChecks(["--suite", "viewerSourceRecheck", "--plan"]);
  assert.deepEqual(plan.names, ["viewerSourceRecheck"]);
  const env = environmentForCheck({
    EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    PENCHANT_SMOKE_ACCOUNT_DELETION: "1", PENCHANT_SMOKE_STAGING_LISTING_PHOTOS: "1",
  }, plan.names[0]);
  assert.equal(env.EXPO_OFFLINE, "1");
  assert.equal(env.PENCHANT_SMOKE_CLEAR_OPTIONAL_DETAILS, "1");
  assert.equal(env.PENCHANT_SMOKE_SOURCE_RECHECK, "1");
  assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  assert.equal(env.PENCHANT_SMOKE_STAGING_LISTING_PHOTOS, undefined);
  assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
  assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
});

test("a revision-bound receipt refuses mismatched or changing source without recording a pass", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-bound-evidence-"));
  try {
    const evidence = join(dir, "scoped.ndjson");
    const sha = "a".repeat(40);
    const args = ["--suite", "core", "--suite", "feedbackLedger", "--evidence", evidence, "--evidence-for", sha];
    const messages = [];
    const reporter = { log: (message) => messages.push(message), error: (message) => messages.push(message) };
    assert.equal(selectChecks(args).sourceSha, sha);
    assert.throws(() => selectChecks(["--evidence-for", sha]));
    assert.throws(() => selectChecks([...args, "--evidence-for", sha]));
    assert.equal(runPilotChecks(args, () => assert.fail("must not run"), reporter, () => null), 2);
    assert.equal(existsSync(evidence), false);
    let observed = 0, launched = 0;
    assert.equal(runPilotChecks([...args, "--keep-going"], () => { launched++; return { status: 0 }; }, reporter,
      () => ++observed === 1 ? sha : "b".repeat(40)), 1);
    assert.equal(launched, 1);
    const lines = readFileSync(evidence, "utf8").trim().split("\n").map(JSON.parse);
    assert.deepEqual(lines[0], { event: "source", sourceSha: sha });
    assert.equal(lines[1].event, "started");
    assert.equal(lines[2].status, "interrupted");
    assert.equal(lines.length, 3);
    assert.match(messages.at(-1), /not an exact-revision pass/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("checkout observation uses the selected directory, ignores stray Git overrides, and refuses dirty source", () => {
  const dir = mkdtempSync(join(tmpdir(), "penchant-receipt-checkout-"));
  try {
    const git = (...args) => {
      const result = spawnSync("git", args, { cwd: dir, encoding: "utf8", env: {
        ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^git_/i.test(key))),
        GIT_AUTHOR_NAME: "Receipt fixture", GIT_AUTHOR_EMAIL: "offline@example.invalid",
        GIT_COMMITTER_NAME: "Receipt fixture", GIT_COMMITTER_EMAIL: "offline@example.invalid",
      } });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    git("init", "-q");
    writeFileSync(join(dir, "fixture.txt"), "isolated test source\n");
    git("add", "fixture.txt");
    git("-c", "commit.gpgsign=false", "commit", "-qm", "Fixture");
    const sha = git("rev-parse", "HEAD");
    const inherited = { ...process.env, GIT_DIR: join(dir, "no-other-checkout") };
    assert.equal(cleanReceiptSource(dir, inherited), sha);
    writeFileSync(join(dir, "fixture.txt"), "uncommitted edit\n");
    assert.equal(cleanReceiptSource(dir, inherited), null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the combined Studio gate requires the same photo journey and all receipt boundaries", () => {
  const { names } = selectChecks(["--group", "studioEndToEndRecoveryGate", "--plan"]);
  assert.deepEqual(names, [
    "studioLocalPhotoReadDeadline", "studioPhotoStorageDeadline", "studioPublishReceiptDeadline",
    "studioPublishEditViewerReceipts", "postEditWriteDeadline", "postEditWriteGateway", "postEditLostReceiptNotApplied",
  ]);
  for (const name of names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", EXPO_TOKEN: "not-for-tests" }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.EXPO_TOKEN, undefined);
  }
});

test("photo-first candidate evidence joins buyer recovery and the actual author-to-guest photo journey", () => {
  const { names } = selectChecks(["--group", "photoFirstBuyerCreatorGate", "--plan"]);
  assert.deepEqual(names, [
    "buyerFeedSafeRecovery", "sellerBlockWriteReceipt", "studioPublishEditViewerReceipts",
    "pickedPhotoSuggestBrand", "studioPhotoStorageDeadline", "stagingGuestFollowingReturn",
    "creatorCountDeadline", "core",
  ]);
  for (const name of names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", SUPABASE_ACCESS_TOKEN: "not-for-tests" }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
  }
});

test("operator rehearsal joins signed-in private feedback, session isolation and photo recovery", () => {
  const { names } = selectChecks(["--group", "photoOperatorRecoveryGate", "--plan"]);
  assert.deepEqual(names, [
    "creatorPrivateReadFeedback", "ledgerSessionBoundary", "mockTaggedReplacementHeldReceipt",
    "studioPublishEditViewerReceipts", "buyerFeedSafeRecovery",
  ]);
  for (const name of names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", PENCHANT_STAGING_PUBLIC_KEY: "not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    }, name);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});

test("the device rehearsal combines the tab seam and photo recovery with full core", () => {
  const selection = selectChecks(["--group", "deviceRehearsalGate", "--plan"]);
  assert.deepEqual(selection.names, ["phoneTabSymbols", "studioPublishEditViewerReceipts", "core"]);
  for (const suite of selection.names) {
    const env = environmentForCheck({
      EXPO_PUBLIC_SUPABASE_URL: "not-for-tests", PENCHANT_STAGING_PUBLIC_KEY: "not-for-tests",
      EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1",
    }, suite);
    assert.equal(env.EXPO_OFFLINE, "1");
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_STAGING_PUBLIC_KEY, undefined);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
  }
});


test("Studio support pairs a safe touch retry with both private diagnostic paths", () => {
  const checks = selectChecks(["--group", "studioSupportBoundaryRehearsal"]);
  assert.deepEqual(checks.names, [
    "touchStudioKeepDraftAfterUnconfirmedPublish",
    "studioReminderFailurePrivateLedger",
    "studioRetiredProposedTagPrivateLedger",
  ]);
  for (const name of checks.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "https://fixture-blocked.example.invalid",
      PENCHANT_STAGING_PUBLIC_KEY: "synthetic-but-do-not-inherit" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_STAGING_PUBLIC_KEY, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  }
});

test("the Studio restart group separates ambiguous writes, definite rejections, and fresh posts", () => {
  const selected = selectChecks(["--group", "studioPublishRestartRehearsal", "--plan"]);
  assert.deepEqual(selected.names, [
    "studioUnconfirmedAttemptSurvivesReload", "studioRetiredTagClearsPublishReminder",
    "studioFreshPublishReviewStorageRecovery", "studioUnconfirmedReviewAfterRestart",
    "touchStudioKeepDraftAfterUnconfirmedPublish",
  ]);
  for (const name of selected.names) {
    const env = environmentForCheck({ EXPO_PUBLIC_SUPABASE_URL: "not-for-fixtures", PENCHANT_STAGING_PUBLIC_KEY: "not-for-fixtures" }, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_STAGING_PUBLIC_KEY, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
  }
});

test("photo-led Studio proof includes the photo-only route, touch category choice, and returning buyer", () => {
  assert.deepEqual(selectChecks(["--group", "studioPhotoLedCreatorBuyerRehearsal", "--plan"]).names, [
    "studioAmbiguousCaptionCanStillSharePhoto",
    "touchStudioCaptionCategoryPreservesManualFallback",
    "studioRestartedTaggedPhotoToReturningBuyer",
  ]);
});


test("photo wall touch rehearsal pins independent fixture flags without inherited hosted or pilot settings", () => {
  const plan = selectChecks(["--group", "photoWallTouchRehearsal", "--plan"]);
  assert.deepEqual(plan.names, [
    "touchCollectionAccountBoundary", "touchCategoryToProfileCollection", "touchCollectionWithoutSave",
    "touchDiscoverCollectionDrop", "touchDiscoverDoubleLike",
  ]);
  const inherited = { EXPO_PUBLIC_SUPABASE_URL: "not-a-fixture", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS: "1", PENCHANT_SMOKE_DISCOVER_COLLECTION_WEB_DRAG: "1" };
  for (const name of plan.names) {
    const env = environmentForCheck(inherited, name);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_PENCHANT_PROFILE_COLLECTIONS, undefined);
    assert.equal(env.EXPO_NO_DOTENV, "1");
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_DELETION, "off");
    assert.equal(env.PENCHANT_SMOKE_DISCOVER_COLLECTION_WEB_DRAG,
      name === "touchDiscoverCollectionDrop" ? "1" : undefined);
  }
});


test("required sign-in share rehearsal isolates healthy, withdrawn and guest paths", () => {
  const names = selectChecks(["--group", "protectedPhotoShareRehearsal"]).names;
  assert.deepEqual(names, ["accountGateKeepsBackAndReloadSignedOut", "sharedPhotoAfterRequiredSignIn",
    "withdrawnShareAfterRequiredSignIn", "guestPhotoShareCompatibility"]);
  const inherited = { EXPO_PUBLIC_SUPABASE_URL: "not-a-fixture", SUPABASE_ACCESS_TOKEN: "not-for-tests",
    EXPO_PUBLIC_POST_SHARE_ORIGIN: "not-a-fixture", PENCHANT_SMOKE_ACCOUNT_GATE: "1",
    PENCHANT_SMOKE_ACCOUNT_SHARED_POST: "withdrawn", PENCHANT_SMOKE_SHARE_PUBLIC_POST: "1" };
  const gate = environmentForCheck(inherited, names[0]);
  assert.equal(gate.PENCHANT_SMOKE_ACCOUNT_GATE, "history");
  assert.equal(gate.PENCHANT_SMOKE_ACCOUNT_SHARED_POST, undefined);
  for (const [index, mode] of [[1, "1"], [2, "withdrawn"]]) {
    const env = environmentForCheck(inherited, names[index]);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.EXPO_PUBLIC_POST_SHARE_ORIGIN, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_GATE, undefined);
    assert.equal(env.PENCHANT_SMOKE_SHARE_PUBLIC_POST, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_SHARED_POST, mode);
  }
  const legacy = environmentForCheck(inherited, names[3]);
  assert.equal(legacy.PENCHANT_SMOKE_SHARE_PUBLIC_POST, "1");
  assert.equal(legacy.PENCHANT_SMOKE_ACCOUNT_SHARED_POST, undefined);
});

test("one photo pilot rehearsal keeps sharing, browsing and gestures isolated", () => {
  const names = selectChecks(["--group", "integratedPhotoPilotReleaseRehearsal"]).names;
  assert.deepEqual(names, [
    "sharedPhotoAfterRequiredSignIn", "withdrawnShareAfterRequiredSignIn",
    "pagedDiscoverRetriesAndContinues", "pagedDiscoverWallKeyboardReturn",
    "touchCollectionWithoutSave", "touchDiscoverCollectionDrop", "touchDiscoverDoubleLike",
  ]);
  for (const [index, name] of names.entries()) {
    const env = environmentForCheck({ EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS: "1", PENCHANT_SMOKE_ACCOUNT_SHARED_POST: "withdrawn" }, name);
    assert.equal(env.EXPO_PUBLIC_ENABLE_STAGING_LISTING_PHOTOS, undefined);
    assert.equal(env.PENCHANT_SMOKE_ACCOUNT_SHARED_POST, index === 0 ? "1" : index === 1 ? "withdrawn" : undefined);
    assert.equal(env.PENCHANT_SMOKE_PAGED_DISCOVER_KEYBOARD, index === 3 ? "1" : undefined);
  }
});

test("the photo pilot feedback rehearsal enables its Ledger surface only for the intended fixture", () => {
  const names = selectChecks(["--group", "photoPilotPrivateFeedbackRehearsal"]).names;
  assert.deepEqual(names, [
    "accountGateKeepsBackAndReloadSignedOut", "sharedPhotoAfterRequiredSignIn",
    "withdrawnSharedPhotoPrivateLedger", "ledgerSessionBoundary",
    "pagedDiscoverWallKeyboardReturn", "touchDiscoverCollectionDrop",
  ]);
  for (const name of names) {
    const env = environmentForCheck({ EXPO_PUBLIC_ENABLE_LEDGER: "1", PENCHANT_SMOKE_WITHDRAWN_SHARE_LEDGER: "1",
      SUPABASE_ACCESS_TOKEN: "not-for-tests" }, name);
    assert.equal(env.EXPO_PUBLIC_ENABLE_LEDGER, undefined);
    assert.equal(env.SUPABASE_ACCESS_TOKEN, undefined);
    assert.equal(env.PENCHANT_SMOKE_WITHDRAWN_SHARE_LEDGER, name === "withdrawnSharedPhotoPrivateLedger" ? "1" : undefined);
  }
});

test("the complete photo-first gate proves the opt-in Feed against its existing default", () => {
  const names = selectChecks(["--group", "photoFirstPilotCombinedRehearsal"]).names;
  assert.deepEqual(names, ["signedInFeedPinnedWordmark", "feedOptions", "pagedDiscoverWallKeyboardReturn",
    "withdrawnSharedPhotoPrivateLedger", "touchCollectionWithoutSave", "touchDiscoverDoubleLike"]);
  const wanted = environmentForCheck({ EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY: "1" }, names[0]);
  assert.equal(wanted.PENCHANT_SMOKE_FEED_WORDMARK_SCROLL, "1");
  assert.equal(wanted.PENCHANT_SMOKE_ACCOUNT_GATE, "1");
  assert.equal(wanted.EXPO_PUBLIC_PENCHANT_FEED_WORDMARK_ONLY, undefined);
  assert.equal(environmentForCheck({ PENCHANT_SMOKE_FEED_WORDMARK_SCROLL: "1" }, names[1]).PENCHANT_SMOKE_FEED_WORDMARK_SCROLL, undefined);
});

test("photo publish rehearsal isolates the opt-in derivative and keeps live settings out", () => {
  const names = selectChecks(["--group", "creatorPhotoPublishResilience"]).names;
  assert.deepEqual(names, ["stagedBrowserJpegDerivative", "stageBrowserHeicDraftRecovery",
    "studioPhotoStorageDeadline", "studioPublishEditViewerReceipts"]);
  for (const name of names) {
    const env = environmentForCheck({ EXPO_PUBLIC_PENCHANT_STAGING_WEB_JPEG_DERIVATIVE: "1",
      PENCHANT_SMOKE_STAGED_WEB_JPEG_DERIVATIVE: "1", EXPO_PUBLIC_SUPABASE_URL: "not-a-fixture" }, name);
    assert.equal(env.EXPO_PUBLIC_PENCHANT_STAGING_WEB_JPEG_DERIVATIVE, undefined);
    assert.equal(env.EXPO_PUBLIC_SUPABASE_URL, undefined);
    assert.equal(env.PENCHANT_SMOKE_STAGED_WEB_JPEG_DERIVATIVE, name === "stagedBrowserJpegDerivative" ? "1" : undefined);
  }
});
