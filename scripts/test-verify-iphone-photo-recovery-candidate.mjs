import assert from "node:assert/strict";
import { test } from "node:test";
import { selectChecks } from "./pilot-regressions.mjs";
import { photoRecoveryCandidateSuites, photoRecoveryEvidenceOptions, verifyPhotoRecoveryCandidate } from "./verify-iphone-photo-recovery-candidate.mjs";

const selected = "a".repeat(40);
const clean = () => ({ revision: selected, state: "clean" });
const logs = () => {
  const output = { errors: [], lines: [] };
  output.error = (value) => output.errors.push(value);
  output.log = (value) => output.lines.push(value);
  return output;
};

test("a clean exact revision plans the creator recovery route without making a receipt", () => {
  const output = logs();
  const code = verifyPhotoRecoveryCandidate(["--expect-revision", selected, "--plan"], {
    getSource: clean, output, run: (args) => {
      assert.deepEqual(selectChecks(args), {
        names: [...photoRecoveryCandidateSuites], plan: true, list: false, keepGoing: true,
      });
      assert.equal(photoRecoveryCandidateSuites.length, 9);
      assert.ok(photoRecoveryCandidateSuites.includes("studioRetainsDifferentCaptionBackup"));
      return 0;
    },
  });
  assert.equal(code, 0);
  assert.deepEqual(output.lines, []);
});

test("a run binds its evidence to the approved checkout and never claims a device pass", () => {
  const output = logs();
  const code = verifyPhotoRecoveryCandidate(["--expect-revision", selected, "--evidence", "/synthetic/run.ndjson"], {
    getSource: clean, output, run: (args) => {
      const proof = selectChecks(args);
      assert.equal(proof.sourceSha, selected);
      assert.equal(proof.evidencePath, "/synthetic/run.ndjson");
      assert.equal(proof.plan, false);
      return 0;
    },
  });
  assert.equal(code, 0);
  assert.match(output.lines.join("\n"), /does not verify.*physical iPhone/);
});

test("dirty, missing, and wrong sources never reach the browser runner", () => {
  for (const getSource of [
    () => ({ revision: selected, state: "local-changes" }),
    () => ({ revision: null, state: "unavailable" }),
    () => ({ revision: "b".repeat(40), state: "clean" }),
  ]) {
    const output = logs();
    assert.equal(verifyPhotoRecoveryCandidate(["--expect-revision", selected, "--plan"], {
      getSource, output, run: () => assert.fail("must not start"),
    }), 1);
    assert.deepEqual(output.lines, []);
    assert.equal(output.errors.length, 1);
  }
});

test("a failed suite result is preserved without a passed notice", () => {
  const output = logs();
  assert.equal(verifyPhotoRecoveryCandidate(["--expect-revision", selected, "--evidence", "synthetic.ndjson"], {
    getSource: clean, output, run: () => 2,
  }), 2);
  assert.deepEqual(output.lines, []);
});

test("the runner needs a full revision and either planning or an evidence destination", () => {
  for (const args of [
    [], ["--plan"], ["--expect-revision", "a".repeat(12), "--plan"],
    ["--expect-revision", selected], ["--expect-revision", selected, "--evidence", "--plan.ndjson"],
    ["--expect-revision", selected, "--evidence", "fixture.csv"],
    ["--expect-revision", selected, "--plan", "extra"],
  ]) assert.throws(() => photoRecoveryEvidenceOptions(args), /^Error: Usage:/);
});
