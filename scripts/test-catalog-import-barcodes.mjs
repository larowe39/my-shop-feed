import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import barcodeImport from "./lib/catalogImportBarcodes.js";
import { catalogTradeItemForms as forms } from "../lib/catalogTradeItemCode.ts";

const { readCatalogBarcodeFields: readSource, planCatalogBarcodeAdditions: plan, applyEmptyBarcodeAdditions: write } = barcodeImport;

test("missing, null and blank seed data cannot remove a barcode", () => {
  const current = { upc: "012345678905", gtin: "04006381333931" };
  for (const seed of [{}, { upc: null }, { gtin: " " }]) {
    const fields = readSource(seed, forms);
    assert.deepEqual(fields, {});
    assert.deepEqual(plan(current, fields, forms), { row: {}, conflicts: [] });
  }
  assert.deepEqual(plan(current, readSource({ upc: "0012345678905" }, forms), forms), { row: {}, conflicts: [] });
  assert.deepEqual(plan(current, readSource({ upc: "5901234123457" }, forms), forms), { row: {}, conflicts: ["upc"] });
  assert.throws(() => readSource({ upc: "012345678909" }, forms), /Invalid UPC/);
  assert.throws(() => readSource({ gtin: 4006381333931 }, forms), /Invalid GTIN/);
});

test("an offline add-if-empty patch preserves codes entered after planning", async () => {
  const db = new PGlite();
  const schema = new URL("../supabase/migrations/20260913_add_canonical_product_catalog.sql", import.meta.url);
  const tables = ["catalog_products", "catalog_product_variants"];
  const calls = [];
  const adapter = {
    from(table) {
      assert.ok(tables.includes(table));
      return { update(values) {
        const [field] = Object.keys(values);
        assert.ok(["gtin", "upc"].includes(field));
        assert.equal(Object.keys(values).length, 1);
        return { eq(key, rowId) {
          assert.equal(key, "id");
          return { is(column, value) {
            assert.equal(column, field);
            assert.equal(value, null);
            return { async select(select) {
              assert.equal(select, "id");
              calls.push({ table, field });
              const { rows } = await db.query(`update public.${table} set ${field}=$1 where id=$2 and ${field} is null returning id`,
                [values[field], rowId]);
              return { error: null, data: rows };
            } };
          } };
        } };
      } };
    },
  };
  try {
    await db.exec("create role anon; create role authenticated; create table public.products (id uuid primary key);");
    await db.exec(await readFile(schema, "utf8"));
    await db.exec(`
      insert into public.catalog_brands(slug,name) values ('synthetic','Synthetic');
      insert into public.catalog_products(brand_id,slug,name)
        select id,'unit-a','Test product' from public.catalog_brands where slug='synthetic';
      insert into public.catalog_product_variants(product_id,slug,name)
        select id,'variant-a','Test variant' from public.catalog_products where slug='unit-a';
      insert into public.catalog_product_variants(product_id,slug,name,upc)
        select id,'variant-b','Existing variant','012345678905' from public.catalog_products where slug='unit-a';`);
    const get = async (table, slug) => (await db.query(`select id, name, gtin, upc from public.${table} where slug=$1`, [slug])).rows[0];
    const first = await get(tables[0], "unit-a");
    const oldVariant = await get(tables[1], "variant-b");
    const emptyVariant = await get(tables[1], "variant-a");
    const fields = readSource({ upc: "012345678905" }, forms);
    const productPlan = plan(first, fields, forms);
    const variantPlan = plan(emptyVariant, fields, forms);
    const untouchedVariant = plan(oldVariant, readSource({}, forms), forms);
    assert.deepEqual(untouchedVariant, { row: {}, conflicts: [] });

    // A different reviewed code arrives before the importer starts writing.
    await db.query("update public.catalog_products set upc=$1 where id=$2", ["5901234123457", first.id]);
    assert.deepEqual(await write(adapter, tables[0], [{ id: first.id, fields: productPlan.row }]),
      { added: 0, changedSincePlan: 1 });
    assert.deepEqual(await write(adapter, tables[1], [{ id: emptyVariant.id, fields: variantPlan.row }]),
      { added: 1, changedSincePlan: 0 });
    assert.equal((await get(tables[0], "unit-a")).upc, "5901234123457");
    assert.equal((await get(tables[1], "variant-a")).upc, "012345678905");
    assert.equal((await get(tables[1], "variant-b")).upc, "012345678905");
    assert.equal((await get(tables[1], "variant-a")).name, "Test variant");
    assert.equal(calls.length, 2);
  } finally { await db.close(); }
});

test("explicit preflight is local and refuses to chain into apply", () => {
  const cli = new URL("./import-catalog-data.js", import.meta.url);
  const run = (...flags) => spawnSync(process.execPath, [cli.pathname, ...flags], {
    encoding: "utf8", env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: "https://must-not-contact.example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "not-a-credential" },
  });
  const result = run("--barcode-preflight");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Local barcode fields validated: \d+ across \d+ products and their variants. No database connection or writes./);
  const wrong = run("--barcode-preflight", "--apply");
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.stderr, /Use --barcode-preflight on its own/);
});
