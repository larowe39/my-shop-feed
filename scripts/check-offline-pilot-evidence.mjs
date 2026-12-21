import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readNativePilotIdentity } from "./native-pilot-receipt.mjs";
import { selectChecks } from "./pilot-regressions.mjs";
import { summarizePilotEvidence } from "./summarize-pilot-evidence.mjs";

const sha = /^[a-f0-9]{40}$/;
const revisionCheck = (r) => typeof r === "string" && sha.test(r);
const timestamp = (value) => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const pathsForNative = Object.freeze(["app/(tabs)/upload.tsx", "components/TaggedUploadFields.tsx"]);
const exactKeys = (item, keys) => item && typeof item === "object" && !Array.isArray(item)
  && Object.keys(item).length === keys.length && keys.every((key) => Object.hasOwn(item, key));
const nativeKeys = ["schema", "scope", "sourceSha", "sourceTree", "completedAt", "platforms",
  "matchedSources", "fixtures", "physicalDeviceTested", "hostedServicesTested"];
const sortedUniqueMatches = (seen, required) => Array.isArray(seen) && seen.every((v) => typeof v === "string")
  && seen.length === required.length && new Set(seen).size === seen.length && required.every((v) => seen.includes(v));

export function checkOfflinePilotEvidence({ identity, browserReceipts, nativeReceipt, requiredSuites }) {
  if (!revisionCheck(identity?.sourceSha) || !revisionCheck(identity?.sourceTree)) {
    throw Error("An exact checkout identity is required.");
  }
  if (!Array.isArray(requiredSuites) || !requiredSuites.length) throw Error("Select a named browser group.");
  if (!exactKeys(nativeReceipt, nativeKeys) || nativeReceipt.schema !== "penchant-offline-native-receipt-v1"
      || nativeReceipt.scope !== "offline native source-map verification only"
      || nativeReceipt.sourceSha !== identity.sourceSha || nativeReceipt.sourceTree !== identity.sourceTree
      || !timestamp(nativeReceipt.completedAt)
      || !sortedUniqueMatches(nativeReceipt.platforms, ["ios", "android"])
      || !Array.isArray(nativeReceipt.matchedSources)
      || new Set(nativeReceipt.matchedSources).size !== nativeReceipt.matchedSources.length
      || nativeReceipt.matchedSources.some((v) => typeof v !== "string")
      || !pathsForNative.every((path) => nativeReceipt.matchedSources.includes(path))
      || !exactKeys(nativeReceipt.fixtures, ["caption", "taggedComposer", "retailBarcode"])
      || Object.values(nativeReceipt.fixtures).some((v) => typeof v !== "boolean")
      || nativeReceipt.physicalDeviceTested !== false || nativeReceipt.hostedServicesTested !== false) {
    throw Error("A matching two-platform native source receipt is required.");
  }
  const summary = summarizePilotEvidence(browserReceipts, { requiredRevision: identity.sourceSha, requiredSuites });
  return {
    sourceSha: identity.sourceSha,
    sourceTree: identity.sourceTree,
    offlineChecksPassed: summary.gate.passed,
    browser: summary.gate.required,
    nativeSourceMaps: ["ios", "android"],
    physicalIphonePublish: "not verified by these checks",
    hostedStagingPublish: "not verified by these checks",
  };
}

export function parseOfflinePilotArgs(args) {
  const spec = { "--revision": "revision", "--browser-group": "group", "--native": "native", "--browser": "browser" };
  if (args.length % 2 !== 0) throw Error("Expected flag/value pairs.");
  const options = { browser: [] };
  for (let i = 0; i < args.length; i += 2) {
    const key = Object.hasOwn(spec, args[i]) ? spec[args[i]] : undefined;
    const value = args[i + 1];
    if (!key || !value || value.startsWith("-") || /[\r\n\u0000]/.test(value)) throw Error("Invalid argument.");
    if (key === "browser") {
      if (!value.endsWith(".ndjson") || options.browser.includes(value)) throw Error("Expected distinct browser receipts.");
      options.browser.push(value);
    } else {
      if (Object.hasOwn(options, key)) throw Error("Duplicate argument.");
      options[key] = value;
    }
  }
  if (!revisionCheck(options.revision) || !options.group || !options.native?.endsWith(".json") || !options.browser.length) {
    throw Error("Exact revision, named browser group and both receipt types required.");
  }
  return options;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { revision, group, browser, native } = parseOfflinePilotArgs(process.argv.slice(2));
    const requiredSuites = selectChecks(["--group", group]).names;
    const identity = readNativePilotIdentity(fileURLToPath(new URL("../", import.meta.url)), revision, pathsForNative);
    const report = checkOfflinePilotEvidence({
      identity, requiredSuites,
      browserReceipts: browser.map((path) => readFileSync(path, "utf8")),
      nativeReceipt: JSON.parse(readFileSync(native, "utf8")),
    });
    process.stdout.write(JSON.stringify(report, null, 2) + "\n");
    if (!report.offlineChecksPassed) process.exitCode = 2;
  } catch {
    process.stderr.write("Could not verify the supplied local receipts against the exact clean checkout. No report was printed.\n");
    process.exitCode = 1;
  }
}
