import assert from "node:assert/strict";
import { test } from "node:test";
import { accountPostShareHref, photoCanBeShared, publicPostShareHref, startGuestPostShareCheck, verifyGuestPostShare } from "../lib/sharePublicPost.ts";

const id = "aaaaaaaa-0000-4000-8000-000000000001";
const owner = "aaaaaaaa-0000-4000-8000-000000000002";
const backend = "https://database.example.invalid";
const shareOrigin = "https://share.example.invalid";
const approved = { status: "approved", is_hidden: false, is_blurred: false };
const publicImage = backend + "/storage/v1/object/public/product-images/" + owner + "/image.png";
const post = { id, user_id: owner, image_url: publicImage, moderation: approved };
const imageMetadata = (type = "image/png") => new Response(null, { headers: { "content-type": type } });

test("a post share uses only the configured HTTPS origin and UUID", () => {
  assert.equal(publicPostShareHref(shareOrigin, id), shareOrigin + "/" + id);
  assert.equal(publicPostShareHref(shareOrigin, "../escaped"), null);
  for (const value of [undefined, "http://example.invalid", "https://localhost", "https://127.0.0.1",
    "https://example.invalid/a", "https://user@example.invalid", "https://example.invalid/?debug=1",
    "https://example.invalid/#x", "https://example.invalid:9321"]) {
    assert.equal(publicPostShareHref(value, id), null, value);
  }
});

test("an account-only share keeps one valid post ID and no other query parameters", () => {
  const target = new URL(accountPostShareHref(shareOrigin, id.toUpperCase()));
  assert.equal(target.origin, shareOrigin);
  assert.equal(target.pathname, "/sign-in");
  assert.deepEqual([...target.searchParams.entries()], [["listing", id]]);
  assert.equal(target.hash, "");
  assert.equal(accountPostShareHref(shareOrigin, id + "?next=/upload"), null);
  assert.equal(accountPostShareHref(shareOrigin + "/?next=ignored", id), null);
  assert.equal(accountPostShareHref("http://example.invalid", id), null);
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
    if (options.method === "HEAD") {
      assert.equal(url, publicImage);
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      assert.equal(options.headers, undefined, "no credentials sent to the public object");
      return imageMetadata();
    }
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
    { fetcher: async (_url, options) => options.method === "HEAD" ? imageMetadata() : Response.json([guestRow]) });
  assert.equal(await fresh.result, "ready");
  finishBody([guestRow]);
  assert.equal(await stalled.result, "timed_out");
});


test("only a public image object at the exact approved path can make a link ready", async () => {
  const guestRow = { id, user_id: owner, image_url: owner + "/image.png", product_moderation: [approved] };
  for (const [metadata, readied] of [
    [imageMetadata("image/png; charset=binary"), true],
    [imageMetadata("text/html"), false],
    [new Response(null, { status: 404, headers: { "content-type": "image/png" } }), false],
    [new Response(null, { status: 403 }), false],
  ]) {
    const seen = [];
    const actual = await verifyGuestPostShare(backend, "public-fixture-key", id, async (url, options) => {
      seen.push(url);
      return options.method === "HEAD" ? metadata : Response.json([guestRow]);
    });
    assert.equal(actual, readied);
    assert.equal(seen.length, 2);
    assert.equal(seen[1], publicImage);
  }
  for (const image_url of ["https://foreign.example.invalid/image.png", publicImage + "?token=private"]) {
    const seen = [];
    assert.equal(await verifyGuestPostShare(backend, "public-fixture-key", id, async (url) => {
      seen.push(url);
      return Response.json([{ ...guestRow, image_url }]);
    }), false);
    assert.equal(seen.length, 1, "never check an unapproved object URL");
  }
});

test("image metadata uses the original deadline and a late HEAD cannot give the link", async () => {
  const guestRow = { id, user_id: owner, image_url: publicImage, product_moderation: [approved] };
  let release, headSignal, started;
  const headStarted = new Promise((resolve) => { started = resolve; });
  const pending = startGuestPostShareCheck(backend, "public-fixture-key", id, {
    timeoutMs: 25, fetcher: async (_url, opts) => {
      if (opts.method !== "HEAD") return Response.json([guestRow]);
      headSignal = opts.signal;
      return new Promise((resolve) => { release = resolve; started(); });
    },
  });
  await headStarted;
  assert.equal(await pending.result, "timed_out");
  assert.equal(headSignal.aborted, true);
  release(imageMetadata());
  assert.equal(await pending.result, "timed_out");
});
