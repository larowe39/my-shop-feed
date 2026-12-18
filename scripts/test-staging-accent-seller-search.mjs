import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const compare = process.env.PENCHANT_TEST_SELLER_INDEX === "1";

const id = i => `10000000-0000-4000-8000-${String(i).padStart(12,"0")}`;
const names = [
  "Café Noël", "Cafe\u0301 Noe\u0308l Studio", "At Café Noël", "Café Noël Secret",
  "100% East", "100 Percent", "AC_Market", "AC Market", "Only \\ Shop",
  "ACME_Market", "ACME Market", "Only Plain Shop", "Élan Design", "São Paulo",
];
test("literal accent-folded seller search uses invoker RLS and viewer block preference", async (t) => {
  const db = new PGlite("memory://", compare ? { extensions: { pg_trgm } } : undefined);
  t.after(() => db.close());
  await db.exec(`
    create role authenticated nologin; create role anon nologin;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to anon,authenticated;
  `);
  for (const migration of ["20260911_add_user_profiles_and_follows.sql", "20261218000100_add_seller_blocks.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  await db.exec(`
    grant select on public.user_profiles to authenticated;
    create policy synthetic_hidden_profile on public.user_profiles
      as restrictive for select to authenticated using (display_name <> 'Café Noël Secret');
  `);
  const all = names.concat(Array.from({ length: 25 }, (_, i) => `Crowd Seller ${String(i).padStart(2, "0")}`));
  for (const [n, name] of all.entries()) {
    await db.query("insert into auth.users(id) values ($1)", [id(n + 1)]);
    await db.query("insert into public.user_profiles(user_id,display_name) values ($1,$2)", [id(n + 1), name]);
  }
  await db.exec(`insert into auth.users(id) values ('${id(100)}'),('${id(101)}'),('${id(102)}');
    insert into public.seller_blocks(viewer_id,seller_id) values ('${id(100)}','${id(2)}'),('${id(101)}','${id(3)}');`);
  const sql = await readFile(new URL("./staging/search-sellers-by-name.sql", import.meta.url), "utf8");
  await assert.rejects(db.exec(sql), /Confirm exact/);
  await db.exec("rollback");
  await db.exec(sql.replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-SELLER-SEARCH:vmyxehlsuxkgfebbbzmv"));
  if (compare) {
    const prototype = await readFile(new URL("./staging/prototype-seller-search-index.sql", import.meta.url), "utf8");
    await assert.rejects(db.exec(prototype), /disposable/i);
    await db.exec("rollback");
    await db.exec("set penchant.seller_search_prototype = 'disposable-local-only'");
    await db.exec(prototype);
  }
  await db.exec("set role authenticated");
  const as = async i => db.query("select set_config('request.jwt.claim.sub',$1,false)", [id(i)]);
  const search = async q => {
    const base = (await db.query("select * from public.search_sellers_by_name($1)", [q])).rows;
    if (compare) {
      const indexed = (await db.query("select * from public.search_sellers_by_name_indexed($1)", [q])).rows;
      assert.deepEqual(indexed, base, `indexed differs for ${String(q)}`);
    }
    return base;
  };
  const display = async q => (await search(q)).map(r => r.display_name);
  await as(102); // unblocked authenticated fixture claim
  assert.deepEqual(await display("  CAFE NOEL  "), names.slice(0, 3));
  assert.deepEqual(await display("café Noël"), names.slice(0, 3));
  assert.deepEqual(await display("Cafe\u0301 Noe\u0308l"), names.slice(0, 3));
  assert.deepEqual(Object.keys((await search("Cafe Noel"))[0]), ["user_id", "display_name", "avatar_url", "bio"]);
  assert.deepEqual(await display("100%"), ["100% East"]);
  assert.deepEqual(await display("ac_"), ["AC_Market"]);
  assert.deepEqual(await display("y \\"), ["Only \\ Shop"]);
  assert.deepEqual(await display("ë"), []);
  assert.deepEqual(await display("x".repeat(81)), []);
  assert.deepEqual(await display(" ".repeat(80) + "ca"), []);
  assert.deepEqual(await display("   "), []);
  assert.deepEqual(await display(null), []);
  assert.deepEqual(await display("crowd"), all.slice(names.length, names.length + 20));

  if (compare) {
    // Three or more ASCII letters select the indexed path. These specifically
    // exercise escaping rather than only the original short-query fallback.
    assert.deepEqual(await display("acme_market"), ["ACME_Market"]);
    assert.deepEqual(await display("only " + String.fromCharCode(92)), ["Only " + String.fromCharCode(92) + " Shop"]);
    assert.deepEqual(await display("elan design"), ["Élan Design"]);
    for (const input of ["%%", "__", "São", "sao paulo", "äç", "no-seller", null]) await search(input);
  }

  await as(100);
  assert.deepEqual(await display("cafe noel"), [names[0], names[2]]);
  await as(101);
  assert.deepEqual(await display("cafe noel"), [names[0], names[1]]);
  await db.exec("reset role; set role anon");
  await assert.rejects(search("cafe"), /permission denied for function/);
  if (compare) await assert.rejects(db.query("select * from public.search_sellers_by_name_indexed($1)", ["cafe"]), /permission denied for function/);
});
