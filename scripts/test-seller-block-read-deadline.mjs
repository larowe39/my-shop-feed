import assert from "node:assert/strict";
import { test } from "node:test";
import { readSellerBlockSnapshot, SELLER_BLOCK_PAGE_SIZE } from "../lib/sellerBlocksRead.ts";

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

test("continues sorted pages and publishes only a complete block snapshot", async () => {
  const first = Array.from({ length: SELLER_BLOCK_PAGE_SIZE }, (_, i) => id(i + 1));
  const afters = [];
  const result = await readSellerBlockSnapshot((after) => {
    afters.push(after);
    return Promise.resolve(after ? [id(201)] : first);
  }, new AbortController().signal);
  assert.deepEqual(afters, [undefined, id(200)]);
  assert.equal(result.size, 201);
  assert.ok(result.has(id(201)));
});

test("a stalled final page never publishes earlier partial visibility and a later retry can succeed", async () => {
  const first = Array.from({ length: SELLER_BLOCK_PAGE_SIZE }, (_, i) => id(i + 1));
  let child;
  const owner = new AbortController();
  const result = await readSellerBlockSnapshot((after, signal) => {
    child = signal;
    return after ? new Promise(() => {}) : Promise.resolve(first);
  }, owner.signal, 20);
  assert.equal(result, null);
  assert.equal(child.aborted, true);
  assert.equal(owner.signal.aborted, false);
  const retry = await readSellerBlockSnapshot(() => Promise.resolve([id(250)]), owner.signal);
  assert.deepEqual([...retry], [id(250)]);
});

test("invalid, unordered or late account results never turn blocking into an empty successful check", async () => {
  const owner = new AbortController();
  let release;
  const oldReply = readSellerBlockSnapshot(() => new Promise((resolve) => { release = resolve; }), owner.signal);
  owner.abort();
  release([]);
  assert.equal(await oldReply, null);
  assert.equal(await readSellerBlockSnapshot(() => Promise.resolve([id(2), id(1)]), new AbortController().signal), null);
  assert.equal(await readSellerBlockSnapshot(() => Promise.resolve(["placeholder"]), new AbortController().signal), null);
});
