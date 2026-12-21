import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const sql = readFileSync(new URL("./staging-food-drink-review-readiness.sql", import.meta.url), "utf8");
const read = async (db) => {
  const results = await db.exec(sql);
  return results.flatMap((result) => result.rows)[0];
};

test("the review inventory handles absent tables without printing application data", async (t) => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  const got = await read(db);
  assert.equal(got.products_present, false);
  assert.equal(got.moderation_present, false);
  assert.equal(got.products_rls_enabled, null);
  assert.equal(got.authenticated_review_field_insert_grant, null);
  assert.equal(got.review_field_count, 0);
  assert.match(sql, /begin transaction read only;/i);
});

test("restrictive read policy counts and inherited client review-field grants stay distinct", async (t) => {
  const db = new PGlite("memory://");
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role review_fixture_writer;
    grant review_fixture_writer to authenticated;
    create table public.products (id integer, title text);
    create table public.product_moderation (id integer, status text, is_hidden boolean, is_blurred boolean, private_note text);
    insert into public.products values (1, 'PRIVATE_SYNTHETIC_TITLE');
    insert into public.product_moderation values (1, 'pending', false, false, 'PRIVATE_SYNTHETIC_REVIEW');
    alter table public.products enable row level security;
    alter table public.product_moderation enable row level security;
    create policy mock_open on public.products for select using (true);
    create policy mock_restrict on public.products as restrictive for select using (false);
    create policy mock_insert_only on public.products as restrictive for insert with check (false);
    grant insert (status) on public.product_moderation to review_fixture_writer;
    grant update (private_note) on public.product_moderation to authenticated;
  `);
  const got = await read(db);
  assert.deepEqual(got, {
    products_present: true,
    moderation_present: true,
    products_rls_enabled: true,
    moderation_rls_enabled: true,
    review_field_count: 3,
    restrictive_listing_read_policy_count: 1,
    restrictive_moderation_read_policy_count: 0,
    authenticated_review_field_insert_grant: true,
    authenticated_review_field_update_grant: false,
    anon_review_field_insert_grant: false,
    anon_review_field_update_grant: false,
  });
  assert.doesNotMatch(JSON.stringify(got), /PRIVATE_SYNTHETIC/);
  await db.exec("grant update on public.product_moderation to authenticated");
  assert.equal((await read(db)).authenticated_review_field_update_grant, true);
});
