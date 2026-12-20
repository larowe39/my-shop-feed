import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = new URL("../supabase/migrations/20260913_add_canonical_product_catalog.sql", import.meta.url);
const check = new URL("./staging-photo-barcode-readiness.sql", import.meta.url);

test("the offline Staging barcode readiness check returns only aggregate catalog facts", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create table public.products (id uuid primary key);");
    await db.exec(await readFile(migration, "utf8"));
    const sql = await readFile(check, "utf8");
    const [baseline] = (await db.exec(sql)).flatMap((part) => part.rows ?? []);
    await db.exec(`
      insert into public.catalog_brands(slug,name) values ('fixture-a','Fixture A'), ('fixture-b','Fixture B');
      insert into public.catalog_products(brand_id, slug, name, gtin, upc)
        select id, 'unit-a', 'Private fixture wording A', '00012345678905', '012345678905'
        from public.catalog_brands where slug='fixture-a';
      insert into public.catalog_products(brand_id, slug, name, gtin)
        select id, 'unit-b', 'Private fixture wording B', '0012345678905'
        from public.catalog_brands where slug='fixture-b';
      insert into public.catalog_products(brand_id, slug, name)
        select id, 'unit-c', 'Private fixture wording C' from public.catalog_brands where slug='fixture-a';
      insert into public.catalog_products(brand_id, slug, name, gtin)
        select id, 'unit-d', 'Private fixture wording D', '4006381333930'
        from public.catalog_brands where slug='fixture-a';
      insert into public.catalog_products(brand_id, slug, name, gtin)
        select id, 'unit-e', 'Private fixture wording E', '5901234123457'
        from public.catalog_brands where slug='fixture-a';
      insert into public.catalog_product_variants(product_id, slug, name, gtin)
        select id, 'v1', 'Variant only', '04006381333931' from public.catalog_products where slug='unit-c';
      set role authenticated;`);
    assert.match(sql, /begin read only;/i);
    assert.match(sql, /set local statement_timeout/i);
    assert.match(sql, /rollback;/i);
    const results = (await db.exec(sql)).flatMap((part) => part.rows ?? []);
    assert.deepEqual(results, [{
      product_count: baseline.product_count + 5, brand_count: baseline.brand_count + 2,
      products_with_direct_codes: baseline.products_with_direct_codes + 3,
      products_with_variant_codes_only: baseline.products_with_variant_codes_only + 1,
      products_without_supported_codes: baseline.products_without_supported_codes + 1,
      distinct_products_with_an_unambiguous_direct_code: baseline.distinct_products_with_an_unambiguous_direct_code + 1,
      direct_code_collisions: baseline.direct_code_collisions + 1,
      within_brand_code_collisions: baseline.within_brand_code_collisions, product_code_indexes_present: true,
    }]);
    assert.doesNotMatch(JSON.stringify(results), /012345678905|fixture wording|unit-e|04006381333931/);
  } finally { await db.close(); }
});
