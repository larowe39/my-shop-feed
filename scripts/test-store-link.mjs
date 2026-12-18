import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveStoreLink } from "../lib/storeLink.ts";

test("resolves bare merchant URLs without losing path or tracking parameters", () => {
  assert.equal(
    resolveStoreLink("  shop.example.com/item?ref=a&ref=b#details  ")?.href,
    "https://shop.example.com/item?ref=a&ref=b#details",
  );
  assert.equal(resolveStoreLink("shop.example.com:8443/item")?.port, "8443");
});

test("keeps explicit web URLs and rejects malformed or non-web destinations", () => {
  assert.equal(resolveStoreLink("HTTPS://shop.example.com/a%20b")?.href,
    "https://shop.example.com/a%20b");
  assert.equal(resolveStoreLink("http://shop.example.com/")?.protocol, "http:");
  for (const invalid of [
    null, "", "not a URL", "store", "/relative", "//shop.example.com",
    "https:///shop.example.com", "https://shop.example.com:99999",
    "https://name:pass@shop.example.com", "https://@shop.example.com",
    "mailto:sales@example.com", "ftp://shop.example.com", "penchant://shop.example.com",
    "javascript:alert(1)", "shop.exa\tmple.com", "https://shop.example.com\\example",
  ]) {
    assert.equal(resolveStoreLink(invalid), null, String(invalid));
  }
});
