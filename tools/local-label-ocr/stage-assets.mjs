import { copyFile, lstat, mkdir, mkdtemp, readFile, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const assets = resolve(here, "../../public/penchant-local-label-v1");
const modules = resolve(here, "node_modules");
const planned = [
  ["tesseract.js/dist/tesseract.min.js", "tesseract.min.js"],
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js/dist/tesseract.min.js.LICENSE.txt", "client-bundle-notices.txt"],
  ["tesseract.js/dist/worker.min.js.LICENSE.txt", "worker-bundle-notices.txt"],
  ["tesseract.js/LICENSE.md", "tesseract-license.md"],
  ["tesseract.js-core/LICENSE", "core-license.txt"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
];
for (const [pkg, expect] of Object.entries({
  "tesseract.js": "6.0.1", "tesseract.js-core": "6.0.0", "@tesseract.js-data/eng": "1.0.0",
})) {
  const manifest = JSON.parse(await readFile(resolve(modules, pkg, "package.json"), "utf8"));
  if (manifest.version !== expect) throw Error("Use the locked local label dependencies.");
}
for (const [source] of planned) {
  if (!(await lstat(resolve(modules, source))).isFile()) throw Error("Missing locked local label asset.");
}
const parent = resolve(assets, "..");
for (const path of [parent, assets]) {
  await mkdir(path, { recursive: true });
  if (!(await lstat(path)).isDirectory()) throw Error("Local label output must be a real directory.");
}
const staged = await mkdtemp(resolve(assets, ".stage-"));
try {
  for (const [source, dest] of planned) await copyFile(resolve(modules, source), resolve(staged, dest));
  await copyFile(resolve(here, "recognize-worker.js"), resolve(staged, "recognize-worker.js"));
  for (const dest of [...planned.map(([, name]) => name), "recognize-worker.js"]) {
    // Rename replaces an existing entry, rather than opening a final-path symlink.
    await rename(resolve(staged, dest), resolve(assets, dest));
  }
} finally {
  await rm(staged, { recursive: true, force: true });
}
console.log("Staged pinned same-origin browser recognition assets (no deployment).");
