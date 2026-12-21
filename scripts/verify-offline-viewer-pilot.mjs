// Compare software checks from one exact source revision; this is not a staging or device gate.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { summarizePilotEvidence } from "./summarize-pilot-evidence.mjs";

const sha = /^[a-f0-9]{40}$/;
const date = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const suites = ["sharePublicPostImageProbe", "inviteGuestSave", "taggedProductDetailsRespectCover", "browsePhotosWithExactProductTag"];
const sources = [
  "app/[id].tsx", "app/tagged/[tagId].tsx", "components/SharePublicPost.tsx",
  "components/TaggedProductDetails.tsx", "lib/sharePublicPost.ts", "lib/taggedPhotoCollection.ts",
];
const nativeFields = ["schema", "scope", "sourceSha", "sourceTree", "completedAt", "platforms", "matchedSources", "fixtures",
  "physicalDeviceTested", "hostedServicesTested"];
const ownFields = (value, fields) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === fields.length && fields.every((key) => Object.hasOwn(value, key));

export function verifyOfflineViewerPilot({ revision, tree, browserReceipts, nativeReceipt }) {
  if (typeof revision !== "string" || typeof tree !== "string" || !sha.test(revision) || !sha.test(tree)) {
    throw new Error("An exact Git commit and tree are required.");
  }
  const native = nativeReceipt;
  if (!ownFields(native, nativeFields) || native.schema !== "penchant-offline-native-receipt-v1" ||
    native.scope !== "offline native source-map verification only" || native.sourceSha !== revision || native.sourceTree !== tree ||
    typeof native.completedAt !== "string" || !date.test(native.completedAt) || !Number.isFinite(Date.parse(native.completedAt)) ||
    new Date(native.completedAt).toISOString() !== native.completedAt ||
    !Array.isArray(native.platforms) || native.platforms.length !== 2 ||
    !native.platforms.includes("ios") || !native.platforms.includes("android") ||
    !Array.isArray(native.matchedSources) || native.matchedSources.length !== sources.length ||
    !sources.every((path) => native.matchedSources.includes(path)) ||
    !ownFields(native.fixtures, ["caption", "taggedComposer", "retailBarcode"]) ||
    native.fixtures.taggedComposer !== true || typeof native.fixtures.caption !== "boolean" ||
    typeof native.fixtures.retailBarcode !== "boolean" || native.physicalDeviceTested !== false ||
    native.hostedServicesTested !== false) {
    throw new Error("The verified offline iOS/Android source-map receipt is missing or doesn’t match.");
  }
  const browser = summarizePilotEvidence(browserReceipts, { requiredRevision: revision, requiredSuites: suites });
  if (!browser.gate.passed) throw new Error("The newest result for every required offline browser check must pass.");
  return {
    scope: "offline viewer pilot only",
    revision, tree,
    browserChecks: suites.slice(),
    nativeSourceMaps: { platforms: ["ios", "android"], verifiedSources: sources.slice() },
    physicalDeviceTested: false,
    hostedServicesTested: false,
  };
}

function inputFile(path, suffix, maxBytes) {
  if (!path?.endsWith(suffix)) throw new Error("Expected a local receipt file.");
  const info = statSync(path);
  if (!info.isFile() || info.size > maxBytes) throw new Error("Expected a bounded local receipt file.");
  return readFileSync(path, "utf8");
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [revision, native, ...browser] = process.argv.slice(2);
    if (!sha.test(revision ?? "") || !browser.length || browser.length > 12) throw new Error("Expected an exact commit and receipt files.");
    const root = fileURLToPath(new URL("..", import.meta.url));
    const verifiedCommit = execFileSync("git", ["rev-parse", "--verify", revision + "^{commit}"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    if (verifiedCommit !== revision) throw new Error("A commit identity is required.");
    const tree = execFileSync("git", ["rev-parse", "--verify", revision + "^{tree}"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    const proof = verifyOfflineViewerPilot({ revision, tree, nativeReceipt: JSON.parse(inputFile(native, ".json", 32_768)),
      browserReceipts: browser.map((path) => inputFile(path, ".ndjson", 262_144)) });
    process.stdout.write(JSON.stringify(proof, null, 2) + "\n");
  } catch {
    process.stderr.write("The offline viewer pilot checks are incomplete or from different source. No pass was reported.\n");
    process.exitCode = 1;
  }
}
