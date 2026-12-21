import assert from "node:assert/strict";
import { test } from "node:test";
import { makeDiscoveryPageReader } from "../lib/discoveryCatalogPageAdapter.ts";

const row = n => ({ id:"00000000-0000-4000-8000-"+String(n).padStart(12,"0"), created_at:"2026-12-21T13:05:12.123456Z" });
const url = "http://127.0.0.1:47318";
const viewer = name => ({ viewerId:name,token:"synthetic-session-"+name });
test("reads a bounded photo-only window using the current viewer and never writes",async()=>{
 const calls=[];
 const p=makeDiscoveryPageReader(url,"fixture-publishable","a",{readSession:async()=>viewer("a")},async (u,opts)=>{
   calls.push([u,opts]);return new Response(JSON.stringify([row(5),row(4),row(3)]));
 });
 assert.deepEqual(await p({size:2,signal:new AbortController().signal}),{rows:[row(5),row(4)],hasMore:true});
 assert.equal(calls.length,1);const [u,opts]=calls[0];
 assert.equal(u.origin,url); assert.equal(u.pathname,"/rest/v1/products");
 assert.equal(u.searchParams.get("limit"),"3"); assert.equal(opts.method,"GET");
 assert.equal(opts.redirect,"error"); assert.equal(opts.headers.authorization,"Bearer synthetic-session-a");
 assert.ok(!u.href.includes("synthetic-session-a"));
});
test("does not request on the wrong viewer or return a late photo page after account change",async()=>{
 let active=viewer("b"),calls=0;
 const p=makeDiscoveryPageReader(url,"fixture-publishable","a",{readSession:async()=>active},async()=>{
   calls++;active=viewer("b");return new Response(JSON.stringify([row(5)]));
 });
 await assert.rejects(p({size:2,signal:new AbortController().signal}),/Sign in/);assert.equal(calls,0);
 active=viewer("a");
 await assert.rejects(p({size:2,signal:new AbortController().signal}),/expired/);assert.equal(calls,1);
});
test("does not repeat reads after abort or publish the server's raw error",async()=>{
 const p=makeDiscoveryPageReader(url,"fixture-publishable","a",{readSession:async()=>viewer("a")},async()=>{
   return new Response(JSON.stringify({ message:"private server details" }), {status:503});
 });
 await assert.rejects(p({size:2,signal:new AbortController().signal}),{message:"Couldn’t load more photos. Try again."});
 const cancel=new AbortController();cancel.abort();
 await assert.rejects(p({size:2,signal:cancel.signal}),/Sign in/);
});
