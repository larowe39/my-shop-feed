import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { chromium, webkit } from "playwright-core";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const assets = new URL("public/penchant-local-label-v1/", root);
const allowed = new Set([
  "recognize-worker.js", "tesseract.min.js", "worker.min.js",
  "tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "eng.traineddata.gz",
]);

test("a real isolated browser reads synthetic printed lines using only same-origin static assets", { timeout: 60_000 }, async () => {
  const fileSizes = new Map(await Promise.all(Array.from(allowed, async (file) =>
    [file, (await readFile(new URL(file, assets))).byteLength])));
  const assetRequests = () => seen.filter(([, path]) => path.startsWith("/penchant-local-label-v1/"))
    .map(([, path]) => path.split("/").at(-1));
  const adapter = ts.transpileModule(
    await readFile(new URL("lib/readLocalWebLabel.ts", root), "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } },
  ).outputText;
  const seen = [];
  const unexpected = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const path = url.pathname;
    seen.push([req.method, path]);
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'");
    if (req.method !== "GET" || url.search) { unexpected.push(path); res.writeHead(404).end(); return; }
    if (path === "/" || path === "/favicon.ico") {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(path === "/" ? "<!doctype html><title>Local synthetic label fixture</title>" : "");
      return;
    }
    if (path === "/adapter.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(adapter);
      return;
    }
    const name = path.replace(/^\/penchant-local-label-v1\//, "");
    if (!path.startsWith("/penchant-local-label-v1/") || !allowed.has(name)) {
      unexpected.push(path); res.writeHead(404).end(); return;
    }
    try {
      res.setHeader("Content-Type", name.endsWith(".gz") ? "application/octet-stream" : "text/javascript");
      res.end(await readFile(new URL(name, assets)));
    } catch {
      unexpected.push(path); res.writeHead(404).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    const webkitPath = process.env.PENCHANT_LOCAL_LABEL_WEBKIT_PATH;
    browser = webkitPath ? await webkit.launch({ executablePath: webkitPath, headless: true }) : await chromium.launch({
      executablePath: process.env.PENCHANT_CHROMIUM_PATH || undefined,
      args: ["--no-sandbox", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE 127.0.0.1"],
    });
    const context = await browser.newContext();
    await context.route("**/*", (route) => {
      if (route.request().url().startsWith(origin + "/") && route.request().method() === "GET") return route.continue();
      unexpected.push("external-or-non-get");
      return route.abort();
    });
    const page = await context.newPage();
    await page.goto(origin);
    assert.deepEqual(assetRequests(), [], "page open must not fetch recognizer assets");
    const setup = await page.evaluate(async () => {
      const { readLocalWebLabel } = await import("/adapter.js");
      const ctrl = new AbortController();
      const wrong = await readLocalWebLabel(new Blob([new Uint8Array(128)], { type: "image/png" }), ctrl.signal);
      const canvas = document.createElement("canvas");
      canvas.width = 1080; canvas.height = 620;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "white"; ctx.fillRect(0, 0, 1080, 620);
      ctx.fillStyle = "black"; ctx.textAlign = "center"; ctx.font = "bold 124px Arial";
      ctx.fillText("RED BULL", 540, 256);
      ctx.font = "bold 100px Arial";
      ctx.fillText("ENERGY DRINK", 540, 396);
      const fixture = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const cancelled = new AbortController();
      cancelled.abort();
      const aborted = await readLocalWebLabel(fixture, cancelled.signal);
      window.syntheticLabelForRead = fixture;
      return {wrong, aborted};
    });
    assert.equal(setup.wrong.state, "unsupported");
    assert.equal(setup.aborted.state, "cancelled");
    assert.deepEqual(assetRequests(), [], "bad or already cancelled photos must not fetch assets");
    const read = await page.evaluate(async () => {
      const {readLocalWebLabel} = await import("/adapter.js");
      return readLocalWebLabel(window.syntheticLabelForRead, new AbortController().signal);
    });
    const fetched = assetRequests();
    const fixed = ["recognize-worker.js","tesseract.min.js","worker.min.js","eng.traineddata.gz"];
    for (const file of fixed) assert.equal(fetched.filter((item) => item === file).length, 1, file + " must load once");
    const cores = fetched.filter((name) => name.endsWith(".wasm.js"));
    assert.equal(cores.length, 1, "cold read selects a single compatible engine");
    assert.equal(fetched.length, fixed.length + cores.length);
    const bytes = fetched.reduce((sum, file) => sum + fileSizes.get(file), 0);
    assert.ok(bytes > 0 && bytes <= 7 * 1024 * 1024, "cold-read raw staged assets exceed 7 MiB");
    const interrupted = await page.evaluate(async () => {
      const {readLocalWebLabel} = await import("/adapter.js");
      const fixture = window.syntheticLabelForRead;
      delete window.syntheticLabelForRead;
      const pendingAbort = new AbortController();
      const inFlight = readLocalWebLabel(fixture, pendingAbort.signal);
      setTimeout(() => pendingAbort.abort(), 20);
      return inFlight;
    });
    assert.equal(interrupted.state, "cancelled");
    assert.equal(read.state, "read");
    assert.deepEqual(read.labels.map((item) => item.text), ["RED BULL", "ENERGY DRINK"]);
    assert.ok(read.labels.every((item) => item.confidence > 0.92 && item.bounds));
    assert.deepEqual(unexpected, []);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
