import assert from "node:assert/strict";
import { test } from "node:test";
import { photoCanBeShared, publicPostShareHref, startGuestPostShareCheck, verifyGuestPostShare } from "../lib/sharePublicPost.ts";

const id = "aaaaaaaa-0000-4000-8000-000000000001";
const owner = "aaaaaaaa-0000-4000-8000-000000000002";
const backend = "https://database.example.invalid";
const shareOrigin = "https://share.example.invalid";
const approved = { status: "approved", is_hidden: false, is_blurred: false };
const publicImage = backend + "/storage/v1/object/public/product-images/" + owner + "/image.png";
const post = { id, user_id: owner, image_url: publicImage, moderation: approved };

test("a post share uses only the configured HTTPS origin and UUID", () => {
  assert.equal(publicPostShareHref(shareOrigin, id), shareOrigin + "/" + id);
  assert.equal(publicPostShareHref(shareOrigin, "../escaped"), null);
  for (const value of [undefined, "http://example.invalid", "https://localhost", "https://127.0.0.1",
    "https://example.invalid/a", "https://user@example.invalid", "https://example.invalid/?debug=1",
    "https://example.invalid/#x", "https://example.invalid:9321"]) {
    assert.equal(publicPostShareHref(value, id), null, value);
  }
});

test("only a public owned photo with explicit approval is eligible", () => {
  assert.equal(photoCanBeShared(post, backend), true);
  assert.equal(photoCanBeShared({ ...post, image_url: owner + "/legacy.jpeg" }, backend), true);
  for (const image_url of [null, "https://foreign.example.invalid/file.png", publicImage + "?token=private",
    publicImage.replace("/public/", "/sign/"), "private-stage://item", owner + "/../file.png"]) {
    assert.equal(photoCanBeShared({ ...post, image_url }, backend), false);
  }
  for (const moderation of [null, { ...approved, status: "pending" }, { ...approved, is_hidden: true },
    { ...approved, is_blurred: true }, { status: "approved" }]) {
    assert.equal(photoCanBeShared({ ...post, moderation }, backend), false);
  }
});

test("a fresh public-catalog proof does not use the viewer session and fails closed", async () => {
  const guestRow = { id, user_id: owner, image_url: publicImage, product_moderation: [approved] };
  const ok = async (url, options) => {
    assert.equal(new URL(url).pathname, "/rest/v1/products");
    assert.equal(new URL(url).searchParams.get("id"), "eq." + id);
    assert.deepEqual(options.headers, { apikey: "public-fixture-key", Authorization: "Bearer public-fixture-key" });
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return Response.json([guestRow]);
  };
  assert.equal(await verifyGuestPostShare(backend, "public-fixture-key", id, ok), true);
  for (const result of [[], [{ ...guestRow, id: owner }], [{ ...guestRow, product_moderation: null }], [guestRow, guestRow]]) {
    assert.equal(await verifyGuestPostShare(backend, "public-fixture-key", id, async () => Response.json(result)), false);
  }
  assert.equal(await verifyGuestPostShare(backend, "public-fixture-key", id,
    async () => Response.json({ error: "Denied" }, { status: 403 })), false);
});

test("checking a public link times out even if a fetch ignores abort; late success cannot supply a link", async () => {
  let finishFetch, requestSignal;
  const pending = startGuestPostShareCheck(backend, "public-fixture-key", id, {
    timeoutMs: 5, fetcher: async (_url, init) => {
      requestSignal = init.signal;
      return new Promise((resolve) => { finishFetch = resolve; });
    },
  });
  assert.equal(await pending.result, "timed_out");
  assert.equal(requestSignal.aborted, true);
  finishFetch(Response.json([{ id, user_id: owner, image_url: publicImage, product_moderation: [approved] }]));
  assert.equal(await pending.result, "timed_out");
});

test("leaving a public photo clears an unfinished check without disclosing its link", async () => {
  let signal;
  const pending = startGuestPostShareCheck(backend, "public-fixture-key", id, { fetcher: async (_url, opts) => {
    signal = opts.signal;
    return new Promise(() => {});
  } });
  pending.cancel();
  assert.equal(await pending.result, "cancelled");
  assert.equal(signal.aborted, true);
  const noAccess = startGuestPostShareCheck(backend, "public-fixture-key", id, { fetcher: async () => Response.json([]) });
  assert.equal(await noAccess.result, "not_public");
});

test("a response with a stalled body cannot override a different successful recheck", async () => {
  let finishBody;
  const guestRow = { id, user_id: owner, image_url: publicImage, product_moderation: [approved] };
  const stalled = startGuestPostShareCheck(backend, "public-fixture-key", id, {
    timeoutMs: 5, fetcher: async () => ({ ok: true, json: () => new Promise((resolve) => { finishBody = resolve; }) }),
  });
  assert.equal(await stalled.result, "timed_out");
  const fresh = startGuestPostShareCheck(backend, "public-fixture-key", id,
    { fetcher: async () => Response.json([guestRow]) });
  assert.equal(await fresh.result, "ready");
  finishBody([guestRow]);
  assert.equal(await stalled.result, "timed_out");
});
