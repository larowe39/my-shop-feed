import { readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const input = new URL("catalog-data/", root);
const brands = new Map();
const products = new Map();

for (const directory of (await readdir(input, { withFileTypes: true })).filter((item) => item.isDirectory()).map((item) => item.name).sort()) {
  const folder = new URL(directory + "/", input);
  for (const name of (await readdir(folder)).filter((item) => item.endsWith(".json")).sort()) {
    const catalog = JSON.parse(await readFile(new URL(name, folder), "utf8"));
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
}
const output = (kind, values, compact = false) => {
  const rows = [...values.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, value]) => value);
  return writeFile(new URL(`lib/uploadCatalog${kind}.json`, root),
    compact ? "[\n" + rows.map((row) => "  " + JSON.stringify(row)).join(",\n") + "\n]\n" : JSON.stringify(rows, null, 2) + "\n");
};
await output("Brands", brands);
await output("Products", products, true);
console.log(`Starter catalog: ${brands.size} brands, ${products.size} products.`);
