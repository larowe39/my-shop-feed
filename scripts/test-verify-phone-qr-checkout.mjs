import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assessPhoneCheckout, observePhoneCheckout, phonePilotPins } from "./verify-phone-qr-checkout.mjs";

test("each lane needs its exact clean checkout and the pinned Expo dependency", () => {
  const valid = { head: phonePilotPins.demo, clean: true, expoVersion: "58.1.4", nodeVersion: "24.24.0" };
  assert.equal(assessPhoneCheckout(valid).readyForLocalConfigCheck, true);
  assert.equal(assessPhoneCheckout(valid, "buyer").checks.revision, "different-checkout");
  assert.equal(assessPhoneCheckout({ ...valid, clean: false }).readyForLocalConfigCheck, false);
  assert.equal(assessPhoneCheckout({ ...valid, expoVersion: "59.0.0" }).checks.expoSdk, "different-sdk");
  assert.equal(assessPhoneCheckout({ ...valid, expoVersion: null }).readyForLocalConfigCheck, false);
  assert.throws(() => assessPhoneCheckout(valid, "__proto__"), /Select demo or buyer/);
});

test("a detached checkout, subfolder, and inherited Git override are checked independently", async t => {
  const home = await mkdtemp(join(tmpdir(), "penchant-qr-check-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const root = join(home, "project");
  await mkdir(root);
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8", env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))),
      GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    }});
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git("init");
  await writeFile(join(root, "marker"), "fixture\n");
  await writeFile(join(root, ".gitignore"), "node_modules/\n");
  git("add", "marker", ".gitignore");
  git("-c", "commit.gpgsign=false", "commit", "-m", "Test fixture");
  git("checkout", "--detach");
  const head = git("rev-parse", "HEAD");
  const sub = join(root, "node_modules", "expo");
  await mkdir(sub, { recursive: true });
  await writeFile(join(sub, "package.json"), JSON.stringify({ version: "58.1.4" }));
  assert.deepEqual(observePhoneCheckout(sub, { ...process.env, GIT_DIR: join(home, "not-the-checkout") }, "24.24.0"),
    { head, clean: true, expoVersion: "58.1.4", nodeVersion: "24.24.0" });
  await writeFile(join(root, "PRIVATE-NAME-X7"), "local artifact");
  assert.deepEqual(observePhoneCheckout(root, process.env, "24.24.0"), { head, clean: false, expoVersion: "58.1.4", nodeVersion: "24.24.0" });
  const cli = fileURLToPath(new URL("./verify-phone-qr-checkout.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE-NAME-X7|penchant-qr-check/);
  assert.deepEqual(observePhoneCheckout(home, process.env, "24.24.0"), { head: null, clean: null, expoVersion: null, nodeVersion: "24.24.0" });
});

test("matching the major alone cannot replace the pinned dependency or supported runtime", () => {
  const valid = { head: phonePilotPins.demo, clean: true, expoVersion: "58.1.4" };
  for (const nodeVersion of ["22.13.0", "24.3.0", "26.0.0", "27.0.0", "24.24.0"]) {
    assert.equal(assessPhoneCheckout({ ...valid, nodeVersion }).readyForLocalConfigCheck, true);
  }
  for (const nodeVersion of ["22.12.9", "23.24.0", "24.2.9", "25.0.0"]) {
    const result = assessPhoneCheckout({ ...valid, nodeVersion });
    assert.equal(result.checks.nodeRuntime, "unsupported");
    assert.equal(result.readyForLocalConfigCheck, false);
  }
  for (const nodeVersion of [null, "", "24", "24.24.0-private-build"]) {
    assert.equal(assessPhoneCheckout({ ...valid, nodeVersion }).checks.nodeRuntime, "not-verified");
  }
  const different = assessPhoneCheckout({ ...valid, nodeVersion: "24.24.0", expoVersion: "58.0.0" });
  assert.equal(different.checks.expoSdk, "different-locked-version");
  assert.equal(different.readyForLocalConfigCheck, false);
});
