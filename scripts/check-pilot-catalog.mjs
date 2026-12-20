import { readFile, lstat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32, inflateSync } from "node:zlib";
import { resolveStoreLink } from "../lib/storeLink.ts";
import { listingMediaPolicy } from "../lib/listingMediaPolicy.ts";
import { ONBOARDING_MIN_PRODUCT_SELECTIONS } from "../lib/tasteOnboarding.ts";

const MAX_BYTES = 2 * 1024 * 1024;
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function key(text) {
  return typeof text === "string" ? text.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ") : "";
}

async function readRegular(path) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > MAX_BYTES) throw Error("Expected a regular file under 2 MiB.");
  return readFile(path);
}

async function readRows(path) {
  const parsed = JSON.parse(await readRegular(path));
  if (!Array.isArray(parsed?.listings) || parsed.listings.length > 128) {
    throw Error("Expected a listings array with at most 128 entries.");
  }
  return parsed.listings;
}

/** Decode only the bounded, non-interlaced RGB PNG used by the local fixture generator. */
export function decodeFixturePixels(data) {
  if (!Buffer.isBuffer(data) || data.length > MAX_BYTES || !data.subarray(0, 8).equals(PNG)) return null;
  let head = false, end = false, offset = 8;
  const pixels = [];
  while (offset + 12 <= data.length) {
    const length = data.readUInt32BE(offset);
    const finish = offset + length + 12;
    if (finish > data.length) return null;
    const name = data.toString("ascii", offset + 4, offset + 8);
    const body = data.subarray(offset + 8, finish - 4);
    if (crc32(data.subarray(offset + 4, finish - 4)) !== data.readUInt32BE(finish - 4)) return null;
    if (name === "IHDR" && !head && offset === 8 && length === 13 &&
        body.readUInt32BE(0) === 320 && body.readUInt32BE(4) === 400 &&
        body.subarray(8).equals(Buffer.from([8, 2, 0, 0, 0]))) head = true;
    else if (head && name === "IDAT" && length > 0) pixels.push(body);
    else if (head && name === "IEND" && length === 0 && finish === data.length) end = true;
    else return null;
    offset = finish;
  }
  if (!head || !end || !pixels.length) return null;
  try {
    const width = 320, height = 400, channels = 3;
    const rowBytes = width * channels;
    const stride = rowBytes + 1;
    const expected = stride * height;
    const scan = inflateSync(Buffer.concat(pixels), { maxOutputLength: expected });
    if (scan.length !== expected) return null;
    const rgb = Buffer.alloc(rowBytes * height);
    for (let y = 0; y < height; y++) {
      const filter = scan[y * stride];
      if (filter > 4) return null;
      for (let x = 0; x < rowBytes; x++) {
        const output = y * rowBytes + x;
        const left = x >= channels ? rgb[output - channels] : 0;
        const up = y ? rgb[output - rowBytes] : 0;
        const upLeft = y && x >= channels ? rgb[output - rowBytes - channels] : 0;
        let predictor = 0;
        if (filter === 1) predictor = left;
        if (filter === 2) predictor = up;
        if (filter === 3) predictor = Math.floor((left + up) / 2);
        if (filter === 4) {
          const estimate = left + up - upLeft;
          const dl = Math.abs(estimate - left), du = Math.abs(estimate - up), dd = Math.abs(estimate - upLeft);
          predictor = dl <= du && dl <= dd ? left : du <= dd ? up : upLeft;
        }
        rgb[output] = (scan[y * stride + 1 + x] + predictor) & 255;
      }
    }
    return rgb;
  } catch { return null; }
}

export function fixturePngIsReady(data) {
  return decodeFixturePixels(data) !== null;
}

function summarize(mode, rows) {
  const eligible = rows.filter((r) => r.eligible);
  const withExternalLink = eligible.filter((row) => row.shopReady).length;
  return {
    mode,
    scope: mode === "pack" ? "Local candidate fixtures; not Staging evidence." : "Operator observations; no live checks by this tool.",
    counts: { provided: rows.length, eligible: eligible.length, returningBuyer: withExternalLink,
      returningViewer: eligible.length, optionalExternal: withExternalLink },
    ready: { returning: eligible.length >= 1, onboarding: eligible.length >= ONBOARDING_MIN_PRODUCT_SELECTIONS,
      external: withExternalLink >= 1 },
    needs: { returning: Math.max(0, 1 - eligible.length), onboarding: Math.max(0, ONBOARDING_MIN_PRODUCT_SELECTIONS - eligible.length),
      external: Math.max(0, 1 - withExternalLink) },
    rows,
  };
}

export async function auditPack(directory) {
  const rows = await readRows(join(directory, "listings.json"));
  const titleTotals = new Map();
  for (const row of rows) if (key(row?.title)) titleTotals.set(key(row.title), (titleTotals.get(key(row.title)) ?? 0) + 1);
  const pictures = [];
  const report = [];
  for (const [index, r] of rows.entries()) {
    const issues = [];
    if (!key(r?.title) || !key(r?.category)) issues.push("missing-listing-details");
    if ((titleTotals.get(key(r?.title)) ?? 0) > 1) issues.push("duplicate-title");
    if (typeof r?.image !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}\.png$/.test(r.image)) issues.push("invalid-image-filename");
    else {
      try {
        const picture = decodeFixturePixels(await readRegular(join(directory, r.image)));
        if (!picture) issues.push("wrong-or-unreadable-fixture-image");
        else pictures.push({ index, picture });
      } catch { issues.push("missing-or-unreadable-image"); }
    }
    const url = typeof r?.storeUrl === "string" ? resolveStoreLink(r.storeUrl) : null;
    const isExample = url && url.origin === "https://example.com" && url.pathname === "/" &&
      /^[a-z0-9-]+$/.test(url.searchParams.get("penchant-pilot") ?? "") && url.searchParams.size === 1 && !url.hash;
    const hasLink = r?.storeUrl !== undefined && r?.storeUrl !== null &&
      (typeof r.storeUrl !== "string" || !!r.storeUrl.trim());
    report.push({ row: index + 1, eligible: false, shopReady: !!isExample,
      externalIssue: hasLink && !isExample ? "invalid-optional-example-target" : null, issues });
  }
  // Compression level, chunk layout and PNG scanline filtering are not
  // photo variety. Keep counts independent of those encoding details.
  pictures.sort((a, b) => Buffer.compare(a.picture, b.picture));
  for (let i = 0; i < pictures.length; i++) {
    const { index, picture } = pictures[i];
    if ((i > 0 && picture.equals(pictures[i - 1].picture)) ||
        (i + 1 < pictures.length && picture.equals(pictures[i + 1].picture))) {
      report[index].issues.push("duplicate-image");
    }
  }
  for (const row of report) {
    row.eligible = row.issues.length === 0;
  }
  return summarize("pack", report);
}

export async function auditObservations(path) {
  const rows = await readRows(path);
  const ids = new Map();
  for (const r of rows) if (key(r?.fixtureLabel)) ids.set(key(r.fixtureLabel), (ids.get(key(r.fixtureLabel)) ?? 0) + 1);
  const evidence = rows.map((r, index) => {
    const issues = [];
    if (!key(r?.fixtureLabel)) issues.push("missing-fixture-label");
    if ((ids.get(key(r?.fixtureLabel)) ?? 0) > 1) issues.push("duplicate-fixture-label");
    if (r?.approvedSynthetic !== true) issues.push("approval-not-confirmed");
    if (r?.visible !== true || listingMediaPolicy(r?.moderation) !== "visible") issues.push("not-confirmed-fully-visible");
    if (r?.photoOpened !== true) issues.push("photo-not-confirmed");
    const eligible = issues.length === 0;
    const shopReady = r?.storeOpenedAsExpected === true;
    const externalIssue = r?.storeOpenedAsExpected === false ? "optional-destination-not-confirmed" : null;
    // Do not emit operator labels, URLs, IDs, account info, or private data.
    return { row: index + 1, eligible, shopReady, externalIssue, issues };
  });
  return summarize("observations", evidence);
}

export async function runCatalogAudit(args, print = console.log, error = console.error) {
  const [kind, path, ...rest] = args;
  const usage = "Usage: node scripts/check-pilot-catalog.mjs (--pack DIRECTORY | --observations FILE) [--require returning|onboarding|external|both] [--json]";
  if (!path || path.startsWith("-") || !["--pack", "--observations"].includes(kind)) {
    error(usage); return 2;
  }
  let requirement = "both", json = false, requirementSet = false;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--json" && !json) json = true;
    else if (rest[i] === "--require" && !requirementSet && ["returning", "onboarding", "external", "both"].includes(rest[i + 1])) {
      requirement = rest[++i]; requirementSet = true;
    } else { error(usage); return 2; }
  }
  try {
    const report = kind === "--pack" ? await auditPack(resolve(path)) : await auditObservations(resolve(path));
    if (json) print(JSON.stringify(report, null, 2));
    else {
      print(report.scope);
      const c = report.counts;
      print(`Returning viewer: ${c.returningViewer} usable (need 1), ${report.ready.returning ? "ready" : "needs a fixture"}.`);
      print(`Optional external-link check: ${c.optionalExternal} usable (need 1 only if testing links).`);
      print(`First-account onboarding: ${c.eligible}/${ONBOARDING_MIN_PRODUCT_SELECTIONS} eligible, ${report.ready.onboarding ? "ready" : `needs ${report.needs.onboarding} more`}.`);
      for (const row of report.rows) {
        if (row.issues.length) print(`Row ${row.row}: ${row.issues.join(", ")}.`);
        if (row.externalIssue) print(`Row ${row.row}, optional link only: ${row.externalIssue}.`);
      }
    }
    const pass = requirement === "both"
      ? report.ready.returning && report.ready.onboarding : report.ready[requirement];
    return pass ? 0 : 1;
  } catch {
    error("Could not read a valid local catalog input. Nothing was uploaded or changed.");
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runCatalogAudit(process.argv.slice(2));
}
