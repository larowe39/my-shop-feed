// Local, lossless two-stage reference package. Keep ALL reviewed coarse
// competitors in the signed/trusted directory; fetch only the winning detail
// shard from an explicit local loader. Never use category/brand guesses to
// drop competing coarse rows. No network, photo sharing or runtime activation.
import {VISUAL_REFERENCE_VERSION,visualReferenceSignature,matchLocalVisualReference,type Raster,type ReferenceResult,type VisualReference} from "./localVisualReference.ts";
import {localDetailSignature,confirmLocalDetailSignature,type DetailSignature} from "./localVisualDetailGate.ts";
import {PACKED_VISUAL_VERSION,readPackedCoarseRow,decodePackedDetailPair,type PackedReferenceIndex,type PackedRow} from "./packedVisualReference.ts";
import {isCurrentPhotoReview,type ReviewScope} from "./photoSuggestionReview.ts";
export const SHARDED_VISUAL_VERSION="sharded-packed-visual-v1";
const MAX_ROWS=500,MAX_SHARD_ROWS=50,MAX_DIRECTORY_BYTES=2*1024*1024,MAX_SHARD_BYTES=3*1024*1024;
type CoarseRow=Pick<PackedRow,"referenceKey"|"productKey"|"brand"|"model"|"coarse">&{shard:string};
type ShardDescriptor={id:string;sha256:string;count:number};
type DetailRow=Pick<PackedRow,"referenceKey"|"gx"|"gy">;
export type LocalShard=Readonly<{version:typeof SHARDED_VISUAL_VERSION;id:string;rows:readonly DetailRow[]}>;
export type LocalDirectory=Readonly<{version:typeof SHARDED_VISUAL_VERSION;complete:true;rows:readonly CoarseRow[];shards:readonly ShardDescriptor[]}>;
const digest=/^[a-f0-9]{64}$/;
const token=/^shard-[0-9]{3}$/;
const keys=(value:unknown,expected:string[])=>!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join(",")===[...expected].sort().join(",");
async function hashJson(value:unknown,max:number):Promise<string|null>{
 try{
  if(typeof crypto==="undefined"||!crypto.subtle)return null;
  const bytes=new TextEncoder().encode(JSON.stringify(value));if(bytes.length>max)return null;
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  return [...hash].map(n=>n.toString(16).padStart(2,"0")).join("");
 }catch{return null;}
}
export async function buildShardedVisualReference(index:PackedReferenceIndex){
 if(!index||index.version!==PACKED_VISUAL_VERSION||index.complete!==true||!Array.isArray(index.rows)||index.rows.length<2||index.rows.length>MAX_ROWS)return null;
 const products=new Map<string,PackedRow[]>(),seen=new Set<string>();
 for(const row of index.rows){
  if(!keys(row,["referenceKey","productKey","brand","model","coarse","gx","gy"])||!readPackedCoarseRow(row)||seen.has(row.referenceKey)||!decodePackedDetailPair(row))return null;
  const group=products.get(row.productKey)??[];
  if(group.length>=MAX_SHARD_ROWS||group.some(r=>r.brand!==row.brand||r.model!==row.model))return null;
  seen.add(row.referenceKey);group.push(row);products.set(row.productKey,group);
 }
 if(products.size<2)return null;
 const batches:PackedRow[][]=[];let current:PackedRow[]=[];
 for(const key of [...products.keys()].sort()){
  const group=products.get(key)!.sort((a,b)=>a.referenceKey.localeCompare(b.referenceKey,"en-US"));
  if(current.length+group.length>MAX_SHARD_ROWS){batches.push(current);current=[];}
  current.push(...group);
 }
 if(current.length)batches.push(current);
 const rows:CoarseRow[]=[],shards:ShardDescriptor[]=[],payloads:LocalShard[]=[];
 for(let i=0;i<batches.length;i++){
  const id="shard-"+String(i+1).padStart(3,"0"),batch=batches[i];
  const payload:LocalShard={version:SHARDED_VISUAL_VERSION,id,rows:batch.map(({referenceKey,gx,gy})=>({referenceKey,gx,gy}))};
  const sha256=await hashJson(payload,MAX_SHARD_BYTES);if(!sha256)return null;
  shards.push({id,sha256,count:batch.length});payloads.push(payload);
  for(const {referenceKey,productKey,brand,model,coarse} of batch)rows.push({referenceKey,productKey,brand,model,coarse,shard:id});
 }
 const directory:LocalDirectory={version:SHARDED_VISUAL_VERSION,complete:true,rows,shards};
 const directorySha256=await hashJson(directory,MAX_DIRECTORY_BYTES);
 return directorySha256?{directory,directorySha256,payloads}:null;
}
type ValidDirectory={rows:VisualReference[];byId:Map<string,ShardDescriptor>;refsByShard:Map<string,Set<string>>;shardByProduct:Map<string,string>};
function validateDirectory(directory:LocalDirectory):ValidDirectory|null{
 if(!keys(directory,["version","complete","rows","shards"])||directory.version!==SHARDED_VISUAL_VERSION||directory.complete!==true||!Array.isArray(directory.rows)||directory.rows.length<2||directory.rows.length>MAX_ROWS||!Array.isArray(directory.shards)||directory.shards.length<1||directory.shards.length>MAX_ROWS)return null;
 const byId=new Map<string,ShardDescriptor>(),refsByShard=new Map<string,Set<string>>(),shardByProduct=new Map<string,string>(),rows:VisualReference[]=[],seen=new Set<string>(),productNames=new Map<string,string>();
 for(const s of directory.shards){
  if(!keys(s,["id","sha256","count"])||!token.test(s.id)||!digest.test(s.sha256)||byId.has(s.id)||!Number.isInteger(s.count)||s.count<1||s.count>MAX_SHARD_ROWS)return null;
  byId.set(s.id,{id:s.id,sha256:s.sha256,count:s.count});refsByShard.set(s.id,new Set());
 }
 for(const r of directory.rows){
  if(!keys(r,["referenceKey","productKey","brand","model","coarse","shard"])||!byId.has(r.shard)||seen.has(r.referenceKey))return null;
  const coarse=readPackedCoarseRow(r);if(!coarse)return null;
  const previous=shardByProduct.get(r.productKey),identity=r.brand+"\0"+r.model;
  if(previous&&previous!==r.shard||productNames.has(r.productKey)&&productNames.get(r.productKey)!==identity)return null;
  seen.add(r.referenceKey);shardByProduct.set(r.productKey,r.shard);productNames.set(r.productKey,identity);refsByShard.get(r.shard)!.add(r.referenceKey);rows.push(coarse);
 }
 if(shardByProduct.size<2||[...byId].some(([id,s])=>refsByShard.get(id)!.size!==s.count))return null;
 return {rows,byId,refsByShard,shardByProduct};
}
// Read-only directory verification for a global paged comparison. The
// returned coarse rows are copies; no detail shard is loaded here.
export async function verifyLocalCoarseDirectory(directory:LocalDirectory,expectedSha256:string):Promise<VisualReference[]|null>{
 if(!digest.test(expectedSha256))return null;
 const metadata=validateDirectory(directory);
 return metadata&&await hashJson(directory,MAX_DIRECTORY_BYTES)===expectedSha256?metadata.rows:null;
}
export type ShardedMatchResult=ReferenceResult|{state:"not-requested"|"stale"|"cancelled"};
export async function matchShardedVisualReference({
 query,directory,expectedSha256,requested,current,explicitlyRequested,signal,readLocalShard,timeoutMs=5000,
}:{
 query:Raster;directory:LocalDirectory;expectedSha256:string;requested:ReviewScope;current:()=>ReviewScope;
 explicitlyRequested:boolean;signal:AbortSignal;readLocalShard:(id:string,signal:AbortSignal)=>Promise<unknown>;timeoutMs?:number;
}):Promise<ShardedMatchResult>{
 if(!explicitlyRequested)return {state:"not-requested"};
 if(signal.aborted)return {state:"cancelled"};
 const live=()=>isCurrentPhotoReview(requested,current())&&!signal.aborted;
 if(!live())return {state:"stale"};
 if(!digest.test(expectedSha256)||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000)return {state:"unavailable"};
 // Validate shape and exact reviewed directory digest before reading a shard.
 const metadata=validateDirectory(directory);
 if(!metadata||await hashJson(directory,MAX_DIRECTORY_BYTES)!==expectedSha256)return {state:"unavailable"};
 if(!live())return {state:signal.aborted?"cancelled":"stale"};
 const signature=visualReferenceSignature(query),detail=localDetailSignature(query);
 if(!signature||!detail)return {state:"none"};
 const match=matchLocalVisualReference(signature,{version:VISUAL_REFERENCE_VERSION,complete:true,rows:metadata.rows});
 if(match.state!=="review")return match;
 const shardId=metadata.shardByProduct.get(match.productKey);
 if(!shardId)return {state:"unavailable"};
 const descriptor=metadata.byId.get(shardId)!,expectedRefs=metadata.refsByShard.get(shardId)!;
 const controller=new AbortController();let cancel!:()=>void,timer:ReturnType<typeof setTimeout>|undefined;
 const cancelled=new Promise<null>(resolve=>{cancel=()=>{controller.abort();resolve(null);};});
 signal.addEventListener("abort",cancel,{once:true});
 try{
  if(!live())return {state:signal.aborted?"cancelled":"stale"};
  const timeout=new Promise<null>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(null);},timeoutMs);});
  const raw=await Promise.race([Promise.resolve().then(()=>readLocalShard(shardId,controller.signal)).catch(()=>null),cancelled,timeout]);
  if(!live())return {state:signal.aborted?"cancelled":"stale"};
  if(controller.signal.aborted||!keys(raw,["version","id","rows"]))return {state:"unavailable"};
  const payload=raw as LocalShard;
  if(payload.version!==SHARDED_VISUAL_VERSION||payload.id!==shardId||!Array.isArray(payload.rows)||payload.rows.length!==descriptor.count)return {state:"unavailable"};
  // Snapshot bounded strings before awaiting the digest. An injected loader
  // must not be able to mutate a descriptor or payload after verification.
  const snapshot:DetailRow[]=[];
  for(const row of payload.rows){
   if(!keys(row,["referenceKey","gx","gy"])||typeof row.referenceKey!=="string"||!expectedRefs.has(row.referenceKey)||
    typeof row.gx!=="string"||typeof row.gy!=="string"||row.gx.length>21848||row.gy.length>21848)return {state:"unavailable"};
   snapshot.push({referenceKey:row.referenceKey,gx:row.gx,gy:row.gy});
  }
  const sealed={version:SHARDED_VISUAL_VERSION,id:shardId,rows:snapshot};
  if(await hashJson(sealed,MAX_SHARD_BYTES)!==descriptor.sha256||controller.signal.aborted)return {state:"unavailable"};
  if(!live())return {state:signal.aborted?"cancelled":"stale"};
  const seen=new Set<string>(),winning=new Set(metadata.rows.filter(r=>r.productKey===match.productKey).map(r=>r.referenceKey));
  const details:DetailSignature[]=[];
  for(const row of snapshot){
   if(!expectedRefs.has(row.referenceKey)||seen.has(row.referenceKey))return {state:"unavailable"};
   seen.add(row.referenceKey);
   // Validate all rows in the selected shard; detail only ever confirms the
   // already unique global coarse winner, never selects a different model.
   const candidate=decodePackedDetailPair(row);if(!candidate)return {state:"unavailable"};
   if(winning.has(row.referenceKey))details.push(candidate);
  }
  if(seen.size!==expectedRefs.size||details.length!==winning.size)return {state:"unavailable"};
  if(!live())return {state:signal.aborted?"cancelled":"stale"};
  if(controller.signal.aborted)return {state:"unavailable"};
  return details.some(candidate=>confirmLocalDetailSignature(detail,candidate))?match:{state:"none"};
 }finally{if(timer!==undefined)clearTimeout(timer);signal.removeEventListener("abort",cancel);controller.abort();}
}
