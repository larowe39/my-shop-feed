import assert from "node:assert/strict";
import { test } from "node:test";
import { createDiscoveryPageFlow } from "../lib/discoveryCatalogPageFlow.ts";
const id = (i) => "00000000-0000-4000-8000-"+String(i).padStart(12,"0");
const row = (i,hidden=false) => ({id:id(i), created_at:"2026-12-21T13:05:12.123456+00:00",hidden});
test("expired responses and concurrent attempts cannot cross an account boundary", async () => {
  let release; let signal;
  const flow = createDiscoveryPageFlow(async (q)=>{
    if (!signal) { signal=q.signal; return await new Promise(resolve=>{release=resolve;}); }
    return {rows:[row(4)],hasMore:false};
  }, r=>!r.hidden, 2);
  flow.reset("account-a");
  const held=flow.next("account-a");
  assert.equal((await flow.next("account-a")).status,"ignored");
  flow.reset("account-b");
  assert.equal(signal.aborted,true);
  release({rows:[row(9)],hasMore:false});
  assert.deepEqual(await held,{status:"stale"});
  assert.equal((await flow.next("account-a")).status,"ignored");
  assert.deepEqual(await flow.next("account-b"),{status:"merged",rows:[row(4)],more:false});
});
test("hidden rows can advance a valid cursor, and retry doesn't skip photos", async () => {
  const requests=[];
  const flow=createDiscoveryPageFlow(async ({after})=>{
    requests.push(after?.id);
    if(requests.length===1)return{rows:[row(5,true),row(4,true)],hasMore:true};
    if(requests.length===2)throw new Error("mock network failure");
    return{rows:[row(3),row(2)],hasMore:false};
  },r=>!r.hidden,2);
  flow.reset("account-a");
  assert.deepEqual(await flow.next("account-a"),{status:"merged",rows:[],more:true});
  assert.deepEqual(await flow.next("account-a"),{status:"retry"});
  assert.deepEqual(await flow.next("account-a"),{status:"merged",rows:[row(3),row(2)],more:false});
  assert.deepEqual(requests,[undefined,id(4),id(4)]);
});
test("a reset while classifying a photo discards the previous viewer's whole page", async () => {
  let switched=false;
  const flow=createDiscoveryPageFlow(async()=>({ rows:[row(8)],hasMore:false }),()=>{
    if(!switched){switched=true;flow.reset("second");}
    return true;
  },2);
  flow.reset("first");
  assert.deepEqual(await flow.next("first"),{status:"stale"});
  assert.deepEqual(await flow.next("second"),{status:"merged",rows:[row(8)],more:false});
});
