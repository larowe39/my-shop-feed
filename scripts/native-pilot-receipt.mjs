import { execFileSync } from "node:child_process";
import { realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const gitObject = /^[a-f0-9]{40}$/;
const filePath = (value) => typeof value === "string" && !value.includes("\\") && !value.includes(":") &&
  !/[\u0000-\u001f]/.test(value) && value.split("/").every((part) => part && part !== "." && part !== "..");

export function readNativePilotIdentity(root, requestedRevision, paths) {
  if (!gitObject.test(requestedRevision) || !paths.length || paths.some((path) => !filePath(path)) ||
    new Set(paths).size !== paths.length) throw new Error("An exact revision and unique repository-relative sources are required.");
  const git = (args) => {
    try {
      return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      throw new Error("Couldn’t verify the Git identity for this native export.");
    }
  };
  const [sourceSha, sourceTree] = git(["rev-parse", "HEAD", "HEAD^{tree}"]).trim().split("\n");
  if (sourceSha !== requestedRevision || !gitObject.test(sourceTree) ||
      git(["status", "--porcelain", "--untracked-files=all"]).trim()) {
    throw new Error("Native receipt needs the exact requested revision in a clean checkout.");
  }
  for (const path of paths) {
    const tracked = git(["--literal-pathspecs", "ls-files", "--stage", "--", path]).trim();
    if (!/^100(?:644|755) [a-f0-9]{40} 0\t[^\n]+$/.test(tracked)) {
      throw new Error("Native receipt sources must be tracked regular files.");
    }
  }
  return { sourceSha, sourceTree };
}

export function nativePilotReceipt({ before, after, paths, verified, fixtures = {}, completedAt = new Date().toISOString() }) {
  if (!before || !after || !gitObject.test(before.sourceSha) || !gitObject.test(before.sourceTree) ||
      before.sourceSha !== after.sourceSha || before.sourceTree !== after.sourceTree ||
      !Array.isArray(paths) || !Array.isArray(verified) || !paths.length || paths.some((p) => !filePath(p)) || new Set(paths).size !== paths.length ||
      [...paths].sort().join("\n") !== [...verified].sort().join("\n")) {
    throw new Error("Native receipt needs both verified bundles and the same source identity.");
  }
  return {
    schema: "penchant-offline-native-receipt-v1",
    scope: "offline native source-map verification only",
    sourceSha: before.sourceSha,
    sourceTree: before.sourceTree,
    completedAt,
    platforms: ["ios", "android"],
    matchedSources: [...paths].sort(),
    fixtures: {
      caption: fixtures.captionFixture === true,
      taggedComposer: fixtures.taggedComposerFixture === true || fixtures.retailBarcodeFixture === true || fixtures.photoGesturesFixture === true,
      retailBarcode: fixtures.retailBarcodeFixture === true,
      ...(fixtures.photoGesturesFixture === true ? { photoGestures: true } : {}),
    },
    physicalDeviceTested: false,
    hostedServicesTested: false,
  };
}

export async function nativeReceiptDestination(root, output) {
  const base = await realpath(root);
  const absolute = resolve(output);
  const parent = await realpath(dirname(absolute)).catch(() => { throw Error("The native receipt needs an existing output directory."); });
  const dest = join(parent, basename(absolute));
  const rel = relative(base, dest);
  if (!basename(dest).endsWith(".json") || !(rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel))) {
    throw new Error("Write native receipts as JSON outside the repository checkout.");
  }
  return dest;
}

export async function writeNativePilotReceipt(destination, receipt) {
  // A receipt must not overwrite another verified run or follow an existing
  // file/symlink at the output name. No checkout paths or env values are saved.
  try { await writeFile(destination, JSON.stringify(receipt, null, 2) + "\n", { flag: "wx" }); }
  catch { throw new Error("Couldn’t write a new native receipt. Use an unused output filename."); }
}
