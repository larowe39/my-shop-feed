import { readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const input = new URL("catalog-data/", root);
const brands = new Map();
const products = new Map();
const check = process.argv[2] === "--check" && process.argv.length === 3;
if (process.argv.length > 2 && !check) throw new Error("Usage: node scripts/sync-upload-catalog-starter.mjs [--check]");

async function* catalogFiles(folder) {
  const entries = (await readdir(folder, { withFileTypes: true })).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  for (const entry of entries) {
    // Do not follow links out of the checked-in starter dataset.
    if (entry.isDirectory()) yield* catalogFiles(new URL(entry.name + "/", folder));
    else if (entry.isFile() && entry.name.endsWith(".json")) yield new URL(entry.name, folder);
  }
}

for await (const file of catalogFiles(input)) {
    const catalog = JSON.parse(await readFile(file, "utf8"));
    if (catalog.kind !== "catalog") continue;
    const brand = catalog.brand;
    if (!brand?.slug || !brand?.name) throw new Error("Starter catalog brand is missing.");
    brands.set(brand.slug, { slug: brand.slug, name: brand.name });
    for (const product of catalog.products ?? []) {
      if (!product.slug || !product.name) throw new Error("Starter catalog product is missing.");
      const key = brand.slug + "/" + product.slug;
      const previous = products.get(key);
      products.set(key, { brand: brand.slug, slug: product.slug, name: product.name, model: product.modelNumber ?? null,
        category: previous && previous.category !== catalog.category ? null : catalog.category });
    }
}
const output = async (kind, values, compact = false) => {
  const rows = [...values.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, value]) => value);
  const path = new URL(`lib/uploadCatalog${kind}.json`, root);
  const text = compact ? "[\n" + rows.map((row) => "  " + JSON.stringify(row)).join(",\n") + "\n]\n" : JSON.stringify(rows, null, 2) + "\n";
  if (check) {
    if ((await readFile(path, "utf8")) !== text) throw new Error(`Starter ${kind.toLowerCase()} need to be regenerated.`);
  } else await writeFile(path, text);
};
await output("Brands", brands);
await output("Products", products, true);
console.log(`Starter catalog: ${brands.size} brands, ${products.size} products.`);
