// Read-only companion to the explicit, separately authorized Expo launch.
import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const phonePilotPins = Object.freeze({
  demo: "c357c12a83f8b5cfe74bf35ebf41577035de3847",
  buyer: "432f9cdde751d6d07a793a157c53962dca79400f",
});
// Exact Expo dependency is identical in the two pinned package locks.
// This is local dependency evidence, not a check of the installed Expo Go app.
const lockedExpoVersion = "58.1.4";
const versionPattern = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const supportedRuntime = (version) => {
  const match = typeof version === "string" ? versionPattern.exec(version) : null;
  if (!match) return null;
  const [, major, minor] = match.map(Number);
  return (major === 22 && minor >= 13) || (major === 24 && minor >= 3) || major >= 26;
};
const shaPattern = /^[a-f0-9]{40}$/;

function git(cwd, args, sourceEnv) {
  // An inherited GIT_DIR or alternate object store must not make a different
  // project look like the current checkout.
  const env = Object.fromEntries(Object.entries(sourceEnv).filter(([name]) =>
    !name.toUpperCase().startsWith("GIT_")));
  const result = spawnSync("git", ["--no-pager", "-c", "core.fsmonitor=false", ...args], {
    cwd, env: { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_REPLACE_OBJECTS: "1" }, timeout: 10000,
    encoding: "utf8", maxBuffer: 1024 * 1024, windowsHide: true,
  });
  return result.status === 0 ? result.stdout : null;
}

export function observePhoneCheckout(cwd, env = process.env, nodeVersion = process.versions.node) {
  const root = git(cwd, ["rev-parse", "--show-toplevel"], env)?.trim();
  const head = root ? git(cwd, ["rev-parse", "--verify", "HEAD"], env)?.trim() : null;
  const changes = root && shaPattern.test(head ?? "")
    ? git(cwd, ["status", "--short", "--untracked-files=normal"], env) : null;
  let expoVersion = null;
  if (root) {
    try {
      const manifest = join(root, "node_modules", "expo", "package.json");
      if (statSync(manifest).size > 65536) throw Error("Invalid package manifest");
      const { version } = JSON.parse(readFileSync(manifest, "utf8"));
      if (typeof version === "string" && versionPattern.test(version)) expoVersion = version;
    } catch {
      // A missing or invalid manifest is not proof of a locally installed SDK.
    }
  }
  return { head: shaPattern.test(head ?? "") ? head : null, clean: changes === null ? null : changes.trim() === "",
    expoVersion, nodeVersion };
}

export function assessPhoneCheckout(observation, lane = "demo") {
  if (!Object.hasOwn(phonePilotPins, lane)) throw Error("Select demo or buyer.");
  const expected = phonePilotPins[lane];
  const supported = supportedRuntime(observation.nodeVersion);
  const checks = {
    revision: !observation.head ? "not-verified" : observation.head === expected ? "matches" : "different-checkout",
    workingTree: observation.clean == null ? "not-verified" : observation.clean ? "clean" : "local-changes",
    expoSdk: !observation.expoVersion ? "not-installed-or-unreadable"
      : observation.expoVersion === lockedExpoVersion ? "matches"
        : observation.expoVersion.startsWith("58.") ? "different-locked-version" : "different-sdk",
    nodeRuntime: supported === null ? "not-verified" : supported ? "supported" : "unsupported",
  };
  return {
    lane, expected, checks,
    readyForLocalConfigCheck: checks.revision === "matches" && checks.workingTree === "clean" && checks.expoSdk === "matches" && checks.nodeRuntime === "supported",
    note: "Read-only local check. No install, sign-in, Staging call, or QR launch was performed.",
  };
}

function main(args) {
  if (args.length !== 0 && !(args.length === 2 && args[0] === "--lane" && Object.hasOwn(phonePilotPins, args[1]))) {
    console.error("Usage: node verify-phone-qr-checkout.mjs [--lane demo|buyer]");
    return 2;
  }
  const result = assessPhoneCheckout(observePhoneCheckout(process.cwd()), args[1] ?? "demo");
  console.log(JSON.stringify(result, null, 2));
  return result.readyForLocalConfigCheck ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
