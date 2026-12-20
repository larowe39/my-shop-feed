import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assessPhoneCheckout, observePhoneCheckout, phonePilotPins } from "./verify-phone-qr-checkout.mjs";

test("each lane needs its exact clean checkout and installed Expo 58", () => {
  const valid = { head: phonePilotPins.demo, clean: true, expoMajor: 58 };
  assert.equal(assessPhoneCheckout(valid).readyForLocalConfigCheck, true);
  assert.equal(assessPhoneCheckout(valid, "buyer").checks.revision, "different-checkout");
  assert.equal(assessPhoneCheckout({ ...valid, clean: false }).readyForLocalConfigCheck, false);
  assert.equal(assessPhoneCheckout({ ...valid, expoMajor: 59 }).checks.expoSdk, "different-sdk");
  assert.equal(assessPhoneCheckout({ ...valid, expoMajor: null }).readyForLocalConfigCheck, false);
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
  assert.deepEqual(observePhoneCheckout(sub, { ...process.env, GIT_DIR: join(home, "not-the-checkout") }),
    { head, clean: true, expoMajor: 58 });
  await writeFile(join(root, "PRIVATE-NAME-X7"), "local artifact");
  assert.deepEqual(observePhoneCheckout(root), { head, clean: false, expoMajor: 58 });
  const cli = fileURLToPath(new URL("./verify-phone-qr-checkout.mjs", import.meta.url));
  const result = spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE-NAME-X7|penchant-qr-check/);
  assert.deepEqual(observePhoneCheckout(home), { head: null, clean: null, expoMajor: null });
});
