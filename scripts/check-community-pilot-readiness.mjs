/**
 * Offline assessor for the pinned device demo and a separately authorized
 * community pilot. It never connects to Supabase, Expo, or a retailer.
 */
import { lstat, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { stagingUrl } from "./start-ios-staging-pilot.mjs";
import { auditObservationEntries } from "./check-pilot-catalog.mjs";

const PINNED = "c357c12a83f8b5cfe74bf35ebf41577035de3847";
const CANDIDATE = "a3d4b4ed8eeef6d53ccf82b759e8858d0aac4fbb";
const STAGE = new URL(stagingUrl).hostname.split(".")[0];
const VERSION = 1;
const FRESH_MS = 6 * 60 * 60 * 1000;
const PHONE_PREFLIGHT = ["trustedNetwork", "matchingExpoGo", "realQr"];
const PHOTO_LOOP = [...PHONE_PREFLIGHT, "signedInStagingViewer", "photoOpened", "explicitSave", "savePersistedAfterRestart"];
const DEVICE = [...PHOTO_LOOP, "externalDestinationOpened"];
const CATALOG = ["visibleApprovedPhotos", "exactOutboundDestinations"];
const SCHEMA = ["ledgerRls", "ledgerPrivateTable", "ledgerSignedInIntake", "optionalTasteSchema", "photoCaptionSchema"];
const CAPTION_GRANTS = ["photoCaptionDirectAnon", "photoCaptionDirectAuthenticated"];
const WORKSHOP = ["separateCreatorAndViewer", "creatorPostedWithoutProductLink", "viewerFoundThatExactPhoto",
  "viewerSavedAndReopenedThatPhoto"];
const FIRST_VIEW = ["separateNewStagingViewer", "completedRequiredTasteSetup", "foundPhotoFromFeedOrSearch",
  "explicitlySavedAndReopenedPhoto"];
const OUTCOMES = ["unassisted", "coached", "blocked", null];
const EVIDENCE_FIELDS = ["version", "basis", "projectRef", "sourceSha", "observedAt", "device", "catalog", "schema", "optional"];
const OPTIONAL = ["ledgerAuthRolesVerified", "tasteSkipAuthRolesVerified", "captionPermissionsVerified", "approvedGuestShareHostVerified"];
const OPTIONAL_WITH_CAPTION_READ = [...OPTIONAL, "captionReadBoundaryVerified"];
const boolean = (value) => typeof value === "boolean";
const optionalBool = (value) => value === null || boolean(value);
const shortCount = (value) => value === null || (Number.isInteger(value) && value >= 0 && value <= 10000);
const observedMicros = (value) => {
  const match = typeof value === "string"
    ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?Z$/.exec(value) : null;
  if (!match) return null;
  const time = Date.parse(value);
  // Reject normalized dates and retain the fraction below one millisecond.
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 19) !== value.slice(0, 19)) return null;
  const fraction = (match[1] ?? "").padEnd(6, "0");
  return BigInt(time) * 1000n + BigInt(fraction.slice(3));
};

function exactKeys(value, keys) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)));
}

function validate(evidence) {
  const keys = [...EVIDENCE_FIELDS, ...["workshopLoop", "firstView"].filter((field) => evidence && Object.hasOwn(evidence, field))];
  if (!exactKeys(evidence, keys) ||
      evidence.version !== VERSION || !["operator-staging", "synthetic-fixture"].includes(evidence.basis) ||
      evidence.projectRef !== STAGE || ![PINNED, CANDIDATE].includes(evidence.sourceSha) ||
      observedMicros(evidence.observedAt) === null ||
      !exactKeys(evidence.device, DEVICE) || !DEVICE.every((name) => optionalBool(evidence.device[name])) ||
      !exactKeys(evidence.catalog, CATALOG) || !CATALOG.every((name) => shortCount(evidence.catalog[name])) ||
      !(exactKeys(evidence.optional, OPTIONAL) || exactKeys(evidence.optional, OPTIONAL_WITH_CAPTION_READ)) ||
      !OPTIONAL.every((name) => optionalBool(evidence.optional[name])) ||
      (Object.hasOwn(evidence.optional, "captionReadBoundaryVerified") && !optionalBool(evidence.optional.captionReadBoundaryVerified)) ||
      (Object.hasOwn(evidence, "workshopLoop") && (!exactKeys(evidence.workshopLoop, WORKSHOP) ||
        !WORKSHOP.every((name) => OUTCOMES.includes(evidence.workshopLoop[name])))) ||
      (Object.hasOwn(evidence, "firstView") && (!exactKeys(evidence.firstView, FIRST_VIEW) ||
        !FIRST_VIEW.every((name) => OUTCOMES.includes(evidence.firstView[name])))) ||
      !(evidence.schema === null || ((exactKeys(evidence.schema, ["version", ...SCHEMA]) ||
          exactKeys(evidence.schema, ["version", ...SCHEMA, ...CAPTION_GRANTS])) && evidence.schema.version === VERSION &&
        SCHEMA.every((name) => boolean(evidence.schema[name])) &&
        CAPTION_GRANTS.every((name) => !Object.hasOwn(evidence.schema, name) || boolean(evidence.schema[name]))))) {
    throw Error("Invalid readiness evidence. Use only the documented fields and the pinned Staging project/revisions.");
  }
  const { visibleApprovedPhotos, exactOutboundDestinations } = evidence.catalog;
  if (visibleApprovedPhotos !== null && exactOutboundDestinations !== null &&
      exactOutboundDestinations > visibleApprovedPhotos) {
    throw Error("Verified destinations cannot exceed the number of approved visible photos.");
  }
}

const CATALOG_SESSION = ["version", "basis", "projectRef", "sourceSha", "observedAt"];
const CATALOG_RECEIPT = [...CATALOG_SESSION, "listings"];

function auditSessionCatalog(evidence, intake) {
  if (!exactKeys(intake, CATALOG_RECEIPT) || CATALOG_SESSION.some((name) => name === "observedAt"
    ? observedMicros(intake[name]) !== observedMicros(evidence[name])
    : intake[name] !== evidence[name])) {
    throw Error("Catalog inventory must describe the same local observation session.");
  }
  const audited = auditObservationEntries(intake);
  const counts = {
    visibleApprovedPhotos: audited.counts.eligible,
    exactOutboundDestinations: audited.counts.optionalExternal,
  };
  if (CATALOG.some((name) => evidence.catalog[name] !== null && evidence.catalog[name] !== counts[name])) {
    throw Error("Summary catalog counts disagree with audited observations.");
  }
  // Count only rows otherwise ready for setup, and only once per local
  // observation identity. A failed read of a photo that later loaded is
  // not a current blocker. Never retain labels or groups in the report.
  const shareIdentity = (index) => audited.photoIdentity === "operator-grouped"
    ? intake.listings[index].photoGroup : intake.listings[index].fixtureLabel.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
  const loadedKeys = new Set(audited.rows.filter((row) => row.eligible).map((row) => shareIdentity(row.row - 1)));
  const unconfirmed = new Map();
  for (const row of audited.rows) {
    if (row.issues.length !== 1 || row.issues[0] !== "photo-not-confirmed") continue;
    const idx = row.row - 1;
    const key = shareIdentity(idx);
    if (loadedKeys.has(key)) continue;
    const failure = intake.listings[idx].photoOpened === false;
    unconfirmed.set(key, failure || unconfirmed.get(key) === true);
  }
  const failedLoads = [...unconfirmed.values()].filter(Boolean).length;
  return { ...counts, photoIdentity: audited.photoIdentity,
    ...(unconfirmed.size ? { unconfirmedImages: { failedLoads, noLoadResult: unconfirmed.size - failedLoads } } : {}) };
}

export function assessCommunityPilot(evidence, { now = Date.now(), catalogObservations } = {}) {
  validate(evidence);
  const catalog = catalogObservations === undefined ? evidence.catalog : auditSessionCatalog(evidence, catalogObservations);
  const pinnedMode = evidence.sourceSha === PINNED;
  const liveBasis = evidence.basis === "operator-staging";
  const age = Number.isSafeInteger(now) ? BigInt(now) * 1000n - observedMicros(evidence.observedAt) : null;
  const fresh = age !== null && age >= 0n && age <= BigInt(FRESH_MS) * 1000n;
  const device = evidence.device;
  const schema = evidence.schema;
  const note = [];
  const captionGrantMetadata = CAPTION_GRANTS.every((name) => boolean(schema?.[name]));
  if (captionGrantMetadata && CAPTION_GRANTS.some((name) => schema[name])) {
    note.push("Direct caption-column grants are present. They do not establish which rows the read policies permit.");
  }
  const captionReadEvidence = evidence.optional.captionReadBoundaryVerified;
  if (!liveBasis) note.push("Synthetic observations never establish a real device pass.");
  if (!fresh) note.push("Evidence is older than six hours or has a future timestamp; check again.");
  if (!pinnedMode) note.push("Later candidate evidence does not replace the pinned 11 AM demo.");
  const blocks = fresh ? [] : [{ check: "freshObservation", state: "unverified" }];
  for (const name of PHOTO_LOOP) {
    if (device[name] !== true) blocks.push({ check: name, state: device[name] === false ? "not-ready" : "unverified" });
  }
  if (catalog.visibleApprovedPhotos === null || catalog.visibleApprovedPhotos < 1) {
    blocks.push({ check: "atLeastOneApprovedPhoto", state: catalog.visibleApprovedPhotos === null ? "unverified" : "not-ready" });
  }
  const linkChecks = [];
  if (catalog.exactOutboundDestinations === null || catalog.exactOutboundDestinations < 1) {
    linkChecks.push({ check: "atLeastOneExactExternalDestination", state: catalog.exactOutboundDestinations === null ? "unverified" : "not-ready" });
  }
  if (device.externalDestinationOpened !== true) {
    linkChecks.push({ check: "externalDestinationOpened", state: device.externalDestinationOpened === false ? "not-ready" : "unverified" });
  }
  const returningViewerObserved = liveBasis && pinnedMode && blocks.length === 0;
  const linkStatus = !liveBasis || !pinnedMode || !fresh ? "not-yet-proven"
    : catalog.exactOutboundDestinations === 0 && device.externalDestinationOpened !== true ? "not-present"
    : returningViewerObserved && linkChecks.length === 0 ? "operator-observed" : "not-yet-proven";

  const eligiblePhoneEvidence = liveBasis && fresh && pinnedMode;
  const catalogRechecks = [];
  if (eligiblePhoneEvidence && catalogObservations !== undefined) {
    if (device.photoOpened === true && catalog.visibleApprovedPhotos === 0) catalogRechecks.push("photo-open");
    if (device.externalDestinationOpened === true && catalog.exactOutboundDestinations === 0) catalogRechecks.push("optional-link");
  }
  const genuinePhoneSetup = eligiblePhoneEvidence && PHONE_PREFLIGHT.every((key) => device[key] === true);
  const phoneChecks = PHONE_PREFLIGHT.map((check) => ({ check,
    status: !eligiblePhoneEvidence || device[check] === null ? "unverified"
      : device[check] === true ? "operator-observed" : "not-ready" }));
  const workshopChecks = WORKSHOP.map((check) => ({ check, outcome: evidence.workshopLoop?.[check] ?? null }));
  const outcomes = workshopChecks.map((row) => row.outcome);
  const workshopStatus = !genuinePhoneSetup ? "not-yet-proven"
    : outcomes.includes("blocked") ? "blocked"
    : !returningViewerObserved || outcomes.includes(null) ? "not-yet-proven"
    : outcomes.includes("coached") ? "coached" : "operator-observed-unassisted";

  const firstViewChecks = FIRST_VIEW.map((check) => ({ check, outcome: evidence.firstView?.[check] ?? null }));
  const newAccountFivePhotoGate = !liveBasis || !fresh || !pinnedMode || catalog.visibleApprovedPhotos === null
    ? "unverified" : catalog.visibleApprovedPhotos >= 5 ? "catalog-observed" : "not-ready";
  const firstOutcomes = firstViewChecks.map((row) => row.outcome);
  const firstViewStatus = !genuinePhoneSetup ? "not-yet-proven"
    : firstOutcomes.includes("blocked") ? "blocked"
    : newAccountFivePhotoGate !== "catalog-observed" || firstOutcomes.includes(null) ? "not-yet-proven"
    : firstOutcomes.includes("coached") ? "coached" : "operator-observed-unassisted";

  return {
    mode: pinnedMode ? "pinned-demo" : "optional-community-candidate",
    basis: evidence.basis,
    observedAt: evidence.observedAt,
    fresh,
    ...(catalogRechecks.length ? { catalogRechecks } : {}),
    ...(catalogObservations === undefined ? {} : {
      catalogEvidence: { basis: "scope-matched-local-observations", ...catalog },
    }),
    device: {
      phonePreflight: { status: genuinePhoneSetup ? "operator-observed" : "not-yet-proven", checks: phoneChecks },
      returningViewerWalkthrough: returningViewerObserved ? "operator-observed" : "not-yet-proven",
      // Retain the legacy end-to-end field for reports that expect the external handoff.
      returningBuyerWalkthrough: linkStatus === "operator-observed" ? "operator-observed" : "not-yet-proven",
      optionalExternalDestination: { status: linkStatus, checks: linkChecks },
      workshopLoop: { status: workshopStatus, checks: workshopChecks },
      newAccountFivePhotoGate,
      firstView: { status: firstViewStatus, checks: firstViewChecks },
      blockers: blocks,
    },
    optionalCandidate: {
      ledger: !pinnedMode && liveBasis && fresh && schema?.ledgerRls && schema.ledgerPrivateTable &&
        schema.ledgerSignedInIntake && evidence.optional.ledgerAuthRolesVerified === true ? "operator-evidence-present" : "unverified",
      tasteSkip: !pinnedMode && liveBasis && fresh && schema?.optionalTasteSchema &&
        evidence.optional.tasteSkipAuthRolesVerified === true ? "operator-evidence-present" : "unverified",
      photoCaption: !pinnedMode && liveBasis && fresh && schema?.photoCaptionSchema &&
        captionGrantMetadata && evidence.optional.captionPermissionsVerified === true && captionReadEvidence === true
        ? "operator-evidence-present" : "unverified",
      captionReadCheck: { grantMetadataObserved: captionGrantMetadata, boundaryReported: captionReadEvidence ?? null },
      sharePost: !pinnedMode && liveBasis && fresh && evidence.optional.approvedGuestShareHostVerified === true
        ? "operator-evidence-present" : "unverified",
      launchApproved: false,
    },
    notes: [
      ...note,
      "No network, live database, phone, or retailer was contacted by this check.",
      "Schema observation doesn’t verify live user behavior, permissions beyond the tested roles, or visibility after a write.",
    ],
  };
}

const CHECK_LABEL = Object.freeze({
  freshObservation: "Repeat the on-phone observation with the pinned preview.",
  trustedNetwork: "Put the PC and iPhone on the same trusted Wi-Fi.",
  matchingExpoGo: "Confirm the installed Expo Go matches the pinned project.",
  realQr: "Start Expo on the approved PC and scan its actual QR.",
  signedInStagingViewer: "Sign in with an authorized returning Staging account.",
  photoOpened: "Open an approved photo on the iPhone.",
  explicitSave: "Tap Save explicitly on that photo.",
  savePersistedAfterRestart: "Restart and find that photo in Saved.",
  atLeastOneApprovedPhoto: "Confirm one approved, visible demo photo.",
});
const outcomeLabel = Object.freeze({
  "operator-observed-unassisted": "Completed without coaching",
  "coached": "Completed with coaching",
  "blocked": "Blocked during the observed attempt",
  "not-yet-proven": "Not yet verified",
});

export function formatDeviceBrief(report) {
  const device = report.device;
  const stagingObservation = report.mode === "pinned-demo" && report.basis === "operator-staging" && report.fresh;
  const link = device.optionalExternalDestination.status;
  const qualifiedCount = report.catalogEvidence?.basis === "scope-matched-local-observations";
  const groupedPhotos = report.catalogEvidence?.photoIdentity === "operator-grouped";
  const enoughPhotos = device.newAccountFivePhotoGate === "catalog-observed";
  const firstStatus = device.firstView.status;
  const firstCompleted = firstStatus === "operator-observed-unassisted" || firstStatus === "coached";
  const catalog = enoughPhotos
    ? groupedPhotos ? "Same-session audit counted at least five operator-identified approved photos."
      : qualifiedCount ? "Same-session audit counted at least five approved observations; photo identity was not independently checked."
        : "Operator reported at least five approved photos; individual photos were not audited."
    : device.newAccountFivePhotoGate === "not-ready"
      ? groupedPhotos ? "Same-session audit counted fewer than five operator-identified approved photos."
        : qualifiedCount ? "Same-session audit counted fewer than five approved observations."
          : "Operator reported fewer than five approved photos."
      : "The required five approved photos have not been verified.";
  const diagnostic = stagingObservation ? report.catalogEvidence?.unconfirmedImages : undefined;
  const rechecks = stagingObservation ? report.catalogRechecks ?? [] : [];
  const next = !stagingObservation
    ? ["Use fresh, authorized Staging observations from the pinned preview. Until then use the offline walkthrough."]
    : device.blockers.map(({ check }) => CHECK_LABEL[check]).filter(Boolean).slice(0, 3);
  if (stagingObservation && next.length === 0) {
    if (firstStatus === "blocked") {
      next.push("Resolve the observed new-account setup blocker, then retry with a separate Staging account.");
    } else if (!firstCompleted) {
      next.push(enoughPhotos
        ? "Test setup with a separate new Staging account; don’t reuse the returning viewer."
        : diagnostic?.failedLoads
          ? "Retry the approved images that did not load, then count the distinct photos that are actually usable."
          : "Confirm five distinct approved photos before attempting new-account setup.");
    }
    const workshop = device.workshopLoop.status;
    if (workshop === "blocked") {
      next.push("Identify and fix the first blocked creator-to-viewer step before repeating the walkthrough.");
    } else if (workshop === "not-yet-proven") {
      next.push("Have a separate creator post a photo without a link and a viewer find, save, and reopen that same photo.");
    }
  }
  return [
    "PENCHANT phone pilot",
    "",
    report.mode === "pinned-demo" ? "Scope: pinned iPhone preview." : "Scope: separate candidate; this cannot replace the pinned preview.",
    `Phone preflight: ${device.phonePreflight.status === "operator-observed"
      ? "Observed on the phone." : "Not yet verified."}`,
    `Returning viewer: ${device.returningViewerWalkthrough === "operator-observed"
      ? "Opened and saved a photo, then found it after restarting." : "The full photo-and-save path is not yet verified."}`,
    `First-time viewer: ${outcomeLabel[device.firstView.status]}. ${catalog}`,
    ...(diagnostic?.failedLoads ? [`Otherwise eligible photo observations that did not load: ${diagnostic.failedLoads}.`] : []),
    ...(diagnostic?.noLoadResult ? [`Otherwise eligible photo observations with no load result: ${diagnostic.noLoadResult}.`] : []),
    `Creator-to-viewer walkthrough: ${outcomeLabel[device.workshopLoop.status]}.`,
    `External link (optional): ${link === "operator-observed"
      ? "The expected page opened; no attribution or sale was verified."
      : link === "not-present" ? "No eligible destination was observed." : "Not yet verified."}`,
    ...(rechecks.includes("photo-open")
      ? ["Recheck the photo: the phone report says it opened, but the audit confirmed no viewable photo."] : []),
    ...(rechecks.includes("optional-link")
      ? ["Recheck the optional link: the phone report says it opened, but the same-session audit found no verified destination."] : []),
    ...(next.length ? ["", "Next checks:", ...next.map((step) => "- " + step)] : []),
    "",
    "This brief interprets supplied observations. The checker itself did not sign in, scan a QR, or contact Staging.",
    "",
  ].join("\n");
}

async function readPrivateEvidence(path, limit) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > limit) throw Error("Expected a small regular observations file.");
  return JSON.parse(await readFile(path, "utf8"));
}

async function main([path, ...args]) {
  if (!path || path.startsWith("--")) throw Error("An observations file is required.");
  let catalogPath;
  let format = "json";
  const seen = new Set();
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i], value = args[i + 1];
    if (!value || value.startsWith("--") || seen.has(flag)) throw Error("Invalid readiness arguments.");
    seen.add(flag);
    if (flag === "--catalog-observations") catalogPath = value;
    else if (flag === "--format" && ["json", "brief"].includes(value)) format = value;
    else throw Error("Invalid readiness arguments.");
  }
  const evidence = await readPrivateEvidence(path, 16 * 1024);
  const catalogObservations = catalogPath === undefined ? undefined : await readPrivateEvidence(catalogPath, 64 * 1024);
  const report = assessCommunityPilot(evidence, { catalogObservations });
  if (format === "brief") process.stdout.write(formatDeviceBrief(report));
  else console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(() => {
    // Never repeat malformed JSON lines: they may contain private text.
    console.error("Couldn’t assess readiness. Check the documented file shape, pinned project, and exact revision.");
    process.exitCode = 1;
  });
}
