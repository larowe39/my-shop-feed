import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scanPreparedRetailJpeg } from "../lib/localRetailBarcodeJpeg.ts";
import { createBarcodeSpecimens } from "./generate-photo-barcode-specimens.mjs";

test("all synthetic phone acceptance images exercise their documented decoder boundary", async () => {
  const examples = createBarcodeSpecimens();
  assert.equal(examples.length, 5);
  for (const item of examples) {
    const result = await scanPreparedRetailJpeg(item.bytes);
    assert.deepEqual(new Set(result.printedCodes), new Set(item.codes), item.name);
  }
});

test("specimen generation makes only explicit local copies and won't overwrite an earlier set", async () => {
  const parent = await mkdtemp(join(tmpdir(), "penchant-photo-specimens-"));
  try {
    const dest = join(parent, "new-synthetic-set");
    const script = new URL("./generate-photo-barcode-specimens.mjs", import.meta.url);
    const run = (...args) => spawnSync(process.execPath, [script.pathname, ...args], { encoding: "utf8" });
    assert.equal(run("--list").status, 0);
    assert.deepEqual(await readdir(parent), []);
    const created = run("--out", dest);
    assert.equal(created.status, 0, created.stderr);
    const expected = createBarcodeSpecimens().map(({ name }) => name);
    assert.deepEqual(await readdir(dest), [...expected, "READ-ME.txt"]);
    const notes = await readFile(join(dest, "READ-ME.txt"), "utf8");
    assert.match(notes, /not evidence that a physical iPhone has passed/i);
    for (const name of expected) {
      const saved = new Uint8Array(await readFile(join(dest, name)));
      assert.deepEqual(saved, createBarcodeSpecimens().find((item) => item.name === name).bytes);
    }
    const refused = run("--out", dest);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /nothing was overwritten/i);
    assert.equal(await readFile(join(dest, "READ-ME.txt"), "utf8"), notes);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
