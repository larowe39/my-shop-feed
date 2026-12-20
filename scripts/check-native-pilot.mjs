// Local-only native bundle proof. No Expo login, remote project or device.
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { offlineFixtureParentEnvironment } from "./fixtures/offline-environment.mjs";
import { verifyNativeExportSources } from "./verify-native-export-sources.mjs";

const repo = fileURLToPath(new URL("..", import.meta.url));

export function offlineNativeEnvironment(base, temp) {
  const filtered = offlineFixtureParentEnvironment(base, { isolateTemp: true });
  return {
    ...filtered,
    TMPDIR: temp, TMP: temp, TEMP: temp,
    CI: "1", EXPO_OFFLINE: "1", EXPO_NO_DOTENV: "1", EXPO_NO_TELEMETRY: "1",
    EXPO_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    EXPO_PUBLIC_SUPABASE_ANON_KEY: "offline-test-only",
  };
}

export async function checkNativePilot(paths, {
  root = repo,
  baseEnv = process.env,
  run = spawnSync,
} = {}) {
  if (!paths.length) throw new Error("Usage: node scripts/check-native-pilot.mjs SOURCE_PATH [SOURCE_PATH...]");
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
    ], { cwd: root, env: offlineNativeEnvironment(baseEnv, temp), stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(result.signal ? `Expo export interrupted: ${result.signal}` : `Expo export failed: ${result.status}`);
    }
    return await verifyNativeExportSources(output, paths, root);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  checkNativePilot(process.argv.slice(2))
    .then((verified) => console.log(`Both offline native bundles match ${verified.length} requested source file(s). No device test was run.`))
    .catch((error) => { console.error(error.message); process.exitCode = 1; });
}
