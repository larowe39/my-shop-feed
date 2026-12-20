import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveUploadCatalogDepartment as department } from "../lib/uploadCatalogDepartment.ts";

const electronics = { slug: "electronics", name: "Electronics" };
const home = { slug: "home", name: "Home" };
test("one recognized label or two agreeing labels can fill a department", () => {
  assert.equal(department({ slug: "taxon-042", name: "Electronics" }), "electronics");
  assert.equal(department({ slug: "electronics", name: "Miscellaneous" }), "electronics");
  assert.equal(department(electronics, home), "electronics");
});
test("conflicting labels never override the creator's category", () => {
  assert.equal(department({ slug: "electronics", name: "Home" }, electronics), null);
  assert.equal(department(undefined, { slug: "home", name: "Electronics" }), null);
});
test("a recognized family fills only when the direct labels are inconclusive", () => {
  assert.equal(department({ name: 5 }, home), "home");
  assert.equal(department(undefined, { slug: "taxon-042" }), null);
});
