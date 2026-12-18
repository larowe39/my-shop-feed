import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const fixture = "10000000-0000-4000-8000-000000000001";
const seller = i => `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const stage = "PENCHANT-SELLER-SEARCH-INDEX-TRIAL:vmyxehlsuxkgfebbbzmv";
const sql = name => readFile(new URL(`./staging/${name}.sql`, import.meta.url), "utf8");

test("manual index trial guards, ordered equivalence, fixture scope, and rollback", async t => {
  const db = new PGlite("memory://", { extensions: { pg_trgm } });
  t.after(() => db.close());
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to authenticated;
    insert into auth.users values ('${fixture}','penchant-staging-search-viewer@example.com',null);
  `);
  for (const f of ["20260911_add_user_profiles_and_follows.sql", "20261218000100_add_seller_blocks.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8"));
  }
  await db.exec("grant select on public.user_profiles to authenticated");
  for (const [n, title] of ["Café Noël", "A Café Noël", "Café Noël Studio", "Café Noël Hidden", "100% Goods", "100 Goods", "AC_Market", "AC Market", "Shop\\ East"].entries()) {
    await db.query("insert into auth.users(id) values ($1)", [seller(n + 2)]);
    await db.query("insert into public.user_profiles(user_id,display_name) values ($1,$2)", [seller(n + 2), title]);
  }
  await db.exec(`
    create policy fixture_hidden on public.user_profiles as restrictive for select to authenticated
      using (display_name <> 'Café Noël Hidden');
    insert into public.seller_blocks(viewer_id,seller_id) values ('${fixture}','${seller(4)}');
  `);
  await db.exec((await sql("search-sellers-by-name"))
    .replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-SELLER-SEARCH:vmyxehlsuxkgfebbbzmv"));
  const raw = await sql("install-seller-search-index-trial");
  const install = raw.replace("REPLACE_WITH_STAGING_ACK", stage).replaceAll("REPLACE_WITH_SEARCH_VIEWER_UUID", fixture);
  await assert.rejects(db.exec(raw), /Confirm exact staging project/);
  await db.exec("rollback");
  await assert.rejects(db.exec(install), /confirmed reserved search viewer/);
  await db.exec("rollback; update auth.users set email_confirmed_at=now() where email is not null;");
  await assert.rejects(db.exec(install), /already installed/);
  await db.exec("rollback; create extension pg_trgm;");
  const legacy = async q => (await db.query("select * from public.search_sellers_by_name($1)", [q])).rows;
  const trial = async q => (await db.query("select * from public.search_sellers_by_name_index_trial($1)", [q])).rows;
  const actor = async uid => db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
  await db.exec(install);
  await db.exec("set role authenticated");
  await actor(fixture);
  for (const q of ["cafe noel", "Café Noël", "no", "100%", "ac_", "shop\\", "", "x".repeat(81), null]) {
    assert.deepEqual(await trial(q), await legacy(q));
  }
  assert.deepEqual((await trial("cafe noel")).map(x => x.display_name), ["Café Noël", "A Café Noël"]);
  await actor(seller(8));
  await assert.rejects(trial("cafe noel"), { code: "42501" });
  assert.equal((await legacy("cafe noel")).length, 3);
  await db.exec("reset role; set role anon");
  await assert.rejects(trial("cafe noel"), /permission denied for function/);
  await db.exec("reset role");
  const rollback = await sql("rollback-seller-search-index-trial");
  await assert.rejects(db.exec(rollback), /Confirm exact staging project/);
  await db.exec("rollback");
  await db.exec(rollback.replace("REPLACE_WITH_STAGING_ACK", stage));
  assert.equal((await db.query("select to_regclass('public.penchant_stage_trial_seller_display_trgm') i")).rows[0].i, null);
  assert.equal((await db.query("select count(*)::int n from pg_extension where extname='pg_trgm'")).rows[0].n, 1);
  await db.exec("set role authenticated");
  await actor(fixture);
  assert.equal((await legacy("cafe noel")).length, 2);
  await assert.rejects(trial("cafe noel"), /does not exist/);
});
