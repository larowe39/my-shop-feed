import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("the optional caption does not change row visibility or owner-only editing permissions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create table products(id int primary key, owner_id uuid, is_visible bool);
      alter table products enable row level security;
      grant select on products to anon, authenticated;
      grant insert, update on products to authenticated;
      create policy browse on products for select to anon, authenticated using (is_visible);
      create policy own_edit on products for update to authenticated
        using (owner_id = current_setting('fixture.actor', true)::uuid)
        with check (owner_id = current_setting('fixture.actor', true)::uuid);
      insert into products values
        (1,'aaaaaaaa-0000-4000-8000-000000000001',true),
        (2,'aaaaaaaa-0000-4000-8000-000000000001',false);`);
    await db.exec(readFileSync(new URL("../supabase/migrations/20261220000300_add_photo_post_caption.sql", import.meta.url), "utf8"));
    assert.equal((await db.query("select caption from products where id=1")).rows[0].caption, null);
    await db.query("update products set caption=$1 where id=2", ["Hidden text"]);
    await db.exec("set role authenticated");
    await db.query("select set_config('fixture.actor',$1,false)", ["aaaaaaaa-0000-4000-8000-000000000001"]);
    const phrase = "Extra light over the vise.";
    assert.deepEqual((await db.query("update products set caption=$1 where id=1 returning caption", [phrase])).rows, [{ caption: phrase }]);
    await assert.rejects(db.query("update products set caption=$1 where id=1", ["x".repeat(281)]), {code:"23514"});
    await assert.rejects(db.query("update products set caption=$1 where id=1", ["  \n  "]), {code:"23514"});
    await db.query("select set_config('fixture.actor',$1,false)", ["aaaaaaaa-0000-4000-8000-000000000002"]);
    assert.deepEqual((await db.query("update products set caption='not mine' where id=1 returning caption")).rows, []);
    await db.exec("reset role; set role anon");
    assert.deepEqual((await db.query("select id,caption from products order by id")).rows, [{id:1,caption:phrase}]);
    await assert.rejects(db.query("update products set caption='no' where id=1"), {code:"42501"});
  } finally {
    await db.close();
  }
});
