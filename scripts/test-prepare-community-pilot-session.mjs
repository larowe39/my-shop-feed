import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { assessCommunityPilot, blankPilotSession } from "./check-community-pilot-readiness.mjs";
import { writeBlankPilotSession } from "./prepare-community-pilot-session.mjs";

const at = "2026-12-20T16:00:00Z";
const now = Date.parse(at);

test("blank pilot forms agree on exact scope and cannot pass a device or catalog check", () => {
  for (const lane of ["demo", "community"]) {
    const { evidence, catalog } = blankPilotSession({ lane, at });
    const result = assessCommunityPilot(evidence, { now, catalogObservations: catalog });
    assert.equal(result.mode, lane === "demo" ? "pinned-demo" : "optional-community-candidate");
    assert.ok(Object.values(evidence.device).every((value) => value === null));
    assert.equal(result.device.returningViewerWalkthrough, "not-yet-proven");
    assert.equal(result.device.firstView.status, "not-yet-proven");
    assert.equal(result.catalogEvidence.visibleApprovedPhotos, null);
    assert.equal(result.device.newAccountFivePhotoGate, "unverified");
    assert.equal(result.optionalCandidate.launchApproved, false);
    assert.deepEqual(catalog.listings, []);
  }
  assert.throws(() => blankPilotSession({ lane: "unsupported" }), /lane/);
  assert.throws(() => blankPilotSession({ at: "2026-02-31T00:00:00Z" }), /Invalid readiness evidence/);
});

test("the generator leaves earlier work alone and never follows a destination directory symlink", async t => {
  const root = await mkdtemp(join(tmpdir(), "penchant-session-template-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const session = join(root, "sample"), link = join(root, "redirect");
  await writeBlankPilotSession(session, { at });
  const read = (name) => readFile(join(session, name + ".json"), "utf8");
  const before = await read("readiness");
  assert.equal(JSON.parse(before).sourceSha, "c357c12a83f8b5cfe74bf35ebf41577035de3847");
  assert.deepEqual(JSON.parse(await read("catalog")).listings, []);
  if (process.platform !== "win32" && process.platform !== "darwin") {
    assert.equal((await stat(session)).mode & 0o077, 0);
    assert.equal((await stat(join(session, "readiness.json"))).mode & 0o077, 0);
  }
  await assert.rejects(writeBlankPilotSession(session, { at, lane: "community" }), { code: "EEXIST" });
  assert.equal(await read("readiness"), before);
  if (process.platform !== "win32") {
    await symlink(session, link, "dir");
    await assert.rejects(writeBlankPilotSession(link, { at }), { code: "EEXIST" });
    assert.equal(await read("readiness"), before);
  }
  const cli = fileURLToPath(new URL("./prepare-community-pilot-session.mjs", import.meta.url));
  const run = spawnSync(process.execPath, [cli, "--out", session], { encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, "");
  assert.doesNotMatch(run.stderr, new RegExp("sample|penchant-session-template"));
});
