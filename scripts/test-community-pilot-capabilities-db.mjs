import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const metadataSql = readFileSync(new URL("./staging/read-community-pilot-capabilities.sql", import.meta.url), "utf8");
const migration = (name) => readFileSync(new URL("../supabase/migrations/" + name, import.meta.url), "utf8");

test("schema-only readiness distinguishes older projects, pilot migrations and privilege drift", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as 'select null::uuid';
      create table public.user_profiles (user_id uuid primary key, taste_onboarding_version integer);
      create table public.user_taste_onboarding (
        user_id uuid primary key, version integer, status text, selected_categories jsonb,
        selected_product_ids jsonb, completed_at timestamptz
      );
      alter table public.user_taste_onboarding enable row level security;
      create table public.products (id uuid primary key);`);
    const inspect = async () => {
      const results = await db.exec(metadataSql);
      return results.flatMap((result) => result.rows)[0].community_schema;
    };
    assert.deepEqual(await inspect(), { version: 1, ledgerRls: false, ledgerPrivateTable: false,
      ledgerSignedInIntake: false, optionalTasteSchema: false, photoCaptionSchema: false,
      photoCaptionDirectAnon: false, photoCaptionDirectAuthenticated: false });
    for (const name of [
      "20261220000100_add_private_feedback_ledger.sql",
      "20261220000200_allow_optional_taste_setup.sql",
      "20261220000300_add_photo_post_caption.sql",
    ]) await db.exec(migration(name));
    const good = { version: 1, ledgerRls: true, ledgerPrivateTable: true, ledgerSignedInIntake: true,
      optionalTasteSchema: true, photoCaptionSchema: true, photoCaptionDirectAnon: false,
      photoCaptionDirectAuthenticated: false };
    assert.deepEqual(await inspect(), good);
    await db.exec("grant select (body) on public.feedback_ledger to authenticated");
    assert.deepEqual(await inspect(), { ...good, ledgerPrivateTable: false });
    await db.exec("revoke select (body) on public.feedback_ledger from authenticated");
    await db.exec("grant execute on function public.accept_ledger_feedback(uuid,text,text,text) to anon");
    assert.deepEqual(await inspect(), { ...good, ledgerSignedInIntake: false });
    await db.exec("revoke execute on function public.accept_ledger_feedback(uuid,text,text,text) from anon");
    await db.exec("grant select on public.products to anon; grant select (caption) on public.products to authenticated");
    assert.deepEqual(await inspect(), { ...good, photoCaptionDirectAnon: true, photoCaptionDirectAuthenticated: true });
    await db.exec("revoke select on public.products from anon; revoke select (caption) on public.products from authenticated");
    assert.deepEqual(await inspect(), good);
    await db.exec("alter table public.products drop constraint products_caption_length");
    assert.deepEqual(await inspect(), { ...good, photoCaptionSchema: false });
    assert.equal((await db.query("select count(*)::int as n from public.feedback_ledger")).rows[0].n, 0);
  } finally {
    await db.close();
  }
});
