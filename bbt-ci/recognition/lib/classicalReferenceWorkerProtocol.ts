// Source-only local geometry worker protocol. A validated descriptor package
// is not a license or production-ready cohort. No URLs, user identities,
// original files, captions, raw OCR, provider requests, or persistent state.
import {CLASSICAL_FEATURE_VERSION,CLASSICAL_PACKED_VERSION,classicalFeatureSignature,createClassicalReferenceEvaluation,unpackClassicalFeatureSignature} from "./classicalFeatureReference.ts";
type PackedRow=Readonly<{productKey:string;referenceKey:string;data:string}>;
export type PackedWorkerIndex=Readonly<{complete:true;version:typeof CLASSICAL_PACKED_VERSION;expectedReferences:number;batches:readonly (readonly PackedRow[])[]}>;
export type ClassicalWorkerResult={state:"unavailable"|"none"|"ambiguous"}|{state:"review-only";productKey:string;inliers:number;competitorInliers:number};
const token=(value:unknown):value is string=>typeof value==="string"&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
const exact=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const MAX_REFERENCES=96,MAX_BATCH=12,MAX_BATCHES=32,MAX_PACKED_CHARS=47236;
export const CLASSICAL_WORKER_PATH="/penchant-classical-local-v1/worker.js";
/** Take only a bounded immutable snapshot of the already compact reference
 * package. Neither a late mutation nor a malformed losing page can narrow
 * the cohort. Deep descriptor decoding occurs inside the local worker. */
export function snapshotClassicalWorkerIndex(value:unknown):PackedWorkerIndex|null{
 try{
  if(!exact(value,["complete","version","expectedReferences","batches"])||value.complete!==true||value.version!==CLASSICAL_PACKED_VERSION||
    typeof value.expectedReferences!=="number"||!Number.isInteger(value.expectedReferences)||value.expectedReferences<2||value.expectedReferences>MAX_REFERENCES||
    !Array.isArray(value.batches)||!value.batches.length||value.batches.length>MAX_BATCHES)return null;
  const known=new Set<string>(),products=new Set<string>(),batches:PackedRow[][]=[];let size=0;
  for(const page of value.batches){
   if(!Array.isArray(page)||!page.length||page.length>MAX_BATCH||known.size+page.length>value.expectedReferences)return null;
   const rows:PackedRow[]=[];
   for(const row of page){
    if(!exact(row,["productKey","referenceKey","data"])||!token(row.productKey)||!token(row.referenceKey)||known.has(row.referenceKey)||
      typeof row.data!=="string"||row.data.length<4||row.data.length>MAX_PACKED_CHARS||row.data.length%4!==0||!(/^[A-Za-z0-9+/]+={0,2}$/).test(row.data))return null;
    size+=row.data.length;if(size>MAX_REFERENCES*MAX_PACKED_CHARS)return null;
    known.add(row.referenceKey);products.add(row.productKey);rows.push(Object.freeze({productKey:row.productKey,referenceKey:row.referenceKey,data:row.data}));
   }
   batches.push(rows);
  }
  if(known.size!==value.expectedReferences||products.size<2)return null;
  return Object.freeze({complete:true,version:CLASSICAL_PACKED_VERSION,expectedReferences:known.size,batches:Object.freeze(batches.map(page=>Object.freeze(page)))});
 }catch{return null;}
}
type WorkerRequest=Readonly<{type:"compare-classical-v1";index:PackedWorkerIndex;raster:{width:number;height:number;buffer:ArrayBuffer}}>;
function validRaster(value:unknown):value is WorkerRequest["raster"]{
 if(!exact(value,["width","height","buffer"])||typeof value.width!=="number"||typeof value.height!=="number"||
   !Number.isInteger(value.width)||!Number.isInteger(value.height)||value.width<64||value.height<64||value.width>256||value.height>256||
   !(value.buffer instanceof ArrayBuffer)||value.buffer.byteLength!==4*value.width*value.height)return false;
 return true;
}
export function runClassicalWorkerRequest(value:unknown):ClassicalWorkerResult{
 try{
  if(!exact(value,["type","index","raster"])||value.type!=="compare-classical-v1"||!validRaster(value.raster))return {state:"unavailable"};
  const index=snapshotClassicalWorkerIndex(value.index);if(!index)return {state:"unavailable"};
  const {width,height,buffer}=value.raster;
  const query=classicalFeatureSignature({width,height,rgba:new Uint8ClampedArray(buffer)});
  const comparison=createClassicalReferenceEvaluation(query,{complete:true,version:CLASSICAL_FEATURE_VERSION,expectedReferences:index.expectedReferences});
  // Decode only one bounded page at a time. Even a textureless query
  // validates every reference before reporting a normal no-match.
  for(const page of index.batches){
   const rows=[];
   for(const row of page){const signature=unpackClassicalFeatureSignature(row.data);if(!signature)return {state:"unavailable"};rows.push({productKey:row.productKey,referenceKey:row.referenceKey,signature});}
   if(query&&!comparison.add(rows))return {state:"unavailable"};
  }
  return query?comparison.finish():{state:"none"};
 }catch{return {state:"unavailable"};}
}
/** The worker is not an authority to invent a product or expose extra data. */
export function validateClassicalWorkerResult(value:unknown,index:PackedWorkerIndex):ClassicalWorkerResult{
 if(exact(value,["state"])&&(value.state==="none"||value.state==="ambiguous"||value.state==="unavailable"))return {state:value.state};
 if(!exact(value,["state","productKey","inliers","competitorInliers"])||value.state!=="review-only"||!token(value.productKey)||
  !index.batches.some(page=>page.some(row=>row.productKey===value.productKey))||typeof value.inliers!=="number"||typeof value.competitorInliers!=="number"||
  !Number.isInteger(value.inliers)||!Number.isInteger(value.competitorInliers)||value.inliers<8||value.inliers>48||value.competitorInliers<0||
  value.competitorInliers>=8||value.inliers-value.competitorInliers<4||value.competitorInliers>=value.inliers*.65)return {state:"unavailable"};
 return {state:"review-only",productKey:value.productKey,inliers:value.inliers,competitorInliers:value.competitorInliers};
}
