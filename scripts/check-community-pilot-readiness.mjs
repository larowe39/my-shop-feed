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

function exactKeys(value, keys) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key)));
}

function validate(evidence) {
  const keys = [...EVIDENCE_FIELDS, ...["workshopLoop", "firstView"].filter((field) => evidence && Object.hasOwn(evidence, field))];
  if (!exactKeys(evidence, keys) ||
      evidence.version !== VERSION || !["operator-staging", "synthetic-fixture"].includes(evidence.basis) ||
      evidence.projectRef !== STAGE || ![PINNED, CANDIDATE].includes(evidence.sourceSha) ||
      typeof evidence.observedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(evidence.observedAt) ||
      !Number.isFinite(Date.parse(evidence.observedAt)) ||
      new Date(evidence.observedAt).toISOString().slice(0, 19) !== evidence.observedAt.slice(0, 19) ||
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

/** Blank local forms contain no asserted observation and need an operator. */
export function blankPilotSession({ lane = "demo", at = new Date().toISOString() } = {}) {
  if (!["demo", "community"].includes(lane)) throw Error("Pick the exact demo or community evidence lane.");
  const nullFields = (names) => Object.fromEntries(names.map((name) => [name, null]));
  const evidence = {
    version: VERSION, basis: "operator-staging", projectRef: STAGE,
    sourceSha: lane === "demo" ? PINNED : CANDIDATE, observedAt: at,
    device: nullFields(DEVICE), catalog: nullFields(CATALOG),
    schema: null, optional: nullFields(OPTIONAL_WITH_CAPTION_READ),
    workshopLoop: nullFields(WORKSHOP), firstView: nullFields(FIRST_VIEW),
  };
  validate(evidence);
  const catalog = Object.fromEntries(CATALOG_SESSION.map((key) => [key, evidence[key]]));
  return { evidence, catalog: { ...catalog, listings: [] } };
}

const CATALOG_SESSION = ["version", "basis", "projectRef", "sourceSha", "observedAt"];
const CATALOG_RECEIPT = [...CATALOG_SESSION, "listings"];

function auditSessionCatalog(evidence, intake) {
  if (!exactKeys(intake, CATALOG_RECEIPT) || CATALOG_SESSION.some((name) => intake[name] !== evidence[name])) {
    throw Error("Catalog inventory must describe the same local observation session.");
  }
  const audited = auditObservationEntries(intake);
  // An untouched sheet is missing evidence, not an observed empty catalog.
  const counts = {
    visibleApprovedPhotos: audited.counts.provided ? audited.counts.eligible : null,
    exactOutboundDestinations: audited.counts.provided ? audited.counts.optionalExternal : null,
  };
  if (CATALOG.some((name) => evidence.catalog[name] !== null && evidence.catalog[name] !== counts[name])) {
    throw Error("Summary catalog counts disagree with audited observations.");
  }
  return counts;
}

export function assessCommunityPilot(evidence, { now = Date.now(), catalogObservations } = {}) {
  validate(evidence);
  const catalog = catalogObservations === undefined ? evidence.catalog : auditSessionCatalog(evidence, catalogObservations);
  const pinnedMode = evidence.sourceSha === PINNED;
  const liveBasis = evidence.basis === "operator-staging";
  const age = now - Date.parse(evidence.observedAt);
  const fresh = Number.isFinite(age) && age >= 0 && age <= FRESH_MS;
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

  const workshopChecks = WORKSHOP.map((check) => ({ check, outcome: evidence.workshopLoop?.[check] ?? null }));
  const outcomes = workshopChecks.map((row) => row.outcome);
  const workshopStatus = !liveBasis || !pinnedMode || !fresh ? "not-yet-proven"
    : outcomes.includes("blocked") ? "blocked"
    : outcomes.includes("coached") ? "coached"
    : returningViewerObserved && outcomes.every((outcome) => outcome === "unassisted")
      ? "operator-observed-unassisted" : "not-yet-proven";

  const firstViewChecks = FIRST_VIEW.map((check) => ({ check, outcome: evidence.firstView?.[check] ?? null }));
  const newAccountFivePhotoGate = !liveBasis || !fresh || !pinnedMode || catalog.visibleApprovedPhotos === null
    ? "unverified" : catalog.visibleApprovedPhotos >= 5 ? "catalog-observed" : "not-ready";
  const firstOutcomes = firstViewChecks.map((row) => row.outcome);
  const genuinePhoneSetup = liveBasis && fresh && pinnedMode && PHONE_PREFLIGHT.every((key) => device[key] === true);
  const firstViewStatus = !genuinePhoneSetup ? "not-yet-proven"
    : firstOutcomes.includes("blocked") ? "blocked"
    : newAccountFivePhotoGate !== "catalog-observed" || firstOutcomes.includes(null) ? "not-yet-proven"
    : firstOutcomes.includes("coached") ? "coached" : "operator-observed-unassisted";

  return {
    mode: pinnedMode ? "pinned-demo" : "optional-community-candidate",
    basis: evidence.basis,
    observedAt: evidence.observedAt,
    fresh,
    ...(catalogObservations === undefined ? {} : {
      catalogEvidence: { basis: "scope-matched-local-observations", ...catalog },
    }),
    device: {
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

async function readPrivateEvidence(path, limit) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > limit) throw Error("Expected a small regular observations file.");
  return JSON.parse(await readFile(path, "utf8"));
}

async function main(args) {
  if (args.length !== 1 && !(args.length === 3 && args[1] === "--catalog-observations")) {
    throw Error("Usage: node scripts/check-community-pilot-readiness.mjs <private-observations.json> [--catalog-observations <catalog.json>]");
  }
  const evidence = await readPrivateEvidence(args[0], 16 * 1024);
  const catalogObservations = args.length === 3 ? await readPrivateEvidence(args[2], 64 * 1024) : undefined;
  const report = assessCommunityPilot(evidence, { catalogObservations });
  console.log(JSON.stringify(report, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(() => {
    // Never repeat malformed JSON lines: they may contain private text.
    console.error("Couldn’t assess readiness. Check the documented file shape, pinned project, and exact revision.");
    process.exitCode = 1;
  });
}
