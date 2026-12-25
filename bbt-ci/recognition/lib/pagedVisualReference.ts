// Experimental complete global comparison over the entire reviewed cohort.
// Every coarse page is checked before unique review; no partial/early winner,
// no arbitrary brand prefilter, no default network or photo transmission.
import {createCoarseReferenceAccumulator,visualReferenceSignature,type Raster} from "./localVisualReference.ts";
import {buildShardedVisualReference,verifyLocalCoarseDirectory,matchShardedVisualReference,type LocalDirectory,type LocalShard,type ShardedMatchResult} from "./shardedVisualReference.ts";
import type {PackedReferenceIndex} from "./packedVisualReference.ts";
import {isCurrentPhotoReview,type ReviewScope} from "./photoSuggestionReview.ts";
export const PAGED_VISUAL_VERSION="paged-packed-visual-v1";
const MAX_PAGES=20,MAX_REFERENCES=5000,MAX_PAGE_ROWS=500;
type PageDescriptor={id:string;sha256:string;references:number;products:number};
export type PagedVisualDirectory=Readonly<{version:typeof PAGED_VISUAL_VERSION;complete:true;references:number;products:number;pages:readonly PageDescriptor[]}>;
const ID=/^page-[0-9]{3}$/,SHA=/^[a-f0-9]{64}$/;
const keys=(v:unknown,k:string[])=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join(",")===[...k].sort().join(",");
async function hash(value:unknown){
 try{const bytes=new TextEncoder().encode(JSON.stringify(value));if(bytes.length>16384||typeof crypto==="undefined"||!crypto.subtle)return null;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
 }catch{return null;}
}
// Operator/fixture package only. Products must not be split between pages:
// any one winning product's full reviewed views are in its own page/shard.
export async function buildPagedVisualReference(indexes:readonly PackedReferenceIndex[]){
 if(!Array.isArray(indexes)||indexes.length<1||indexes.length>MAX_PAGES)return null;
 const products=new Set<string>(),refs=new Set<string>(),pages:PageDescriptor[]=[],payloads:{id:string;directory:LocalDirectory;shards:readonly LocalShard[]}[]=[];
 for(let i=0;i<indexes.length;i++){
  const bundle=await buildShardedVisualReference(indexes[i]);if(!bundle)return null;
  const pageProducts=new Set(bundle.directory.rows.map(r=>r.productKey));
  if([...pageProducts].some(p=>products.has(p)))return null;
  for(const r of bundle.directory.rows){if(refs.has(r.referenceKey))return null;refs.add(r.referenceKey);}
  for(const p of pageProducts)products.add(p);
  if(refs.size>MAX_REFERENCES)return null;
  const id="page-"+String(i+1).padStart(3,"0");
  pages.push({id,sha256:bundle.directorySha256,references:bundle.directory.rows.length,products:pageProducts.size});
  payloads.push({id,directory:bundle.directory,shards:bundle.payloads});
 }
 const directory:PagedVisualDirectory={version:PAGED_VISUAL_VERSION,complete:true,references:refs.size,products:products.size,pages};
 const directorySha256=await hash(directory);return directorySha256?{directory,directorySha256,payloads}:null;
}
function validDirectory(d:PagedVisualDirectory){
 if(!keys(d,["version","complete","references","products","pages"])||d.version!==PAGED_VISUAL_VERSION||d.complete!==true||
  !Number.isInteger(d.references)||d.references<2||d.references>MAX_REFERENCES||!Number.isInteger(d.products)||d.products<2||d.products>d.references||
  !Array.isArray(d.pages)||d.pages.length<1||d.pages.length>MAX_PAGES)return false;
 const seen=new Set<string>();let refs=0,products=0;
 for(const p of d.pages){
  if(!keys(p,["id","sha256","references","products"])||!ID.test(p.id)||!SHA.test(p.sha256)||seen.has(p.id)||
   !Number.isInteger(p.references)||p.references<2||p.references>MAX_PAGE_ROWS||!Number.isInteger(p.products)||p.products<2||p.products>p.references)return false;
  seen.add(p.id);refs+=p.references;products+=p.products;
 }
 return refs===d.references&&products===d.products;
}
export async function matchPagedVisualReference({
 query,directory,expectedSha256,requested,current,explicitlyRequested,signal,readLocalDirectory,readLocalShard,timeoutMs=18000,
}:{
 query:Raster;directory:PagedVisualDirectory;expectedSha256:string;requested:ReviewScope;current:()=>ReviewScope;
 explicitlyRequested:boolean;signal:AbortSignal;readLocalDirectory:(id:string,signal:AbortSignal)=>Promise<LocalDirectory>;
 readLocalShard:(pageId:string,shardId:string,signal:AbortSignal)=>Promise<unknown>;timeoutMs?:number;
}):Promise<ShardedMatchResult>{
 if(explicitlyRequested!==true)return {state:"not-requested"};
 if(signal.aborted)return {state:"cancelled"};
 if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
 if(!validDirectory(directory)||!SHA.test(expectedSha256)||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)return {state:"unavailable"};
 const snapshot:PagedVisualDirectory={version:PAGED_VISUAL_VERSION,complete:true,references:directory.references,products:directory.products,pages:directory.pages.map(p=>({...p}))};
 if(await hash(snapshot)!==expectedSha256)return {state:"unavailable"};
 const sig=visualReferenceSignature(query);if(!sig)return {state:"none"};
 const querySnapshot={width:query.width,height:query.height,rgba:new Uint8ClampedArray(query.rgba)};
 const accumulator=createCoarseReferenceAccumulator(sig,snapshot.references),owners=new Map<string,string>(),controller=new AbortController();
 let cancel!:()=>void,timer:ReturnType<typeof setTimeout>|undefined;
 const cancelled=new Promise<null>(resolve=>{cancel=()=>{controller.abort();resolve(null);};});
 const timeout=new Promise<null>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeoutMs);});
 const live=()=>!controller.signal.aborted&&!signal.aborted&&isCurrentPhotoReview(requested,current());
 const retired=():ShardedMatchResult=>signal.aborted?{state:"cancelled"}:!isCurrentPhotoReview(requested,current())?{state:"stale"}:{state:"unavailable"};
 const bound=async<T>(run:()=>Promise<T>):Promise<T|null>=>Promise.race([Promise.resolve().then(()=>live()?run():null).catch(()=>null),cancelled,timeout]);
 signal.addEventListener("abort",cancel,{once:true});
 try{
  for(const p of snapshot.pages){
   if(!live())return retired();
   const page=await bound(()=>readLocalDirectory(p.id,controller.signal));if(!page||!live())return retired();
   const coarse=await bound(()=>verifyLocalCoarseDirectory(page,p.sha256));
   if(!coarse||coarse.length!==p.references||!live())return retired();
   const pageProducts=new Set(coarse.map(r=>r.productKey));
   if(pageProducts.size!==p.products||[...pageProducts].some(k=>owners.has(k)))return {state:"unavailable"};
   for(const k of pageProducts)owners.set(k,p.id);
   for(const row of coarse)if(!accumulator.add(row))return {state:"unavailable"};
  }
  if(!live()||owners.size!==snapshot.products)return retired();
  const match=accumulator.finish();if(match.state!=="review")return match;
  const winner=snapshot.pages.find(p=>p.id===owners.get(match.productKey));if(!winner)return {state:"unavailable"};
  // Keep only global scores, not every decoded coarse page. Re-read the
  // winning directory from the local package and verify its digest again.
  const page=await bound(()=>readLocalDirectory(winner.id,controller.signal));
  if(!page||!live())return retired();
  const checked=await bound(()=>matchShardedVisualReference({query:querySnapshot,directory:page,expectedSha256:winner.sha256,requested,current,
    explicitlyRequested:true,signal:controller.signal,readLocalShard:(id,signal)=>readLocalShard(winner.id,id,signal),timeoutMs:Math.min(10000,timeoutMs)}));
  if(!checked||!live())return retired();
  // Never replace global score margin with a narrower page match, even if
  // that page suggests a different model after a stale directory mutation.
  if(checked.state==="review"&&checked.productKey===match.productKey&&checked.brand===match.brand&&checked.model===match.model)return match;
  return checked.state==="none"?checked:{state:"unavailable"};
 }finally{if(timer!==undefined)clearTimeout(timer);signal.removeEventListener("abort",cancel);controller.abort();}
}
