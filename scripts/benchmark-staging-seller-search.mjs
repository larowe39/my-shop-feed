import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const args = process.argv.slice(2);
if (args.length > 1 || args.some((arg) => arg !== "--quick")) {
  throw new Error("Usage: node scripts/benchmark-staging-seller-search.mjs [--quick]");
}
// No database URL, network calls, or real user data: this always runs in memory.
const db = new PGlite("memory://");
const sizes = args.length ? [1000, 10000] : [1000, 10000, 50000, 100000];
const runs = args.length ? 3 : 12;
const viewer = "20000000-0000-4000-8000-000000000001";
const anchor = "20000000-0000-4000-8000-000000000002";
const blocked = "20000000-0000-4000-8000-000000000003";
const cases = [
  ["exact accented name", "cafe noel", (rows) => rows[0]?.user_id === anchor],
  ["narrow substring", "noel studio", (rows) => rows.length > 0],
  ["broad two letters", "ca", (rows) => rows.length === 20],
  ["no match", "zzzz impossible 8312", (rows) => rows.length === 0],
];
function quantile(samples, p) {
  const sorted = [...samples].sort((a,b) => a-b);
  return Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(2));
}
try {
  await db.exec(`
    create role authenticated nologin;
    create role anon nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
  `);
  for (const name of ["20260911_add_user_profiles_and_follows.sql", "20261218000100_add_seller_blocks.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8"));
  }
  await db.exec(`
    grant select on public.user_profiles to authenticated;
    insert into auth.users(id) values ('${viewer}'), ('${anchor}'), ('${blocked}');
    insert into public.user_profiles(user_id,display_name,bio) values
      ('${anchor}','Café Noël','Anchor'),
      ('${blocked}','Café Noël Studio Blocked','Fixture');
    insert into public.seller_blocks(viewer_id,seller_id) values ('${viewer}','${blocked}');
  `);
  const install = await readFile(new URL("./staging/search-sellers-by-name.sql", import.meta.url), "utf8");
  await db.exec(install.replace("REPLACE_WITH_STAGING_ACK", "PENCHANT-SELLER-SEARCH:vmyxehlsuxkgfebbbzmv"));
  const query = "select * from public.search_sellers_by_name($1)";
  let previous = 2;
  let lastPlan;
  const metrics = [];
  for (const size of sizes) {
    // Build rows in a single set-based statement; setup is outside timed queries.
    await db.query(`
      with seed as (
        select n, ('10000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid as id
        from generate_series($1::int,$2::int) n
      ), users as (
        insert into auth.users (id) select id from seed returning id
      )
      insert into public.user_profiles (user_id,display_name,bio)
      select s.id,
        case when s.n % 500 = 0 then 'Acme Café Noël Studio '
             when s.n % 3 = 0 then 'Café du Marché '
             when s.n % 3 = 1 then 'Atelier Étoile '
             else 'Jardin Lumière ' end || s.n,
        'Synthetic storefront sample ' || s.n
      from seed s join users u using (id)
    `, [previous + 1,size]);
    previous = size;
    await db.exec("analyze public.user_profiles; analyze public.seller_blocks; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[viewer]);
    const samples = new Map(cases.map(([label]) => [label, []]));
    for (let i=-1;i<runs;i++) {
      // One warmup, followed by interleaved samples so one query is not favored.
      for (const [label,search,expected] of cases) {
        const start = performance.now();
        const { rows } = await db.query(query,[search]);
        const elapsed = performance.now() - start;
        assert.ok(expected(rows), label);
        assert.ok(rows.length <= 20 && !rows.some((row) => row.user_id === blocked));
        if (i >= 0) samples.get(label).push(elapsed);
      }
    }
    for (const [name,values] of samples) {
      const row = { sellers:size, query:name, samples:runs, median_ms:quantile(values,0.5),
        p90_ms:quantile(values,0.9) };
      metrics.push(row);
      console.log(JSON.stringify(row));
    }
    // PL/pgSQL EXPLAIN exposes only its outer Function Scan. Run the same
    // query body separately for useful plan evidence, not a second timing.
    if (size === sizes.at(-1)) {
      const body = install.split("  with normalized_profiles as (")[1].split("  limit 20;")[0];
      const inner = ("with normalized_profiles as (" + body + " limit 20")
        .replace(/\bviewer\b/g, `'${viewer}'::uuid`)
        .replace(/\bneedle\b/g, "'cafe noel'");
      lastPlan = (await db.query("explain (costs off) " + inner)).rows;
    }
    await db.exec("reset role");
  }
  console.log(JSON.stringify({ postgres: (await db.query("show server_version")).rows[0].server_version,
    runtime:"PGlite in-memory, one authenticated connection", plan:lastPlan }));
} finally {
  await db.close();
}
