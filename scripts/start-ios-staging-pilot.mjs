import { spawn, spawnSync } from "node:child_process";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const ref = "vmyxehlsuxkgfebbbzmv";
export const stagingUrl = `https://${ref}.supabase.co`;

const gitSystemVariables = /^(path|pathext|systemroot|systemdrive|windir|home|userprofile|tmp|temp|appdata|localappdata)$/i;

export function readPilotSource(cwd, env, runGit = spawnSync) {
  const options = {
    cwd,
    env: {
      ...Object.fromEntries(Object.entries(env).filter(([name]) => gitSystemVariables.test(name))),
      GIT_OPTIONAL_LOCKS: "0",
      GIT_NO_REPLACE_OBJECTS: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
    encoding: "utf8",
    windowsHide: true,
    timeout: 1_200,
    maxBuffer: 128 * 1024,
  };
  const git = (...args) => runGit("git", ["--no-pager", "-c", "core.fsmonitor=false", ...args], options);
  try {
    const head = git("rev-parse", "--show-prefix", "--verify", "HEAD");
    // The prefix line is empty only at the checkout root. Do not use an
    // unrelated parent repository's revision for a ZIP copied into it.
    const revision = typeof head.stdout === "string"
      ? /^\r?\n([0-9a-f]{40})\r?\n?$/.exec(head.stdout)?.[1] : null;
    if (head.status !== 0 || head.error || !revision) {
      return { revision: null, state: "unavailable" };
    }
    const state = git("status", "--porcelain=v1", "--untracked-files=normal");
    if (state.status !== 0 || state.error || typeof state.stdout !== "string") {
      return { revision, state: "unverified" };
    }
    return { revision, state: state.stdout.trim() ? "local-changes" : "clean" };
  } catch {
    return { revision: null, state: "unavailable" };
  }
}

export function formatPilotSourceReceipt({ revision, state }) {
  const labels = {
    clean: "clean checkout",
    "local-changes": "local changes; not an exact revision",
    unverified: "checkout state not verified",
    unavailable: "Git source unavailable",
  };
  return `PENCHANT pilot source: ${revision ?? "unknown"} (${labels[state]}) | Staging | Expo Go LAN`;
}

export function pilotLaunchSourceMarker({ revision, state }) {
  if (typeof revision !== "string" || revision.length !== 40 || !/^[0-9a-f]{40}$/.test(revision)) return undefined;
  if (state !== "clean" && state !== "local-changes") return undefined;
  return (state === "clean" ? "clean:" : "edited:") + revision.slice(0, 12);
}

function isStagingClientKey(key) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every((part) => /^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const { role, ref: keyRef } = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return role === "anon" && keyRef === ref;
  } catch {
    return false;
  }
}

export function pilotEnvironment(env, { tryPhotoBarcode = false } = {}) {
  if (env.EXPO_PUBLIC_SUPABASE_URL && ![stagingUrl, stagingUrl + "/"].includes(env.EXPO_PUBLIC_SUPABASE_URL)) {
    throw Error("Clear the non-staging Supabase URL before starting the iPhone pilot.");
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY || env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
    throw Error("Clear the server-only Supabase key before starting this client.");
  }
  const key = env.PENCHANT_STAGING_PUBLIC_KEY;
  if (!isStagingClientKey(key)) throw Error("Set PENCHANT_STAGING_PUBLIC_KEY to the publishable key copied from PENCHANT Staging.");
  const out = Object.fromEntries(Object.entries(env).filter(([name]) =>
    !name.startsWith("EXPO_PUBLIC_") && !name.startsWith("PENCHANT_STAGING_") &&
    !name.startsWith("PENCHANT_IOS_BETA_") && name !== "EAS_BUILD_PROFILE"
  ));
  return {
    ...out,
    EXPO_NO_DOTENV: "1",
    EXPO_PUBLIC_SUPABASE_URL: stagingUrl,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: key,
    EXPO_PUBLIC_PENCHANT_TAGGED_COMPOSER: "1",
    ...(tryPhotoBarcode ? { EXPO_PUBLIC_PENCHANT_LOCAL_RETAIL_BARCODE: "1" } : {}),
  };
}

export function pilotLaunchOptions(args) {
  const fail = () => Error("Usage: npm run pilot:iphone [-- [--check] [--try-photo-barcode] [--expect-revision FULL_GIT_SHA]]");
  const seen = new Set();
  let expectedRevision;
  for (let index = 0; index < args.length; index++) {
    const option = args[index];
    if (seen.has(option) || !["--check", "--try-photo-barcode", "--expect-revision"].includes(option)) throw fail();
    seen.add(option);
    if (option === "--expect-revision") {
      expectedRevision = args[++index];
      if (typeof expectedRevision !== "string" || !/^[a-f0-9]{40}$/.test(expectedRevision)) throw fail();
    }
  }
  return { check: seen.has("--check"), tryPhotoBarcode: seen.has("--try-photo-barcode"),
    ...(expectedRevision === undefined ? {} : { expectedRevision }) };
}

export function assertPilotRevision(source, expectedRevision) {
  if (expectedRevision === undefined) return;
  if (source.state !== "clean") throw Error("The iPhone retest needs a verified clean checkout. No server started.");
  if (source.revision !== expectedRevision) throw Error("The checkout is not the selected iPhone retest revision. No server started.");
}

async function start(args, env) {
  const options = pilotLaunchOptions(args);
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  // Reject a known mismatch before asking for Expo or the staging key.
  const exactSource = options.expectedRevision === undefined ? undefined : readPilotSource(cwd, env);
  if (exactSource) assertPilotRevision(exactSource, options.expectedRevision);

  const expoDirectory = new URL("../node_modules/expo/", import.meta.url);
  let installed;
  try { installed = JSON.parse(readFileSync(new URL("package.json", expoDirectory), "utf8")); }
  catch { throw Error("Run npm ci from the SDK 58 candidate checkout first."); }
  if (!/^58\./.test(installed.version ?? "")) throw Error("This pilot requires the SDK 58 candidate and matching Expo Go.");

  const childEnv = pilotEnvironment(env, options);
  // This identifies the local source only, not a launched server, phone,
  // resolved network address, or completed test.
  const source = readPilotSource(cwd, env);
  assertPilotRevision(source, options.expectedRevision);
  console.log(formatPilotSourceReceipt(source));
  if (options.tryPhotoBarcode) console.log("Optional iPhone photo-barcode check requested for this run only. This is not a device test result.");
  if (options.check) {
    console.log("Local config checks passed. Photo preview, photo replacement, and deletion flags are off. No server started. Expo sign-in, network reachability, and staging credentials were not verified.");
    return 0;
  }
  const launchMarker = pilotLaunchSourceMarker(source);
  if (launchMarker) childEnv.EXPO_PUBLIC_PENCHANT_PILOT_LAUNCH_SOURCE = launchMarker;
  return await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("bin/cli", expoDirectory)), "start", "--go", "--lan"], {
      cwd, env: childEnv, stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal === "SIGINT" ? 130 : 1)));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { process.exitCode = await start(process.argv.slice(2), process.env); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
