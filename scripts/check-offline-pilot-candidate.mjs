// Local-only candidate review: native source maps plus offline browser receipts.
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readNativePilotIdentity } from "./native-pilot-receipt.mjs";
import { summarizePilotEvidence } from "./summarize-pilot-evidence.mjs";

const sha = /^[a-f0-9]{40}$/;
const suite = /^[a-zA-Z][a-zA-Z0-9]{0,79}$/;
const source = /^[^\\:\u0000-\u001f]+$/u;
const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const trackedName = (name) => typeof name === "string" && source.test(name) &&
  name.split("/").every((p) => p && p !== "." && p !== "..");
const allDistinct = (list, allowed) => Array.isArray(list) && list.length > 0 &&
  new Set(list).size === list.length && list.every(allowed);
const time = (at) => typeof at === "string" && utc.test(at) && Number.isFinite(Date.parse(at)) &&
  new Date(at).toISOString() === at;

export function checkOfflinePilotCandidate({ identity, requiredSuites, requiredSources, browserReceipts, nativeReceipt, requirePhotoGestures = false }) {
  if (!identity || typeof identity.sourceSha !== "string" || typeof identity.sourceTree !== "string" ||
      !sha.test(identity.sourceSha) || !sha.test(identity.sourceTree) ||
      !allDistinct(requiredSuites, (s) => typeof s === "string" && suite.test(s)) ||
      !allDistinct(requiredSources, trackedName)) throw Error("Invalid candidate requirements.");

  const n = nativeReceipt;
  const fixtures = n?.fixtures;
  const knownFixtures = fixtures ? Object.keys(fixtures).sort().join(",") : "";
  if (n?.schema !== "penchant-offline-native-receipt-v1" || n.scope !== "offline native source-map verification only" ||
      n.sourceSha !== identity.sourceSha || n.sourceTree !== identity.sourceTree || !time(n.completedAt) ||
      n.physicalDeviceTested !== false || n.hostedServicesTested !== false ||
      !Array.isArray(n.platforms) || n.platforms.length !== 2 || n.platforms[0] !== "ios" || n.platforms[1] !== "android" ||
      !allDistinct(n.matchedSources, trackedName) ||
      !["caption,retailBarcode,taggedComposer","caption,photoGestures,retailBarcode,taggedComposer"].includes(knownFixtures) ||
      Object.values(fixtures).some((value) => typeof value !== "boolean") ||
      ("photoGestures" in fixtures && !(fixtures.photoGestures && fixtures.taggedComposer))) {
    throw Error("Invalid or mismatched native receipt.");
  }
  const browser = summarizePilotEvidence(browserReceipts, { requiredRevision: identity.sourceSha, requiredSuites });
  const missingNativeSources = requiredSources.filter((path) => !n.matchedSources.includes(path));
  const missingNativePhotoGestureFixture = requirePhotoGestures && fixtures.photoGestures !== true;
  const eligible = browser.gate.passed && !missingNativeSources.length && !missingNativePhotoGestureFixture;
  return {
    scope: "offline candidate review only",
    sourceSha: identity.sourceSha,
    sourceTree: identity.sourceTree,
    eligibleForOfflineReview: eligible,
    physicalDeviceTested: false,
    hostedServicesTested: false,
    browserChecks: browser.gate.required,
    nativePlatforms: ["ios", "android"],
    missingNativeSources,
    missingNativePhotoGestureFixture,
  };
}

export function parseOfflineCandidateArgs(args) {
  let revision;
  let nativePath;
  let requirePhotoGestures = false;
  const requiredSuites = [];
  const requiredSources = [];
  const browserPaths = [];
  for (let i = 0; i < args.length;) {
    const flag = args[i++];
    if (flag === "--require-native-photo-gestures" && !requirePhotoGestures) {
      requirePhotoGestures = true;
      continue;
    }
    const value = args[i++];
    if (!value || value.startsWith("-")) throw Error("Missing option value.");
    if (flag === "--revision" && !revision && sha.test(value)) revision = value;
    else if (flag === "--native-receipt" && !nativePath && value.endsWith(".json")) nativePath = value;
    else if (flag === "--browser-receipt" && value.endsWith(".ndjson")) browserPaths.push(value);
    else if (flag === "--native-source" && trackedName(value)) requiredSources.push(value);
    else if (flag === "--require-suite" && suite.test(value)) requiredSuites.push(value);
    else throw Error("Unknown or invalid offline candidate option.");
  }
  if (!revision || !nativePath || browserPaths.length > 20 || !allDistinct(browserPaths, (p) => typeof p === "string") ||
      !allDistinct(requiredSuites, (s) => suite.test(s)) || !allDistinct(requiredSources, trackedName)) {
    throw Error("An exact revision, both receipt types, required suites and required sources are needed.");
  }
  return { revision, nativePath, browserPaths, requiredSources, requiredSuites, requirePhotoGestures };
}

function readReceipt(path, max) {
  const info = statSync(path);
  if (!info.isFile() || info.size <= 0 || info.size > max) throw Error("Receipt size is outside the offline bounds.");
  return readFileSync(path, "utf8");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = parseOfflineCandidateArgs(process.argv.slice(2));
    const identity = readNativePilotIdentity(process.cwd(), args.revision, args.requiredSources);
    const report = checkOfflinePilotCandidate({
      identity, requirePhotoGestures: args.requirePhotoGestures, requiredSuites: args.requiredSuites, requiredSources: args.requiredSources,
      browserReceipts: args.browserPaths.map((path) => readReceipt(path, 2_000_000)),
      nativeReceipt: JSON.parse(readReceipt(args.nativePath, 32_768)),
    });
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    if (!report.eligibleForOfflineReview) process.exitCode = 2;
  } catch {
    process.stderr.write("Could not verify the offline candidate receipts. No partial report was printed.\n");
    process.exitCode = 1;
  }
}
