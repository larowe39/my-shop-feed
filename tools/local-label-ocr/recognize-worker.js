/* global self, importScripts */
"use strict";

// The coordinator can be terminated before the recognizer finishes starting.
// Every recognizer URL is inside this same-origin static asset directory.
const local = (name) => new URL(name, self.location.href).href;
let used = false;
self.onmessage = async ({ data }) => {
  if (used) return;
  used = true;
  let worker;
  let engineFailed = false;
  try {
    const { bytes, width, height } = data || {};
    if (!(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > 4 * 1024 * 1024 ||
        !Number.isInteger(width) || !Number.isInteger(height) || width < 32 || height < 32 ||
        width > 4096 || height > 4096 || width * height > 8_000_000) {
      throw new Error("Unsupported label image");
    }
    importScripts(local("tesseract.min.js"));
    worker = await self.Tesseract.createWorker("eng", 1, {
      workerPath: local("worker.min.js"), corePath: local("."), langPath: local("."),
      workerBlobURL: false, cacheMethod: "none", legacyCore: false, legacyLang: false,
      logger: () => {}, errorHandler: () => {
        engineFailed = true;
        self.postMessage({ type: "unavailable" });
      },
    });
    if (engineFailed) return;
    await worker.setParameters({ tessedit_pageseg_mode: "6" });
    const { data: result } = await worker.recognize(new Uint8Array(bytes), {}, { blocks: true, text: false });
    if (engineFailed) return;
    const lines = [];
    for (const block of result.blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          const text = typeof line.text === "string" ? line.text.trim() : "";
          if (!text) continue;
          // Do not silently discard a competing line by taking the first N.
          if (text.length > 160 || lines.length === 32) {
            self.postMessage({ type: "complete", labels: [] });
            return;
          }
          const confidence = line.confidence / 100;
          const box = line.bbox;
          if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) continue;
          const bounds = box && [box.x0, box.y0, box.x1, box.y1].every(Number.isFinite) &&
            box.x0 >= 0 && box.y0 >= 0 && box.x1 <= width && box.y1 <= height &&
            box.x0 < box.x1 && box.y0 < box.y1 ? {
            left: box.x0 / width, top: box.y0 / height, right: box.x1 / width, bottom: box.y1 / height,
          } : undefined;
          lines.push({ text, confidence, ...(bounds && { bounds }) });
        }
      }
    }
    self.postMessage({ type: "complete", labels: lines });
  } catch {
    self.postMessage({ type: "unavailable" });
  } finally {
    if (worker) await worker.terminate().catch(() => {});
  }
};
