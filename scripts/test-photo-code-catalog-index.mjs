import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { catalogTradeItemForms } from "../lib/catalogTradeItemCode.ts";

const code = "012345678905";
const forms = catalogTradeItemForms(code);
const schema = new URL("../supabase/migrations/20260913_add_canonical_product_catalog.sql", import.meta.url);

// SQL equivalent of the bounded PostgREST reads in findIndexedPhotoProduct.
// The browser harness separately checks the exact public API query and UI.
const lookup = (field, count = forms.length) => {
  assert.ok(["gtin", "upc"].includes(field));
  const placeholders = Array.from({ length: count }, (_, i) => "$" + (i + 1)).join(", ");
  return `select p.id, p.brand_id, p.name, p.${field}, b.slug, c.slug as category
    from public.catalog_products p
    join public.catalog_brands b on b.id = p.brand_id
    left join public.catalog_subcategories s on s.id = p.subcategory_id
    left join public.catalog_categories c on c.id = s.category_id
    where p.${field} in (${placeholders}) order by p.id limit 4`;
};

test("photo barcode uses bounded public product indexes in the local catalog schema", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create table public.products (id uuid primary key);
      create table public.test_private_post_drafts (secret text);
      insert into public.test_private_post_drafts values ('not catalog data');`);
    await db.exec(await readFile(schema, "utf8"));
    await db.exec(`
      insert into public.catalog_brands(slug,name) values ('fixture-audio','Fixture Audio'), ('fixture-garage','Fixture Garage');
      insert into public.catalog_products(brand_id, subcategory_id, slug, name, gtin, upc)
        select b.id, s.id, 'fixture-indexed-speaker', 'Fixture Speaker', '00012345678905', '012345678905'
        from public.catalog_brands b, public.catalog_subcategories s where b.slug='fixture-audio' and s.slug='audio';
      insert into public.catalog_products(brand_id, slug, name, gtin, upc)
        select b.id, 'filler-'||n, 'Synthetic Catalog Product '||n,
          '9000'||lpad(n::text,10,'0'), lpad(n::text,12,'9')
        from public.catalog_brands b cross join generate_series(1, 12000) n where b.slug='fixture-garage';
      insert into public.catalog_product_variants(product_id, slug, name, gtin)
        select id, 'fixture-variant', 'Variant without a direct product code', '04006381333931'
        from public.catalog_products where slug='filler-1';
      analyze public.catalog_products;
      set role authenticated;`);
    const { rows: gtin } = await db.query(lookup("gtin"), forms);
    const { rows: upc } = await db.query(lookup("upc"), forms);
    assert.equal(gtin.length, 1);
    assert.equal(upc.length, 1);
    assert.equal(gtin[0].id, upc[0].id, "two spellings in different indexes still name the same product");
    assert.equal(gtin[0].slug, "fixture-audio");
    assert.equal(gtin[0].category, "electronics");
    const variantOnly = catalogTradeItemForms("4006381333931");
    assert.equal((await db.query(lookup("gtin", variantOnly.length), variantOnly)).rows.length, 0,
      "global exact resolution deliberately won't infer a product from a variant-only code");
    for (const field of ["gtin", "upc"]) {
      const { rows } = await db.query("explain (format json) " + lookup(field), forms);
      const plan = JSON.stringify(rows);
      assert.match(plan, new RegExp(`catalog_products_${field}_idx`), `${field} uses its indexed catalog column`);
      assert.doesNotMatch(plan, /catalog_product_variants|test_private_post_drafts/);
    }
    await assert.rejects(db.query("select * from public.test_private_post_drafts"), { code: "42501" });
    await assert.rejects(db.query("update public.catalog_products set name = 'Unauthorised change'"), { code: "42501" });
    await db.exec(`reset role;
      insert into public.catalog_products(brand_id, slug, name, upc)
        select id, 'collision-'||n, 'Synthetic code collision '||n, '012345678905'
        from public.catalog_brands cross join generate_series(1,8) n where slug='fixture-garage';
      set role authenticated;`);
    assert.equal((await db.query(lookup("upc"), forms)).rows.length, 4, "collision reads stay capped and can't imply uniqueness");
  } finally {
    await db.close();
  }
});
