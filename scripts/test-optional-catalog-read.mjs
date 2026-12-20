import { test } from "node:test";
import assert from "node:assert/strict";
import { optionalCatalogRead } from "../lib/optionalCatalogRead.ts";

test("a stalled optional query cannot hold or discard a healthy peer", async () => {
  let signal, late;
  const [models, aliases] = await Promise.all([
    optionalCatalogRead((input) => {
      signal = input;
      return new Promise((resolve) => { late = resolve; });
    }, 5),
    optionalCatalogRead(async () => ["Fixture Alias"], 100),
  ]);
  assert.equal(models, null);
  assert.deepEqual(aliases, ["Fixture Alias"]);
  assert.equal(signal.aborted, true);
  late(["no longer current"]);
});

test("a rejected enrichment returns no terms and a new read checks independently", async () => {
  assert.equal(await optionalCatalogRead(async () => { throw Error("local fixture failure"); }), null);
  const displayed = await optionalCatalogRead(async (signal) => {
    assert.equal(signal.aborted, false);
    return ["Fresh Model"];
  });
  assert.deepEqual(displayed, ["Fresh Model"]);
});
