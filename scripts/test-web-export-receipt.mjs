import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyWebExportReceipt } from "./fixtures/web-export-receipt.mjs";

test("only a nonempty fixture document can confirm Expo export", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "penchant-web-receipt-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, "index.html");
  const receipt = { directory, exitCode: 0, signal: null, expired: false, output: "" };
  await assert.rejects(verifyWebExportReceipt(receipt), /without a usable index/);
  await mkdir(path);
  await assert.rejects(verifyWebExportReceipt(receipt), /without a usable index/);
  await rm(path, { recursive: true });
  await writeFile(path, "");
  await assert.rejects(verifyWebExportReceipt(receipt), /without a usable index/);
  await writeFile(path, "<!doctype html><title>Synthetic fixture</title>");
  await verifyWebExportReceipt(receipt);
  await assert.rejects(verifyWebExportReceipt({ ...receipt, expired: true }), /exceeded its allowed time/);
  await assert.rejects(verifyWebExportReceipt({ ...receipt, signal: "SIGTERM" }), /SIGTERM/);
  await assert.rejects(verifyWebExportReceipt({ ...receipt, exitCode: 1 }), /did not complete/);
});
