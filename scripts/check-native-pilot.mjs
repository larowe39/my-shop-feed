// Local-only native bundle proof. No Expo login, remote project or device.
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { offlineFixtureParentEnvironment } from "./fixtures/offline-environment.mjs";
import { verifyNativeExportSources } from "./verify-native-export-sources.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));

export function offlineNativeEnvironment(base, temp, { captionFixture = false, taggedComposerFixture = false, retailBarcodeFixture = false } = {}) {
  const filtered = offlineFixtureParentEnvironment(base, { isolateTemp: true });
  return {
    ...filtered,
    TMPDIR: temp, TMP: temp, TEMP: temp,
    CI: "1", EXPO_OFFLINE: "1", EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1",
    EXPO_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    EXPO_PUBLIC_SUPABASE_ANON_KEY: "offline-test-only",
    ...(captionFixture ? { EXPO_PUBLIC_PHOTO_POST_CAPTIONS: "1" } : {}),
    ...(taggedComposerFixture || retailBarcodeFixture ? { EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1" } : {}),
    ...(retailBarcodeFixture ? { EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE: "1" } : {}),
  };
}

export async function checkNativePilot(paths, {
  root = repo,
  baseEnv = process.env,
  captionFixture = false,
  taggedComposerFixture = false,
  retailBarcodeFixture = false,
  run = spawnSync,
} = {}) {
  if (!paths.length) throw new Error("Usage: node scripts/check-native-pilot.mjs [--caption-fixture] [--tagged-composer-fixture] [--retail-barcode-fixture] SOURCE_PATH [SOURCE_PATH...]");
  for (const path of paths) {
    if (path.includes("\\") || path.includes(":") ||
        path.split("/").some((part) => !part || part === "." || part === "..")) {
      throw new Error(`Expected a repository-relative source path: ${path}`);
    }
    const file = await stat(resolve(root, path)).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!file?.isFile()) throw new Error(`Source file not found: ${path}`);
  }
  const work = await mkdtemp(join(tmpdir(), "penchant-native-pilot-"));
  try {
    const temp = join(work, "temp");
    const output = join(work, "export");
    await mkdir(temp);
    const result = await run(process.execPath, [
      join(root, "node_modules", "expo", "bin", "cli"),
      "export", "--clear", "--dump-sourcemap", "--platform", "ios", "--platform", "android",
      "--output-dir", output, "--max-workers", baseEnv.PENCHANT_METRO_WORKERS === "1" ? "1" : "2",
    ], { cwd: root, env: offlineNativeEnvironment(baseEnv, temp, { captionFixture, taggedComposerFixture, retailBarcodeFixture }), stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(result.signal ? `Expo export interrupted: ${result.signal}` : `Expo export failed: ${result.status}`);
    }
    const verified = await verifyNativeExportSources(output, paths, root);
    if (retailBarcodeFixture) {
      const iphoneOnly = ["lib/iphoneRetailBarcodeReader.ios.ts", "lib/localRetailBarcodeJpeg.ts", "lib/temporaryRetailBarcodeSample.ts"];
      await verifyNativeExportSources(output, iphoneOnly, root, { onlyPlatforms: ["ios"] });
      await verifyNativeExportSources(output, paths, root, { onlyPlatforms: ["android"], absent: iphoneOnly });
    }
    return verified;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export function parseNativePilotArgs(args) {
  let captionFixture = false;
  let taggedComposerFixture = false;
  let retailBarcodeFixture = false;
  const paths = [];
  for (const arg of args) {
    if (arg === "--caption-fixture" && !captionFixture) captionFixture = true;
    else if (arg === "--tagged-composer-fixture" && !taggedComposerFixture) taggedComposerFixture = true;
    else if (arg === "--retail-barcode-fixture" && !retailBarcodeFixture) retailBarcodeFixture = true;
    else if (arg.startsWith("-")) throw new Error("Unknown or repeated offline native check option.");
    else paths.push(arg);
  }
  return { paths, captionFixture, ...(taggedComposerFixture ? { taggedComposerFixture } : {}),
    ...(retailBarcodeFixture ? { retailBarcodeFixture } : {}) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  Promise.resolve().then(async () => {
    const { paths, captionFixture, taggedComposerFixture, retailBarcodeFixture } = parseNativePilotArgs(process.argv.slice(2));
    const verified = await checkNativePilot(paths, { captionFixture, taggedComposerFixture, retailBarcodeFixture });
    console.log(`Both offline native bundles match ${verified.length} requested source file(s).`);
    if (captionFixture) console.log("Caption fixture enabled for loopback export only. No hosted flag changed.");
    if (retailBarcodeFixture) console.log("iOS contains the retail decoder sources; Android does not.");
    console.log("No device test was run.");
  }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
