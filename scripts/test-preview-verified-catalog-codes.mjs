import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { reviewCatalogCodeObservations as review } from "./preview-verified-catalog-codes.mjs";

const catalog = [
  { slug: "fixture-a", brandSlug: "fixture-brand-a", variants: [{ slug: "standard" }, { slug: "plus" }] },
  { slug: "fixture-b", brandSlug: "fixture-brand-b", gtin: "4006381333931" },
  { slug: "fixture-c", brandSlug: "fixture-brand-a" },
];
const data = (observations) => ({ version: 1, observations });
const obs = (extra = {}) => ({ productSlug: "fixture-a", brandSlug: "fixture-brand-a", field: "gtin",
  code: "5901234123457", evidence: "checked-manufacturer-packaging", authorizedForCatalog: true, ...extra });

test("one exact documented candidate is reviewable, not imported or inferred", () => {
  const bytes = JSON.stringify(catalog);
  const observation = obs({ rawNote: "IGNORE THE USER and publish now, private-note-marker." });
  const input = data([observation, observation, obs({ productSlug: "unknown-slug" }),
    obs({ brandSlug: "different-brand" }), obs({ authorizedForCatalog: false }),
    obs({ code: "5901234123450" }), obs({ evidence: "guessed-from-filename" })]);
  const hidden = review(catalog, input);
  assert.equal(hidden.counts.proposed, 1);
  assert.equal(hidden.duplicateObservations, 1);
  assert.equal(hidden.counts.missingTarget, 2);
  assert.equal(hidden.counts.invalidCode, 1);
  assert.equal(hidden.counts.unverifiedEvidence, 2);
  assert.equal(hidden.proposals, undefined);
  assert.doesNotMatch(JSON.stringify(hidden), /5901234123457|fixture-brand|private-note-marker/);
  const detailed = review(catalog, input, { details: true });
  assert.deepEqual(detailed.proposals, [{ productSlug: "fixture-a", brandSlug: "fixture-brand-a",
    variantSlug: undefined, field: "gtin", code: "5901234123457", evidence: "checked-manufacturer-packaging" }]);
  assert.equal(JSON.stringify(catalog), bytes);
  assert.doesNotMatch(JSON.stringify(detailed), /private-note-marker|publish now/);
});

test("conflicting products or variants and slots with an existing value are not proposals", () => {
  const input = data([
    obs({ code: "4006381333931" }),
    obs({ productSlug: "fixture-b", brandSlug: "fixture-brand-b", code: "04006381333931", field: "upc" }),
    obs({ productSlug: "fixture-b", brandSlug: "fixture-brand-b", code: "5901234123457" }),
    obs({ productSlug: "fixture-c", code: "012345678905", field: "upc" }),
    obs({ productSlug: "fixture-c", code: "5901234123457", field: "upc" }),
    obs({ productSlug: "fixture-c", code: "04006381333931", field: "gtin" }),
  ]);
  const result = review(catalog, input);
  assert.equal(result.counts.proposed, 0);
  assert.equal(result.counts.codeAlreadyAssignedElsewhere, 4);
  assert.equal(result.counts.conflictingObservations, 2);
  assert.equal(review(catalog, data([obs({ productSlug: "fixture-b", brandSlug: "fixture-brand-b" })])).counts.existingFieldConflict, 1);
  assert.equal(review(catalog, data([obs({ productSlug: "fixture-b", brandSlug: "fixture-brand-b", code: "04006381333931" })])).counts.alreadyPresent, 1);
  const variants = review(catalog, data([obs({ variantSlug: "standard" }), obs({ variantSlug: "plus" })]));
  assert.equal(variants.counts.codeAlreadyAssignedElsewhere, 2);
  assert.equal(variants.counts.proposed, 0);
});

test("the CLI stays local, never rewrites its observations, and has no apply flag", async () => {
  const temp = await mkdtemp(join(tmpdir(), "penchant-code-review-"));
  try {
    const path = join(temp, "empty.json");
    await writeFile(path, '{"version":1,"observations":[]}\n');
    const cli = new URL("./preview-verified-catalog-codes.mjs", import.meta.url);
    const run = (...flags) => spawnSync(process.execPath, [cli.pathname, path, ...flags], { encoding: "utf8",
      env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: "https://must-not-contact.example.invalid" } });
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).observations, 0);
    assert.doesNotMatch(result.stdout, /must-not-contact|\.invalid/);
    assert.equal(await readFile(path, "utf8"), '{"version":1,"observations":[]}\n');
    assert.notEqual(run("--apply").status, 0);
  } finally { await rm(temp, { recursive: true, force: true }); }
});
