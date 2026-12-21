import assert from "node:assert/strict";
import { test } from "node:test";
import { discoveryCatalogPageQuery, splitDiscoveryCatalogWindow } from "../lib/discoveryCatalogPageQuery.ts";
import { createDiscoveryPageFlow } from "../lib/discoveryCatalogPageFlow.ts";

const id=(n)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const when="2026-12-21T13:00:00.000001Z";
test("query validates its cursor, sends a read-only photo projection, and orders ties",()=>{
  const query=discoveryCatalogPageQuery(2,{id:id(10),createdAt:when});
  assert.equal(query.get("limit"),"3");
  assert.equal(query.get("order"),"created_at.desc,id.desc");
  assert.equal(query.get("created_at"),"not.is.null");
  assert.equal(query.get("or"),`(created_at.lt.${when},and(created_at.eq.${when},id.lt.${id(10)}))`);
  assert.ok(query.get("select").includes("product_moderation("));
  assert.doesNotMatch(query.get("select"),/email|price|url(?<!image_url)/);
  assert.throws(()=>discoveryCatalogPageQuery(2,{id:id(10)+",id.not.is.null",createdAt:when}));
});
test("reads one extra row without skipping it or claiming an empty continuation",async()=>{
 const all=[10,9,8,7].map(n=>({id:id(n),created_at:when}));
 const checked=[];
 const flow=createDiscoveryPageFlow(async ({size,after})=>{
   const query=discoveryCatalogPageQuery(size,after);
   const matching=after?all.filter(r=>r.id<after.id):all;
   checked.push(query.get("limit"));
   return splitDiscoveryCatalogWindow(matching.slice(0,Number(query.get("limit"))),size);
 },()=>true,2);
 flow.reset("tester");
 assert.deepEqual(await flow.next("tester"),{status:"merged",rows:all.slice(0,2),more:true});
 assert.deepEqual(await flow.next("tester"),{status:"merged",rows:all.slice(2,4),more:false});
 assert.deepEqual(await flow.next("tester"),{status:"ignored"});
 assert.deepEqual(checked,["3","3"]);
});
