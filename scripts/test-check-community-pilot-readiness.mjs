import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { assessCommunityPilot, formatDeviceBrief } from "./check-community-pilot-readiness.mjs";

const projectRef = "vmyxehlsuxkgfebbbzmv";
const pinned = "c357c12a83f8b5cfe74bf35ebf41577035de3847";
const candidate = "a3d4b4ed8eeef6d53ccf82b759e8858d0aac4fbb";
const now = Date.parse("2026-12-20T15:00:00Z");
const evidence = (basis = "operator-staging", sourceSha = pinned) => ({
  version: 1, basis, sourceSha, projectRef, observedAt: "2026-12-20T14:30:00Z",
  device: { trustedNetwork: true, matchingExpoGo: true, realQr: true, signedInStagingViewer: true,
    photoOpened: true, explicitSave: true, savePersistedAfterRestart: true, externalDestinationOpened: true },
  catalog: { visibleApprovedPhotos: 1, exactOutboundDestinations: 1 },
  schema: { version: 1, ledgerRls: true, ledgerPrivateTable: true, ledgerSignedInIntake: true,
    optionalTasteSchema: true, photoCaptionSchema: true },
  optional: { ledgerAuthRolesVerified: true, tasteSkipAuthRolesVerified: true,
    captionPermissionsVerified: true, approvedGuestShareHostVerified: true },
});

test("the returning buyer and new account gates stay separate on the pinned preview", () => {
  const data = evidence();
  const report = assessCommunityPilot(data, { now });
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.returningBuyerWalkthrough, "operator-observed");
  assert.equal(report.device.optionalExternalDestination.status, "operator-observed");
  assert.equal(report.device.newAccountFivePhotoGate, "not-ready");
  data.catalog.visibleApprovedPhotos = 5;
  data.device.realQr = null;
  const after = assessCommunityPilot(data, { now });
  assert.equal(after.device.newAccountFivePhotoGate, "catalog-observed");
  assert.equal(after.device.returningBuyerWalkthrough, "not-yet-proven");
  assert.deepEqual(after.device.blockers, [{ check: "realQr", state: "unverified" }]);
});

test("a fixture or stale report cannot claim a physical pass or release readiness", () => {
  const synthetic = assessCommunityPilot(evidence("synthetic-fixture"), { now });
  assert.equal(synthetic.device.returningBuyerWalkthrough, "not-yet-proven");
  assert.equal(synthetic.device.returningViewerWalkthrough, "not-yet-proven");
  assert.equal(synthetic.device.optionalExternalDestination.status, "not-yet-proven");
  const stale = assessCommunityPilot(evidence(), { now: now + 7 * 3600_000 });
  assert.equal(stale.device.returningBuyerWalkthrough, "not-yet-proven");
  assert.equal(stale.device.returningViewerWalkthrough, "not-yet-proven");
  assert.ok(stale.device.blockers.some((item) => item.check === "freshObservation"));
  const future = assessCommunityPilot(evidence(), { now: now - 3600_000 });
  assert.equal(future.fresh, false);
  const later = assessCommunityPilot(evidence("operator-staging", candidate), { now });
  assert.equal(later.device.returningBuyerWalkthrough, "not-yet-proven");
  assert.equal(later.device.returningViewerWalkthrough, "not-yet-proven");
  assert.equal(later.optionalCandidate.ledger, "operator-evidence-present");
  assert.equal(later.optionalCandidate.launchApproved, false);
});

test("schema evidence and actual role probes both matter for Ledger", () => {
  const data = evidence("operator-staging", candidate);
  data.schema.ledgerPrivateTable = false;
  assert.equal(assessCommunityPilot(data, { now }).optionalCandidate.ledger, "unverified");
  data.schema.ledgerPrivateTable = true;
  data.optional.ledgerAuthRolesVerified = null;
  assert.equal(assessCommunityPilot(data, { now }).optionalCandidate.ledger, "unverified");
});

test("invalid shape, project, revision and counts fail without echoing source material", () => {
  for (const bad of [
    { ...evidence(), projectRef: "some-other-project" },
    { ...evidence(), sourceSha: "123" },
    { ...evidence(), secret: "DO-NOT-ECHO-FIXTURE" },
    { ...evidence(), catalog: { visibleApprovedPhotos: 0, exactOutboundDestinations: 1 } },
  ]) assert.throws(() => assessCommunityPilot(bad, { now }));
  const dir = mkdtempSync(join(tmpdir(), "penchant-readiness-"));
  try {
    const path = join(dir, "observations.json");
    writeFileSync(path, "{ DO-NOT-ECHO-FIXTURE");
    const script = new URL("./check-community-pilot-readiness.mjs", import.meta.url);
    const result = spawnSync(process.execPath, [script.pathname, path], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /DO-NOT-ECHO-FIXTURE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("opening and keeping a photo does not depend on a merchant link", () => {
  const data = evidence();
  data.catalog.exactOutboundDestinations = 0;
  data.device.externalDestinationOpened = null;
  let report = assessCommunityPilot(data, { now });
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.returningBuyerWalkthrough, "not-yet-proven");
  assert.equal(report.device.optionalExternalDestination.status, "not-present");
  assert.deepEqual(report.device.blockers, []);
  data.catalog.exactOutboundDestinations = null;
  report = assessCommunityPilot(data, { now });
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.optionalExternalDestination.status, "not-yet-proven");
  data.catalog.exactOutboundDestinations = 1;
  data.device.externalDestinationOpened = false;
  report = assessCommunityPilot(data, { now });
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.optionalExternalDestination.status, "not-yet-proven");
  assert.deepEqual(report.device.optionalExternalDestination.checks, [{ check: "externalDestinationOpened", state: "not-ready" }]);
});

test("one returning viewer pass is not proof of an unassisted creator-to-viewer workshop loop", () => {
  const data = evidence();
  data.catalog.exactOutboundDestinations = 0;
  data.device.externalDestinationOpened = null;
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "not-yet-proven");
  data.workshopLoop = { separateCreatorAndViewer: "unassisted", creatorPostedWithoutProductLink: "unassisted",
    viewerFoundThatExactPhoto: "coached", viewerSavedAndReopenedThatPhoto: null };
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "not-yet-proven");
  data.workshopLoop.viewerSavedAndReopenedThatPhoto = "unassisted";
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "coached");
  data.workshopLoop.viewerSavedAndReopenedThatPhoto = "blocked";
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "blocked");
  data.workshopLoop.viewerSavedAndReopenedThatPhoto = "unassisted";
  data.workshopLoop.viewerFoundThatExactPhoto = "unassisted";
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "operator-observed-unassisted");
  assert.equal(assessCommunityPilot({ ...data, basis: "synthetic-fixture" }, { now }).device.workshopLoop.status, "not-yet-proven");
  assert.equal(assessCommunityPilot({ ...data, sourceSha: candidate }, { now }).device.workshopLoop.status, "not-yet-proven");
  assert.equal(assessCommunityPilot(data, { now: now + 7 * 3600_000 }).device.workshopLoop.status, "not-yet-proven");
  data.device.realQr = null;
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "not-yet-proven");
  data.workshopLoop.realName = "do not retain";
  assert.throws(() => assessCommunityPilot(data, { now }), /Invalid readiness evidence/);
});

test("caption schema and owner-edit checks alone cannot establish a public read boundary", () => {
  const data = evidence("operator-staging", candidate);
  const read = () => assessCommunityPilot(data, { now }).optionalCandidate;
  assert.equal(read().photoCaption, "unverified", "older worksheets remain readable but do not assert privacy");
  data.optional.captionReadBoundaryVerified = true;
  assert.equal(read().photoCaption, "unverified", "collect grant metadata separately");
  data.schema.photoCaptionDirectAnon = true;
  data.schema.photoCaptionDirectAuthenticated = false;
  data.optional.captionReadBoundaryVerified = null;
  assert.equal(read().photoCaption, "unverified");
  data.optional.captionReadBoundaryVerified = false;
  assert.equal(read().photoCaption, "unverified");
  data.optional.captionReadBoundaryVerified = true;
  assert.equal(read().photoCaption, "operator-evidence-present");
  assert.equal(read().launchApproved, false);
  assert.equal(assessCommunityPilot({ ...data, basis: "synthetic-fixture" }, { now }).optionalCandidate.photoCaption, "unverified");
  data.optional.captionReadBoundaryVerified = "verified";
  assert.throws(read, /Invalid readiness evidence/);
});


const firstRun = () => ({
  separateNewStagingViewer: "unassisted",
  completedRequiredTasteSetup: "unassisted",
  foundPhotoFromFeedOrSearch: "unassisted",
  explicitlySavedAndReopenedPhoto: "unassisted",
});

test("a catalog of five enables a new-account attempt, not a completed first experience", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: 5, exactOutboundDestinations: 0 };
  assert.equal(assessCommunityPilot(data, { now }).device.newAccountFivePhotoGate, "catalog-observed");
  assert.equal(assessCommunityPilot(data, { now }).device.firstView.status, "not-yet-proven");
  data.firstView = { ...firstRun(), explicitlySavedAndReopenedPhoto: null, completedRequiredTasteSetup: "coached" };
  assert.equal(assessCommunityPilot(data, { now }).device.firstView.status, "not-yet-proven");
  data.firstView.explicitlySavedAndReopenedPhoto = "unassisted";
  assert.equal(assessCommunityPilot(data, { now }).device.firstView.status, "coached");
  data.firstView.completedRequiredTasteSetup = "blocked";
  assert.equal(assessCommunityPilot(data, { now }).device.firstView.status, "blocked");
});

test("pinned first-view checks require a real, current staged phone but no retailer and no returning-account pass", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: 5, exactOutboundDestinations: 0 };
  data.device = { ...data.device, signedInStagingViewer: null, photoOpened: null, explicitSave: null,
    savePersistedAfterRestart: null, externalDestinationOpened: null };
  data.firstView = firstRun();
  data.workshopLoop = { separateCreatorAndViewer: null, creatorPostedWithoutProductLink: null,
    viewerFoundThatExactPhoto: null, viewerSavedAndReopenedThatPhoto: null };
  const check = (result) => result.device.firstView.status;
  const live = assessCommunityPilot(data, { now });
  assert.equal(check(live), "operator-observed-unassisted");
  assert.equal(live.device.returningViewerWalkthrough, "not-yet-proven");
  assert.equal(live.device.workshopLoop.status, "not-yet-proven");
  assert.equal(live.device.optionalExternalDestination.status, "not-present");
  assert.equal(live.optionalCandidate.launchApproved, false);
  for (const variant of [
    { ...data, basis: "synthetic-fixture" },
    { ...data, sourceSha: candidate },
    { ...data, catalog: { ...data.catalog, visibleApprovedPhotos: 4 } },
    { ...data, device: { ...data.device, realQr: null } },
    { ...data, device: { ...data.device, trustedNetwork: false } },
  ]) assert.equal(check(assessCommunityPilot(variant, { now })), "not-yet-proven");
  assert.equal(check(assessCommunityPilot(data, { now: now + 7 * 3600_000 })), "not-yet-proven");
});

test("first-view observations only accept fixed outcomes and never copy personal details", () => {
  for (const firstView of [
    null, { ...firstRun(), userName: "DO-NOT-ECHO-FIXTURE" },
    { ...firstRun(), foundPhotoFromFeedOrSearch: "DO-NOT-ECHO-FIXTURE" },
  ]) {
    assert.throws(() => assessCommunityPilot({ ...evidence(), firstView }, { now }), (err) =>
      /Invalid readiness evidence/.test(err.message) && !err.message.includes("DO-NOT-ECHO-FIXTURE"));
  }
});

function catalogReceipt(data, count = 5) {
  const { version, basis, projectRef, sourceSha, observedAt } = data;
  const listings = Array.from({ length: count }, (_, n) => ({
    fixtureLabel: `PRIVATE-FIXTURE-${n}`, approvedSynthetic: true, visible: true,
    moderation: { status: "approved" }, photoOpened: true, storeOpenedAsExpected: false,
  }));
  return { version, basis, projectRef, sourceSha, observedAt, listings };
}

test("the same-session catalog checks explicit approval and separates optional links", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  data.firstView = firstRun();
  const input = catalogReceipt(data);
  let report = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.deepEqual(report.catalogEvidence, { basis: "scope-matched-local-observations",
    visibleApprovedPhotos: 5, exactOutboundDestinations: 0, photoIdentity: "unique-labels-only" });
  assert.equal(report.device.firstView.status, "operator-observed-unassisted");
  assert.equal(report.device.optionalExternalDestination.status, "not-yet-proven",
    "a no-link catalog contradicts an asserted external open");
  input.listings[4].moderation.status = "pending";
  data.device.externalDestinationOpened = null;
  report = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.equal(report.device.newAccountFivePhotoGate, "not-ready");
  assert.equal(report.device.firstView.status, "not-yet-proven");
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.optionalExternalDestination.status, "not-present");
  assert.doesNotMatch(JSON.stringify(report), /PRIVATE-FIXTURE/);
});

test("synthetic, mixed-session, and mismatched totals cannot establish device readiness", () => {
  const data = evidence("synthetic-fixture");
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  data.firstView = firstRun();
  const input = catalogReceipt(data);
  assert.equal(assessCommunityPilot(data, { now, catalogObservations: input }).device.firstView.status, "not-yet-proven");
  for (const changed of [{ basis: "operator-staging" }, { sourceSha: candidate }, { projectRef: "other" },
    { observedAt: "2026-12-20T14:31:00Z" }]) {
    assert.throws(() => assessCommunityPilot(data, { now, catalogObservations: { ...input, ...changed } }),
      /same local observation session/);
  }
  data.catalog.visibleApprovedPhotos = 6;
  assert.throws(() => assessCommunityPilot(data, { now, catalogObservations: input }), /disagree/);
  assert.equal(data.catalog.visibleApprovedPhotos, 6, "merging evidence never overwrites the input worksheet");
});

test("the CLI can audit private catalog rows without printing them, including rejection", t => {
  const root = mkdtempSync(join(tmpdir(), "penchant-catalog-receipt-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const worksheet = join(root, "worksheet.json"), catalog = join(root, "catalog.json");
  const data = evidence("synthetic-fixture");
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  writeFileSync(worksheet, JSON.stringify(data));
  const input = catalogReceipt(data);
  writeFileSync(catalog, JSON.stringify(input));
  const cli = new URL("./check-community-pilot-readiness.mjs", import.meta.url);
  const run = () => spawnSync(process.execPath, [cli.pathname, worksheet, "--catalog-observations", catalog], { encoding: "utf8" });
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(JSON.parse(ok.stdout).catalogEvidence.visibleApprovedPhotos, 5);
  assert.doesNotMatch(ok.stdout + ok.stderr, /PRIVATE-FIXTURE/);
  writeFileSync(catalog, JSON.stringify({ ...input, observedAt: "PRIVATE-FIXTURE-NOT-A-SESSION" }));
  const wrong = run();
  assert.equal(wrong.status, 1);
  assert.equal(wrong.stdout, "");
  assert.doesNotMatch(wrong.stderr, /PRIVATE-FIXTURE/);
});

test("phone preflight is separate from claiming a completed assisted or unassisted workshop loop", () => {
  const data = evidence();
  data.workshopLoop = { separateCreatorAndViewer: "unassisted", creatorPostedWithoutProductLink: "coached",
    viewerFoundThatExactPhoto: "unassisted", viewerSavedAndReopenedThatPhoto: "unassisted" };
  assert.equal(assessCommunityPilot(data, { now }).device.phonePreflight.status, "operator-observed");
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "coached");
  data.device.realQr = null;
  const noQr = assessCommunityPilot(data, { now }).device;
  assert.equal(noQr.phonePreflight.status, "not-yet-proven");
  assert.deepEqual(noQr.phonePreflight.checks, [
    { check: "trustedNetwork", status: "operator-observed" },
    { check: "matchingExpoGo", status: "operator-observed" },
    { check: "realQr", status: "unverified" },
  ]);
  assert.equal(noQr.workshopLoop.status, "not-yet-proven");
  data.workshopLoop.viewerSavedAndReopenedThatPhoto = "blocked";
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "not-yet-proven");
  data.device.realQr = true;
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "blocked");
  data.workshopLoop.viewerSavedAndReopenedThatPhoto = "unassisted";
  data.device.savePersistedAfterRestart = null;
  assert.equal(assessCommunityPilot(data, { now }).device.workshopLoop.status, "not-yet-proven");
  const synthetic = assessCommunityPilot(evidence("synthetic-fixture"), { now }).device.phonePreflight;
  assert.equal(synthetic.status, "not-yet-proven");
  assert.ok(synthetic.checks.every((row) => row.status === "unverified"));
  const wrongNetwork = evidence();
  wrongNetwork.device.trustedNetwork = false;
  assert.equal(assessCommunityPilot(wrongNetwork, { now }).device.phonePreflight.checks[0].status, "not-ready");
});

test("evidence cannot become fresh by normalizing an impossible observation time", () => {
  for (const value of ["2026-02-29T14:30:00Z", "2026-04-31T14:30:00Z", "2026-12-20T24:00:00Z"]) {
    assert.throws(() => assessCommunityPilot({ ...evidence(), observedAt: value }, { now }), /Invalid readiness evidence/);
  }
  const valid = "2028-02-29T14:30:00.123456Z";
  assert.equal(assessCommunityPilot({ ...evidence(), observedAt: valid },
    { now: Date.parse("2028-02-29T15:00:00Z") }).device.phonePreflight.status, "operator-observed");
});

test("the brief keeps missing QR, first-time photo supply, and a completed returning visit separate", () => {
  const data = evidence();
  const completed = formatDeviceBrief(assessCommunityPilot(data, { now }));
  assert.match(completed, /Phone preflight: Observed on the phone/);
  assert.match(completed, /Returning viewer: Opened and saved a photo, then found it after restarting/);
  assert.match(completed, /External link \(optional\): The expected page opened; no attribution or sale was verified/);
  assert.doesNotMatch(completed, new RegExp(projectRef + "|" + pinned));

  data.catalog.visibleApprovedPhotos = 5;
  data.device.realQr = null;
  data.workshopLoop = { separateCreatorAndViewer: "unassisted", creatorPostedWithoutProductLink: "coached",
    viewerFoundThatExactPhoto: "unassisted", viewerSavedAndReopenedThatPhoto: null };
  const partial = formatDeviceBrief(assessCommunityPilot(data, { now }));
  assert.match(partial, /Phone preflight: Not yet verified/);
  assert.match(partial, /First-time viewer: Not yet verified. Operator reported at least five approved photos; individual photos were not audited/);
  assert.match(partial, /Creator-to-viewer walkthrough: Not yet verified/);
  assert.match(partial, /Start Expo on the approved PC and scan its actual QR/);
  assert.doesNotMatch(partial, /Completed with coaching|Observed on the phone/);
});

test("synthetic and later-candidate observations cannot turn into a physical brief claim", () => {
  const synthetic = evidence("synthetic-fixture");
  synthetic.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  const report = assessCommunityPilot(synthetic, { now, catalogObservations: catalogReceipt(synthetic) });
  const show = formatDeviceBrief(report);
  assert.match(show, /Use fresh, authorized Staging observations from the pinned preview/);
  assert.match(show, /five approved photos have not been verified/);
  assert.doesNotMatch(show, /PRIVATE-FIXTURE|Observed on the phone|Five approved photos observed/);
  const optional = formatDeviceBrief(assessCommunityPilot(evidence("operator-staging", candidate), { now }));
  assert.match(optional, /separate candidate; this cannot replace the pinned preview/);
  assert.doesNotMatch(optional, new RegExp(candidate));
});

test("the CLI accepts brief and same-session catalog together without printing either raw input", (t) => {
  const root = mkdtempSync(join(tmpdir(), "penchant-device-brief-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const worksheet = join(root, "device.json"), catalog = join(root, "catalog.json");
  const sample = evidence("synthetic-fixture");
  sample.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  writeFileSync(worksheet, JSON.stringify(sample));
  writeFileSync(catalog, JSON.stringify(catalogReceipt(sample)));
  const cli = new URL("./check-community-pilot-readiness.mjs", import.meta.url);
  for (const flags of [["--format", "brief", "--catalog-observations", catalog],
    ["--catalog-observations", catalog, "--format", "brief"]]) {
    const run = spawnSync(process.execPath, [cli.pathname, worksheet, ...flags], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /^PENCHANT phone pilot\n/);
    assert.match(run.stdout, /Phone preflight: Not yet verified/);
    assert.doesNotMatch(run.stdout + run.stderr, new RegExp("PRIVATE-FIXTURE|" + projectRef + "|" + pinned));
  }
  const dup = spawnSync(process.execPath, [cli.pathname, worksheet, "--format", "brief", "--format", "json"], { encoding: "utf8" });
  assert.equal(dup.status, 1);
  assert.equal(dup.stdout, "");
});

test("a counts-only handoff distinguishes an inventory audit from an operator’s reported totals", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: 5, exactOutboundDestinations: 0 };
  data.device.externalDestinationOpened = null;
  data.firstView = firstRun();
  const reported = formatDeviceBrief(assessCommunityPilot(data, { now }));
  assert.match(reported, /Completed without coaching. Operator reported at least five approved photos/);
  assert.doesNotMatch(reported, /setup still has to finish/);
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  const audited = formatDeviceBrief(assessCommunityPilot(data, { now, catalogObservations: catalogReceipt(data) }));
  assert.match(audited, /Same-session audit counted at least five approved observations; photo identity was not independently checked/);
  assert.doesNotMatch(audited, /Operator reported|PRIVATE-FIXTURE/);
});

test("the handoff identifies blocked first-time and workshop steps only after the returning path is observed", () => {
  const data = evidence();
  data.catalog.visibleApprovedPhotos = 5;
  data.firstView = { ...firstRun(), completedRequiredTasteSetup: "blocked" };
  data.workshopLoop = { separateCreatorAndViewer: "unassisted", creatorPostedWithoutProductLink: "blocked",
    viewerFoundThatExactPhoto: null, viewerSavedAndReopenedThatPhoto: null };
  const blocked = formatDeviceBrief(assessCommunityPilot(data, { now }));
  assert.match(blocked, /Resolve the observed new-account setup blocker/);
  assert.match(blocked, /fix the first blocked creator-to-viewer step/);
  data.device.realQr = null;
  const withoutQr = formatDeviceBrief(assessCommunityPilot(data, { now }));
  assert.match(withoutQr, /scan its actual QR/);
  assert.doesNotMatch(withoutQr, /observed new-account setup blocker|fix the first blocked creator-to-viewer step/);
});

test("when duplicate used photos are marked, five observations are not enough for the first-account gate", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  data.device.externalDestinationOpened = null;
  data.firstView = firstRun();
  const receipt = catalogReceipt(data);
  receipt.listings.forEach((row, index) => { row.photoGroup = "photo-" + (Math.min(index, 3) + 1); });
  let report = assessCommunityPilot(data, { now, catalogObservations: receipt });
  assert.equal(report.catalogEvidence.photoIdentity, "operator-grouped");
  assert.equal(report.catalogEvidence.visibleApprovedPhotos, 4);
  assert.equal(report.device.newAccountFivePhotoGate, "not-ready");
  assert.equal(report.device.firstView.status, "not-yet-proven");
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.match(formatDeviceBrief(report), /fewer than five operator-identified approved photos/);
  receipt.listings[4].photoGroup = "photo-5";
  report = assessCommunityPilot(data, { now, catalogObservations: receipt });
  assert.equal(report.device.firstView.status, "operator-observed-unassisted");
  assert.doesNotMatch(JSON.stringify(report), /photo-5|PRIVATE-FIXTURE/);
});

test("the private phone brief distinguishes an approved image failure from missing load evidence", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  data.device.externalDestinationOpened = null;
  const input = catalogReceipt(data, 7);
  input.listings.forEach((row, index) => { row.photoGroup = "photo-" + (index + 1); });
  input.listings[4].photoOpened = false;
  input.listings[5].photoOpened = null;
  input.listings[6].photoGroup = input.listings[3].photoGroup;
  input.listings[6].photoOpened = false; // another observation of a photo that did load
  const report = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.equal(report.catalogEvidence.visibleApprovedPhotos, 4);
  assert.deepEqual(report.catalogEvidence.unconfirmedImages, { failedLoads: 1, noLoadResult: 1 });
  assert.equal(report.device.newAccountFivePhotoGate, "not-ready");
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  const brief = formatDeviceBrief(report);
  assert.match(brief, /did not load: 1/);
  assert.match(brief, /no load result: 1/);
  assert.match(brief, /Retry the approved images that did not load/);
  assert.doesNotMatch(brief + JSON.stringify(report), /PRIVATE-FIXTURE|photo-6/);

  const synthetic = { ...data, basis: "synthetic-fixture" };
  assert.doesNotMatch(formatDeviceBrief(assessCommunityPilot(synthetic, { now,
    catalogObservations: { ...input, basis: "synthetic-fixture" } })), /Otherwise eligible photo observations/);
});

test("the readiness window does not round a future observation down to current time", () => {
  const data = evidence();
  data.observedAt = "2026-12-20T15:00:00.000001Z";
  assert.equal(assessCommunityPilot(data, { now }).fresh, false);
  assert.equal(assessCommunityPilot(data, { now }).device.returningViewerWalkthrough, "not-yet-proven");
  data.observedAt = "2026-12-20T09:00:00.000000Z";
  assert.equal(assessCommunityPilot(data, { now }).fresh, true);
  data.observedAt = "2026-12-20T08:59:59.999999Z";
  assert.equal(assessCommunityPilot(data, { now }).fresh, false);
});

test("an audit joins the same instant across equivalent precision, not adjacent observations", () => {
  const data = evidence();
  data.device.externalDestinationOpened = null;
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  data.observedAt = "2026-12-20T14:30:00.1234Z";
  const input = catalogReceipt(data);
  input.observedAt = "2026-12-20T14:30:00.123400Z";
  const r = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.equal(r.catalogEvidence.basis, "scope-matched-local-observations");
  assert.equal(r.device.returningViewerWalkthrough, "operator-observed");
  assert.throws(() => assessCommunityPilot(data, { now, catalogObservations: {
    ...input, observedAt: "2026-12-20T14:30:00.123401Z",
  }}), /same local observation session/);
});

test("the readiness brief calls out same-session catalog conflicts without exposing rows", () => {
  const data = evidence();
  data.catalog = { visibleApprovedPhotos: null, exactOutboundDestinations: null };
  const input = catalogReceipt(data, 2);
  let report = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.equal(report.device.returningViewerWalkthrough, "operator-observed");
  assert.equal(report.device.optionalExternalDestination.status, "not-yet-proven");
  assert.match(formatDeviceBrief(report), /Recheck the optional link: the phone report says it opened, but the same-session audit found no verified destination/);
  input.listings.forEach((row) => { row.photoOpened = false; });
  report = assessCommunityPilot(data, { now, catalogObservations: input });
  assert.equal(report.device.returningViewerWalkthrough, "not-yet-proven");
  assert.match(formatDeviceBrief(report), /Recheck the photo: the phone report says it opened, but the audit confirmed no viewable photo/);
  assert.doesNotMatch(formatDeviceBrief(report) + JSON.stringify(report), /PRIVATE-FIXTURE/);
});
