import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migrations = [
  "20261002_add_taste_onboarding.sql",
  "20261005_repair_taste_onboarding_event_authority.sql",
  "20261220000200_allow_optional_taste_setup.sql",
];
const id = (n) => "aaaaaaaa-0000-4000-8000-" + String(n).padStart(12, "0");

test("optional taste setup works on empty inventory without events, and cannot overwrite completed preferences", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; grant usage on schema auth to authenticated;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
      create table user_profiles (user_id uuid primary key, display_name text);
      create table products (id uuid primary key);
      create table user_events (user_id uuid, session_id text, event_type text, category text, product_id uuid, metadata jsonb);
      alter table user_events enable row level security;
      create policy "Users can record their own non-state events" on user_events for insert to authenticated
        with check (auth.uid()=user_id);`);
    const old = id(1);
    const viewer = id(2);
    const picks = id(3);
    const other = id(4);
    await db.query("insert into auth.users values ($1)", [old]);
    for (const migration of migrations) {
      await db.exec(readFileSync(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
    }
    await db.exec("grant select, insert, update on public.user_taste_onboarding to authenticated;");
    await db.query("insert into auth.users values ($1),($2),($3)", [viewer, picks, other]);
    await db.query("insert into public.user_taste_onboarding (user_id,version,status,selected_categories) values ($1,1,'in_progress',$2)", [viewer, '["home"]']);
    const withRole = (role, caller, sql, params = []) => db.transaction(async (tx) => {
      await tx.exec(role === "anon" ? "set local role anon" : "set local role authenticated");
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [caller]);
      return tx.query(sql, params);
    });
    const skip = "select public.skip_taste_setup() as done";
    await assert.rejects(withRole("anon", "", skip), { code: "42501" });
    await assert.rejects(withRole("authenticated", "", skip), { code: "42501" });
    await assert.rejects(withRole("authenticated", old, skip), { code: "42501" });
    assert.equal((await withRole("authenticated", viewer, skip)).rows[0].done, true);
    assert.equal((await withRole("authenticated", viewer, skip)).rows[0].done, true);
    const state = (person) => db.query("select status, selected_categories, selected_product_ids, completed_at from public.user_taste_onboarding where user_id=$1", [person]);
    const [{ status, selected_categories, selected_product_ids, completed_at }] = (await state(viewer)).rows;
    assert.deepEqual({ status, selected_categories, selected_product_ids },
      { status: "completed", selected_categories: [], selected_product_ids: [] });
    assert.ok(completed_at);
    assert.deepEqual((await state(other)).rows, []);
    assert.deepEqual((await withRole("authenticated", viewer, "select * from public.user_taste_onboarding where user_id=$1", [other])).rows, []);
    assert.deepEqual((await db.query("select * from public.user_events")).rows, []);
    const downgrade = await withRole("authenticated", viewer,
      "update public.user_taste_onboarding set status='in_progress' where user_id=$1 returning status", [viewer]);
    assert.deepEqual(downgrade.rows, []);
    assert.equal((await state(viewer)).rows[0].status, "completed");

    const productIds = [11, 12, 13, 14, 15].map(id);
    for (const productId of productIds) await db.query("insert into products values ($1)", [productId]);
    await withRole("authenticated", picks, "select public.complete_taste_onboarding($1,$2,$3)",
      [picks, JSON.stringify(["fashion", "home", "electronics"]), JSON.stringify(productIds)]);
    const before = (await state(picks)).rows;
    const events = (await db.query("select * from user_events")).rows;
    assert.equal(events.length, 9);
    assert.equal((await withRole("authenticated", picks, skip)).rows[0].done, true);
    assert.deepEqual((await state(picks)).rows, before);
    assert.deepEqual((await db.query("select * from user_events")).rows, events);
  } finally {
    await db.close();
  }
});
