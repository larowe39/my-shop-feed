import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const seller = "10000000-0000-4000-8000-000000000001";
const viewer = "10000000-0000-4000-8000-000000000002";
const secondViewer = "10000000-0000-4000-8000-000000000003";
const thirdViewer = "10000000-0000-4000-8000-000000000004";
const listing = "20000000-0000-4000-8000-000000000001";

const paths = [
  "./fixtures/beta-db-bootstrap.sql",
  "../supabase/migrations/20260913_add_product_moderation_and_reports.sql",
  "../supabase/migrations/20261218000100_add_seller_blocks.sql",
];

async function createFixture(t) {
  // Never accept a database URL/path or use application environment variables.
  const db = new PGlite("memory://");
  t.after(() => db.close());
  for (const path of paths) {
    await db.exec(await readFile(new URL(path, import.meta.url), "utf8"));
  }
  // Model the existing app-role table privileges required by the reports
  // migration. Hosted project grants are not inferred from this fixture.
  await db.exec(`
    grant insert on public.product_reports to authenticated;
    grant select on public.product_moderation to authenticated;
  `);
  await db.query("insert into auth.users (id) values ($1), ($2), ($3), ($4)", [
    seller, viewer, secondViewer, thirdViewer,
  ]);
  await db.query("insert into public.products (id, user_id) values ($1, $2)", [
    listing, seller,
  ]);
  return db;
}

async function asViewer(db, viewerId, step) {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [viewerId]);
    const current = await tx.query("select auth.uid() as id");
    assert.equal(current.rows[0].id, viewerId);
    return step(tx);
  });
}

async function report(db, viewerId, reason, details = null) {
  const result = await asViewer(db, viewerId, (tx) => tx.query(
    "insert into public.product_reports (product_id, reporter_id, reason, details) values ($1, $2, $3, $4)",
    [listing, viewerId, reason, details],
  ));
  assert.equal(result.affectedRows, 1);
}

async function moderation(db) {
  return (await asViewer(db, viewer, (tx) => tx.query(
    "select status, is_blurred, is_hidden from public.product_moderation where product_id = $1",
    [listing],
  ))).rows;
}

test("stores authenticated fixture reports and blurs after three distinct reporters", async (t) => {
  const db = await createFixture(t);
  await report(db, viewer, "spam", "Synthetic report note");
  const first = await db.query("select product_id, reporter_id, reason, details from public.product_reports");
  assert.deepEqual(first.rows, [{
    product_id: listing, reporter_id: viewer, reason: "spam", details: "Synthetic report note",
  }]);
  await report(db, viewer, "other");
  await report(db, secondViewer, "spam");
  assert.deepEqual(await moderation(db), []);
  await report(db, thirdViewer, "spam");
  assert.deepEqual(await moderation(db), [{ status: "blurred", is_blurred: true, is_hidden: false }]);

  await db.query("delete from public.products where id = $1", [listing]);
  assert.deepEqual(await moderation(db), []);
  assert.deepEqual((await db.query("select product_id from public.product_reports")).rows, []);
});

test("persists a block across transactions, then removes it on unblock", async (t) => {
  const db = await createFixture(t);
  const blocks = async () => (await asViewer(db, viewer, (tx) => tx.query(
    "select viewer_id, seller_id, created_at is not null as has_timestamp from public.seller_blocks",
  ))).rows;
  assert.deepEqual(await blocks(), []);
  const inserted = await asViewer(db, viewer, (tx) => tx.query(
    "insert into public.seller_blocks (viewer_id, seller_id) values ($1, $2)",
    [viewer, seller],
  ));
  assert.equal(inserted.affectedRows, 1);
  assert.deepEqual(await blocks(), [{ viewer_id: viewer, seller_id: seller, has_timestamp: true }]);
  const deleted = await asViewer(db, viewer, (tx) => tx.query(
    "delete from public.seller_blocks where viewer_id = $1 and seller_id = $2",
    [viewer, seller],
  ));
  assert.equal(deleted.affectedRows, 1);
  assert.deepEqual(await blocks(), []);
});
