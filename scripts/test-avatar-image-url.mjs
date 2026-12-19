import assert from "node:assert/strict";
import test from "node:test";
import { avatarImageUrl } from "../lib/avatarImageUrl.ts";

test("full image URLs keep escaped paths and query parameters intact", () => {
  assert.equal(avatarImageUrl(" https://img.example.invalid/my%20photo.png?size=2&key=a%2Bb "),
    "https://img.example.invalid/my%20photo.png?size=2&key=a%2Bb");
  assert.equal(avatarImageUrl("http://img.example.invalid/photo.png"), "http://img.example.invalid/photo.png");
});

test("empty, relative, non-HTTP, and credentialed avatar URLs are not rendered", () => {
  for (const value of [undefined, null, " ", "photo.png", "//example.invalid/photo.png",
    "ftp://example.invalid/photo.png", "https://name@example.invalid/photo.png",
    "https://example.invalid/extra space.png", "https:///wrong.png"]) {
    assert.equal(avatarImageUrl(value), null);
  }
});
