import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const STAGING_REF = "vmyxehlsuxkgfebbbzmv";
export const FUNCTION_NAME = "private-fixture-photo";
const SOURCE = "supabase/functions/" + FUNCTION_NAME + "/";
const sourceFiles = {
  [SOURCE + "handler.mjs"]: "1100a0d58354787cad1d6f442b1f9e60edbc5e1c79d873cbac229d67cbc7f887",
  [SOURCE + "index.ts"]: "d55f199551a1128d3f529b3031f64cb69a4b05de229134558b79a9d5cf9d32e4",
};
const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const remote = "--remote=" + STAGING_REF;
const packageName = "supabase@3.7.0";
const inventory = ["functions", "list", remote, "--output-format", "text"];

export function chooseMode(args) {
  if (!args.length || (args.length === 1 && args[0] === "--plan")) return "plan";
  if (args.length === 1 && args[0] === "--check") return "check";
  if (args.length === 2 && args[0] === "--deploy-staging" && args[1] === STAGING_REF) return "deploy";
  throw new Error("Only plan, check, or an explicit deployment to the designated staging project is allowed.");
}

export function verifiedBundle(root) {
  return Object.entries(sourceFiles).map(([path, digest]) => {
    const contents = readFileSync(join(root, path), "utf8").replace(/\r\n/g, "\n");
    if (createHash("sha256").update(contents).digest("hex") !== digest) {
      throw new Error("Reviewed gateway source does not match: " + path);
    }
    return { path, contents };
  });
}

function launchCli(args, cwd) {
  // The only arguments passed here are literals from this module. Put the
  // work directory in the process options, never in a Windows shell string.
  const npxArgs = ["--yes", "--package", packageName, "--", "supabase", ...args];
  const options = { cwd, encoding: "utf8", windowsHide: true, timeout: 120_000, maxBuffer: 1_048_576 };
  return process.platform === "win32"
    ? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "npx.cmd " + npxArgs.join(" ")], options)
    : spawnSync("npx", npxArgs, options);
}

export function execute(args, { root = repositoryRoot, run = launchCli, say = console.log } = {}) {
  const mode = chooseMode(args);
  const files = verifiedBundle(root);
  if (mode === "plan") {
    say("Plan only: two verified files, one function, PENCHANT Staging. No network or deployment.");
    return;
  }
  // Never share a workspace with another Supabase project, .env, or function.
  const cwd = mkdtempSync(join(tmpdir(), "penchant-private-photo-"));
  try {
    for (const { path, contents } of files) {
      mkdirSync(dirname(join(cwd, path)), { recursive: true });
      writeFileSync(join(cwd, path), contents, { flag: "wx" });
    }
    const before = run(inventory, cwd);
    if (before.status !== 0) throw new Error("Could not verify CLI access to PENCHANT Staging; no deployment attempted.");
    if (mode === "check") {
      say("CLI can read the designated staging function inventory. Nothing was deployed.");
      return;
    }
    if (run(["init"], cwd).status !== 0) throw new Error("Could not initialize the isolated local bundle; no deployment attempted.");
    const result = run(["functions", "deploy", FUNCTION_NAME, remote, "--use-api", "--yes"], cwd);
    if (result.status !== 0) {
      throw new Error("Deployment was not confirmed. Check the staging function inventory before attempting another deployment.");
    }
    const after = run(inventory, cwd);
    if (after.status !== 0 || !/(^|[|\s])private-fixture-photo($|[|\s])/.test(after.stdout ?? "")) {
      throw new Error("Deployment returned success, but the handler could not be verified in the staging inventory. Do not enable it.");
    }
    say("Staging function registered. The off switch was not changed; complete the live authorization tests before enabling it.");
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    execute(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
