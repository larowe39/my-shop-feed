// Synthetic opt-in iPhone acceptance images. No original photos, device,
// catalog service, accounts, or network calls are required to make these.
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { strip, synthetic, twoLabels } from "./fixtures/retail-barcode-jpeg.mjs";

const ean = "4006381333931";
const other = "0012345678905";

export function createBarcodeSpecimens() {
  return [
    { name: "01-one-code.jpg", result: "One readable code; a test catalog match is not guaranteed.", codes: [ean],
      bytes: synthetic(strip(ean)) },
    { name: "02-vertical-code.jpg", result: "One readable code turned a quarter turn.", codes: [ean],
      bytes: synthetic(strip(ean), true) },
    { name: "03-two-codes.jpg", result: "Two different codes; no product number should be looked up.", codes: [ean, other],
      bytes: twoLabels(ean, other, "side") },
    { name: "04-no-code.jpg", result: "No readable product code; keep the caption and manual search.", codes: [],
      bytes: synthetic("0".repeat(119)) },
    { name: "05-same-code-twice.jpg", result: "Two copies of the same code; do not call this ambiguous.", codes: [ean],
      bytes: twoLabels(ean, ean, "stack") },
  ];
}

async function main(args) {
  if (args.length === 1 && args[0] === "--list") {
    console.log("Five synthetic JPGs: one code, a vertical code, two different codes, no code, and duplicate labels.");
    return;
  }
  if (args.length !== 2 || args[0] !== "--out" || !args[1] || args[1].startsWith("-")) {
    throw new Error("Use --list or --out NEW_DIRECTORY. An existing directory is never overwritten.");
  }
  const specs = createBarcodeSpecimens();
  const root = resolve(args[1]);
  await mkdir(root); // not recursive or overwriting; the directory must be new
  for (const item of specs) await writeFile(join(root, item.name), item.bytes, { flag: "wx" });
  const instructions = [
    "# PENCHANT synthetic barcode checks",
    "These are test labels, not product or retailer records. The files contain no customer photos.",
    "Open a deliberately opted-in pilot. Add one file to the photo composer. Request a barcode read, but do not publish the files.",
    "For normal pilot mode, the same photos should remain selectable without the optional scan button.",
    "A readable code may still have no matching row in the test catalog. The test checks recognition and fallback, not hosted coverage.",
    ...specs.map(({ name, result }) => `- ${name}: ${result}`),
    "UNVERIFIED: These are input files and expected behaviors, not evidence that a physical iPhone has passed.",
    "",
  ].join("\n");
  await writeFile(join(root, "READ-ME.txt"), instructions, { flag: "wx" });
  console.log("Created five synthetic JPGs and their acceptance notes.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.code === "EEXIST" ? "Choose a new output directory; nothing was overwritten." : error.message);
    process.exitCode = 1;
  });
}
