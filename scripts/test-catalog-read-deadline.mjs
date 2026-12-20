import { test } from "node:test";
import assert from "node:assert/strict";
import { CatalogReadDeadlineError, catalogReadWithDeadline } from "../lib/catalogReadDeadline.ts";

test("the primary deadline rejects distinctly and aborts even an uncooperative read", async () => {
  let seenSignal;
  let respond;
  await assert.rejects(catalogReadWithDeadline((signal) => {
    seenSignal = signal;
    return new Promise((resolve) => { respond = resolve; });
  }, 5), (error) => error instanceof CatalogReadDeadlineError && error.code === "CATALOG_READ_TIMEOUT");
  assert.equal(seenSignal.aborted, true);
  respond({ data: [], error: null });
  assert.deepEqual(await catalogReadWithDeadline(async (signal) => {
    assert.equal(signal.aborted, false);
    return { data: [{ id: "fresh-photo" }], error: null };
  }, 100), { data: [{ id: "fresh-photo" }], error: null });
});

test("an actual database failure is not replaced by a timeout or an empty result", async () => {
  const missing = { data: null, error: { code: "42703", message: "column products.caption does not exist" } };
  assert.strictEqual(await catalogReadWithDeadline(async () => missing, 25), missing);
  const rejected = Object.assign(new Error("Catalog read denied"), { code: "42501" });
  await assert.rejects(catalogReadWithDeadline(async () => { throw rejected; }, 25), (error) => error === rejected);
});

test("switching owners retires a pending read without waiting for its deadline", async () => {
  const owner = new AbortController();
  let settle, signal;
  const hold = catalogReadWithDeadline((child) => {
    signal = child;
    return new Promise((resolve) => { settle = resolve; });
  }, 10000, owner.signal);
  await Promise.resolve();
  owner.abort();
  await assert.rejects(hold, /read was canceled/);
  assert.equal(signal.aborted, true);
  settle({ data: [], error: null });
  let invoked = false;
  await assert.rejects(catalogReadWithDeadline(async () => { invoked = true; }, 10000, owner.signal), /read was canceled/);
  assert.equal(invoked, false);
});

test("an owner change after success cannot abort the completed read", async () => {
  const owner = new AbortController();
  let signal;
  assert.equal(await catalogReadWithDeadline(async (child) => {
    signal = child;
    return "verified";
  }, 5000, owner.signal), "verified");
  owner.abort();
  assert.equal(signal.aborted, false);
});
