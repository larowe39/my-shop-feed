import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { auditPhotoBarcodeCoverage } from "./audit-photo-barcode-coverage.mjs";

const p = (slug, brandSlug, attributes = {}) => ({ slug, brandSlug, category: "electronics", ...attributes });
const fixture = [
  p("unit-a", "brand-a", { upc: "012345678905", variants: [{ gtin: "00012345678905" }] }),
  p("unit-b", "brand-b", { gtin: "0012345678905" }),
  p("unit-c", "brand-a", { variants: [{ gtin: "4006381333931" }] }),
  p("unit-d", "brand-c", { gtin: "5901234123457", variants: [{ gtin: "5901234123457" }] }),
  p("unit-e", "brand-a", { upc: "0 12345 67890 5", variants: [{ gtin: "96385074" }] }),
  p("unit-f", "brand-a", { gtin: "4006381333930", variants: [{ gtin: "0012345678905" }] }),
  p("unit-g", "brand-a"),
];

test("coverage distinguishes direct codes, variants, collisions, and unsupported formats", () => {
  const r = auditPhotoBarcodeCoverage(fixture);
  assert.equal(r.brands, 3);
  assert.equal(r.products, 7);
  assert.equal(r.directCodeProducts, 3);
  assert.equal(r.variantOnlyProducts, 2);
  assert.equal(r.noSupportedCodes, 2);
  assert.equal(r.globallySuggestible, 1);
  assert.equal(r.suggestibleWithinBrand, 3);
  assert.equal(r.invalidOrNonCanonicalFields, 2);
  assert.equal(r.unsupportedLabelFields, 1);
  assert.equal(r.directCodesWithMultipleProducts, 1);
  assert.equal(r.brandScopedCodesWithMultipleProducts, 1);
  assert.equal(r.codesSharedByMoreThanOneBrand, 1);
  assert.equal(r.byCategory[0].products, 7);
  assert.doesNotMatch(JSON.stringify(r), /012345678905|brand-[abc]|unit-[a-g]/);
});

test("invalid or duplicate entities never produce a partial coverage report", () => {
  assert.throws(() => auditPhotoBarcodeCoverage([fixture[0], fixture[0]]), /duplicate product/);
  assert.throws(() => auditPhotoBarcodeCoverage([p("ok", "invalid identifier")]), /invalid/);
});

test("CLI counts only the checked-in catalog even if a project URL is in the environment", () => {
  const path = new URL("./audit-photo-barcode-coverage.mjs", import.meta.url);
  const run = spawnSync(process.execPath, [path.pathname], {
    env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: "https://must-not-contact.example.invalid" }, encoding: "utf8",
  });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  assert.ok(result.products > 0);
  assert.equal(result.directCodeProducts + result.variantOnlyProducts + result.noSupportedCodes, result.products);
  assert.ok(result.byCategory.length > 1);
  assert.match(result.scope, /not the hosted catalog/);
  assert.doesNotMatch(run.stdout, /must-not-contact|https?:\/\//);
  const wrong = spawnSync(process.execPath, [path.pathname, "--staging"], { encoding: "utf8" });
  assert.notEqual(wrong.status, 0);
  assert.equal(wrong.stdout, "");
});
