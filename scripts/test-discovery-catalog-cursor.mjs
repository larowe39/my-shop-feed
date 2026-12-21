import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogMarker, classifyDiscoveryCatalogPage } from "../lib/discoveryCatalogCursor.ts";

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const row = (time,n) => ({ created_at:"2026-12-21T12:00:00."+time+"+00:00",id:id(n) });
test("uses full microseconds, and UUID order for equal timestamps",()=>{
  const result = classifyDiscoveryCatalogPage([row("000002",9), row("000001",9), row("000001",7)],{size:3});
  assert.deepEqual(result,{kind:"more",after:{createdAt:"2026-12-21T12:00:00.000001Z",id:id(7)}});
  assert.deepEqual(classifyDiscoveryCatalogPage([row("000001",6),row("000000",9)],{size:3,after:result.after}),{
    kind:"complete",last:{createdAt:"2026-12-21T12:00:00.000000Z",id:id(9)}
  });
});
test("won't silently advance after duplicate, reordered, null or missing pages",()=>{
  const after = catalogMarker(row("000001",7));
  assert.deepEqual(classifyDiscoveryCatalogPage([row("000001",7)],{size:3,after}),{kind:"retry",reason:"out-of-order"});
  assert.deepEqual(classifyDiscoveryCatalogPage([row("000000",1),row("000001",6)],{size:3,after}),{kind:"retry",reason:"out-of-order"});
  assert.deepEqual(classifyDiscoveryCatalogPage([{id:id(2),created_at:null}],{size:3,after}),{kind:"retry",reason:"invalid-boundary"});
  assert.deepEqual(classifyDiscoveryCatalogPage([],{size:3,after,hasMore:true}),{kind:"retry",reason:"invalid-boundary"});
  assert.deepEqual(classifyDiscoveryCatalogPage([],{size:3,after}),{kind:"complete",last:after});
});
test("normalizes equivalent UTC formats without accepting rounded or impossible dates",()=>{
  assert.equal(catalogMarker({created_at:"2026-12-21T12:00:00Z",id:id(1)}).createdAt,"2026-12-21T12:00:00.000000Z");
  assert.equal(catalogMarker({created_at:"2026-02-30T12:00:00Z",id:id(1)}),null);
  assert.equal(catalogMarker({created_at:"2026-12-21T12:00:00.0000001Z",id:id(1)}),null);
  assert.deepEqual(classifyDiscoveryCatalogPage([row("000000",6)],{size:3,after:{
    createdAt:"2026-12-21T12:00:00+00:00",id:id(7),
  }}), {kind:"complete",last:{createdAt:"2026-12-21T12:00:00.000000Z",id:id(6)}});
  assert.throws(()=>classifyDiscoveryCatalogPage([],{size:201}),RangeError);
});
test("advances through more than one default-size result without skipping tied photos",()=>{
  const all = Array.from({length:1205},(_,i)=>row("000001",1205-i));
  const seen=[];
  let cursor;
  while(true){
    const eligible = !cursor ? all : all.filter((x)=>x.id < cursor.id);
    const page = eligible.slice(0,120);
    const next = classifyDiscoveryCatalogPage(page,{size:120,after:cursor,hasMore:eligible.length>page.length});
    assert.notEqual(next.kind,"retry");
    seen.push(...page.map(x=>x.id));
    if(next.kind==="complete") break;
    cursor=next.after;
  }
  assert.deepEqual(seen,all.map(x=>x.id));
  assert.equal(new Set(seen).size,1205);
});
