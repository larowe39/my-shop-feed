// Offline proposal review. Never contacts a provider, reads credentials,
// updates the seed, or imports catalogs.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import catalogLoader from "./lib/catalogDataLoader.js";
import { catalogTradeItemForms as forms } from "../lib/catalogTradeItemCode.ts";
import { normalizeCatalogText } from "../lib/catalogMatching.ts";

const root = fileURLToPath(new URL("../catalog-data", import.meta.url));
const allowedEvidence = new Set(["checked-manufacturer-packaging", "authorized-catalog-export"]);
const labels = ["proposed", "alreadyPresent", "missingTarget", "invalidCode", "unverifiedEvidence",
  "existingFieldConflict", "conflictingObservations", "codeAlreadyAssignedElsewhere"];
const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const canonical = (code) => typeof code === "string" && /^(?:\d{8}|\d{12,14})$/.test(code)
  ? forms(code).find((value) => value.length === 14) ?? null : null;

function put(map, key, value) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(value);
}

export function reviewCatalogCodeObservations(products, raw, { details = false } = {}) {
  if (!raw || raw.version !== 1 || !Array.isArray(raw.observations) || raw.observations.length > 2_000) {
    throw new Error("Expected version 1 with up to 2,000 reviewed observations.");
  }
  const productMap = new Map(), existingCodes = new Map(), variantsByCode = new Map();
  for (const product of products) {
    const { slug, brandSlug } = product;
    if (typeof slug !== "string" || typeof brandSlug !== "string" || !validSlug.test(slug) || !validSlug.test(brandSlug) || productMap.has(slug)) {
      throw new Error("Canonical product keys are invalid or duplicated.");
    }
    productMap.set(slug, product);
    for (const target of [product, ...(product.variants ?? [])]) {
      for (const field of ["upc", "gtin"]) {
        const code = canonical(target[field]);
        if (code) {
          put(existingCodes, code, slug);
          if (target !== product) put(variantsByCode, `${slug}:${code}`, target.slug);
        }
      }
    }
  }
  const counts = Object.fromEntries(labels.map((label) => [label, 0]));
  const observedTargets = new Map(), ownersByCode = new Map();
  const candidates = [];
  for (const observation of raw.observations) {
    if (!observation || observation.authorizedForCatalog !== true || !allowedEvidence.has(observation.evidence)) {
      counts.unverifiedEvidence++;
      continue;
    }
    const { productSlug, brandSlug, variantSlug, field, code } = observation;
    const digits = canonical(code);
    if (!digits || !["upc", "gtin"].includes(field)) {
      counts.invalidCode++;
      continue;
    }
    const product = productMap.get(productSlug);
    const target = variantSlug === undefined ? product :
      product?.variants?.find((variant) => variant.slug === variantSlug);
    if (!product || !target || product.brandSlug !== brandSlug) {
      counts.missingTarget++;
      continue;
    }

    // Collect competing observations before deciding any proposal. A second
    // product claiming the same identifier is a review, never a first-wins.
    const targetKey = `${product.slug}:${variantSlug ?? ""}:${field}`;
    put(observedTargets, targetKey, digits);
    put(ownersByCode, digits, product.slug);
    if (variantSlug !== undefined) put(variantsByCode, `${product.slug}:${digits}`, variantSlug);
    candidates.push({ productSlug, brandSlug, variantSlug, field, code, digits, targetKey, old: target[field],
      evidence: observation.evidence });
  }
  const proposals = [];
  const proposedKeys = new Set();
  for (const { digits, targetKey, old, ...candidate } of candidates) {
    if (observedTargets.get(targetKey).size > 1) {
      counts.conflictingObservations++;
    } else if (ownersByCode.get(digits).size > 1 ||
        [...(existingCodes.get(digits) ?? [])].some((slug) => slug !== candidate.productSlug) ||
        (variantsByCode.get(`${candidate.productSlug}:${digits}`)?.size ?? 0) > 1) {
      counts.codeAlreadyAssignedElsewhere++;
    } else if (old !== null && old !== undefined) {
      if (canonical(old) === digits) counts.alreadyPresent++;
      else counts.existingFieldConflict++;
    } else if (!proposedKeys.has(targetKey)) {
      proposedKeys.add(targetKey);
      counts.proposed++;
      if (details) proposals.push(candidate);
    }
  }
  // Every accepted duplicate is still counted as an observation, not a new
  // code or product. Report the difference separately.
  const duplicateObservations = raw.observations.length - Object.values(counts).reduce((n, count) => n + count, 0);
  return { scope: "local review only, no catalog changes or independent evidence verification",
    observations: raw.observations.length, counts, duplicateObservations, ...(details ? { proposals } : {}) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [input, flag, ...extra] = process.argv.slice(2);
    if (!input || input.startsWith("-") || flag && flag !== "--include-proposals" || extra.length) {
      throw new Error("Provide a local observations JSON file, optionally followed by --include-proposals. No apply option.");
    }
    const stat = statSync(input);
    if (!stat.isFile() || stat.size > 2_000_000) throw new Error("Provide a local regular file of at most 2 MB.");
    const data = JSON.parse(readFileSync(input, "utf8"));
    const catalog = catalogLoader.loadAndValidateCatalogData(root, normalizeCatalogText);
    if (catalog.errors.length || !catalog.products.length) throw new Error("Validate the checked-in catalog before reviewing codes.");
    console.log(JSON.stringify(reviewCatalogCodeObservations(catalog.products, data, { details: flag === "--include-proposals" }), null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? "The observations file is not valid JSON." : error.code ? "Could not read the local observations file." : error.message);
    process.exitCode = 1;
  }
}
