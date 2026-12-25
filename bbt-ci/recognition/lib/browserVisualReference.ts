import { decodeBrowserLabelBitmap } from "./browserLabelBitmap.ts";
import { inspectWebLabelImage } from "./readLocalWebLabel.ts";
import { matchLocalVisualReference,visualReferenceSignature,type ReferenceIndex,type ReferenceResult,type Raster } from "./localVisualReference.ts";
import {matchDetailedLocalVisualReference,VISUAL_DETAIL_VERSION,type DetailedReferenceIndex} from "./localVisualDetailGate.ts";
import {matchPackedLocalVisualReference,PACKED_VISUAL_VERSION,type PackedReferenceIndex} from "./packedVisualReference.ts";
import {matchShardedVisualReference,type LocalDirectory} from "./shardedVisualReference.ts";
import {matchPagedVisualReference,type PagedVisualDirectory} from "./pagedVisualReference.ts";
import { isCurrentPhotoReview,type ReviewScope } from "./photoSuggestionReview.ts";
export type ReferenceCrop = Readonly<{left:number;top:number;width:number;height:number}>;
export type BrowserReferenceResult = ReferenceResult|{state:"not-requested"|"stale"|"cancelled"};
const validCrop=(r:ReferenceCrop)=>!!r&&[r.left,r.top,r.width,r.height].every(Number.isFinite)&&r.left>=0&&r.top>=0&&r.width>0&&r.height>0&&r.left+r.width<=1&&r.top+r.height<=1;

// No network/provider, object URLs only for the explicitly selected local
// Blob. Typed crop is optional because an isolated product photo may fill
// the whole frame. The original picked photo is never re-encoded or changed.
export type BrowserReadOptions={explicitlyRequested:boolean;blob:Blob;crop?:ReferenceCrop;requested:ReviewScope;current:()=>ReviewScope;signal:AbortSignal;rasterDeadlineMs?:number};
type RasterRead={state:"raster";raster:Raster}|{state:"not-requested"|"stale"|"cancelled"|"unavailable"};
async function decodeSelectedReferenceRaster({
  explicitlyRequested,blob,crop,requested,current,signal,
}:BrowserReadOptions):Promise<RasterRead>{
  if(explicitlyRequested!==true)return {state:"not-requested"};
  if(signal.aborted)return {state:"cancelled"};
  if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
  if(!(blob instanceof Blob)||blob.size<=0||blob.size>4*1024*1024||typeof document==="undefined"||(crop&&!validCrop(crop)))return {state:"unavailable"};
  let bitmap:Awaited<ReturnType<typeof decodeBrowserLabelBitmap>>=null;
  const canvas=document.createElement("canvas");
  try{
    const bytes=new Uint8Array(await blob.arrayBuffer());
    if(signal.aborted)return {state:"cancelled"};
    if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
    if(!inspectWebLabelImage(bytes,blob.type))return {state:"unavailable"};
    bitmap=await decodeBrowserLabelBitmap(blob,signal,true);
    if(signal.aborted)return {state:"cancelled"};
    if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
    if(!bitmap||bitmap.width<64||bitmap.height<64||bitmap.width>4096||bitmap.height>4096||bitmap.width*bitmap.height>8_000_000)return {state:"unavailable"};
    const r=crop??{left:0,top:0,width:1,height:1};
    const sw=Math.floor(bitmap.width*r.width),sh=Math.floor(bitmap.height*r.height);
    if(sw<64||sh<64||sw/sh<0.25||sw/sh>4)return {state:"unavailable"};
    const scale=Math.min(1,256/Math.max(sw,sh));
    canvas.width=Math.floor(sw*scale);canvas.height=Math.floor(sh*scale);
    if(canvas.width<64||canvas.height<64)return {state:"unavailable"};
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    if(!ctx)return {state:"unavailable"};
    ctx.drawImage(bitmap.source,Math.floor(bitmap.width*r.left),Math.floor(bitmap.height*r.top),sw,sh,0,0,canvas.width,canvas.height);
    const raster={width:canvas.width,height:canvas.height,rgba:ctx.getImageData(0,0,canvas.width,canvas.height).data};
    if(signal.aborted)return {state:"cancelled"};
    if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
    return {state:"raster",raster};
  }catch{return signal.aborted?{state:"cancelled"}:{state:"unavailable"};}
  finally{bitmap?.release();canvas.width=0;canvas.height=0;}
}

// Blob reads and bitmap decodes are not always interruptible on Safari.
// Retire the result at one bounded deadline, before it can start matching.
export async function readBrowserSelectedReferenceRaster(options:BrowserReadOptions):Promise<RasterRead>{
 const {signal,requested,current,rasterDeadlineMs=9000}=options;
 if(options.explicitlyRequested!==true)return {state:"not-requested"};
 if(signal.aborted)return {state:"cancelled"};
 if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
 if(!Number.isInteger(rasterDeadlineMs)||rasterDeadlineMs<1||rasterDeadlineMs>12000)return {state:"unavailable"};
 const controller=new AbortController();
 let stop!:()=>void,timer:ReturnType<typeof setTimeout>|undefined;
 const cancelled=new Promise<RasterRead>(resolve=>{stop=()=>{controller.abort();resolve({state:"cancelled"});};});
 signal.addEventListener("abort",stop,{once:true});
 try{
  if(signal.aborted)return {state:"cancelled"};
  const expired=new Promise<RasterRead>(resolve=>{timer=setTimeout(()=>{controller.abort();resolve({state:"unavailable"});},rasterDeadlineMs);});
  const result=await Promise.race([decodeSelectedReferenceRaster({...options,signal:controller.signal}),cancelled,expired]);
  if(signal.aborted)return {state:"cancelled"};
  if(!isCurrentPhotoReview(requested,current()))return {state:"stale"};
  return result;
 }finally{if(timer!==undefined)clearTimeout(timer);signal.removeEventListener("abort",stop);controller.abort();}
}

export async function readBrowserVisualReference(options:BrowserReadOptions&{index:ReferenceIndex|DetailedReferenceIndex|PackedReferenceIndex}):Promise<BrowserReferenceResult>{
 const result=await readBrowserSelectedReferenceRaster(options);if(result.state!=="raster")return result;
 if(options.signal.aborted)return {state:"cancelled"};
 if(!isCurrentPhotoReview(options.requested,options.current()))return {state:"stale"};
 const {raster}=result,index=options.index;
 if(!index)return {state:"unavailable"};
 return index.version===VISUAL_DETAIL_VERSION?matchDetailedLocalVisualReference(raster,index):index.version===PACKED_VISUAL_VERSION?matchPackedLocalVisualReference(raster,index):matchLocalVisualReference(visualReferenceSignature(raster),index);
}
export async function readBrowserShardedVisualReference(options:BrowserReadOptions&{directory:LocalDirectory;expectedSha256:string;readLocalShard:(id:string,signal:AbortSignal)=>Promise<unknown>}):Promise<BrowserReferenceResult>{
 const result=await readBrowserSelectedReferenceRaster(options);if(result.state!=="raster")return result;
 return matchShardedVisualReference({...options,query:result.raster});
}

export async function readBrowserPagedVisualReference(options:BrowserReadOptions&{directory:PagedVisualDirectory;expectedSha256:string;readLocalDirectory:(id:string,signal:AbortSignal)=>Promise<LocalDirectory>;readLocalShard:(pageId:string,shardId:string,signal:AbortSignal)=>Promise<unknown>}):Promise<BrowserReferenceResult>{
 const result=await readBrowserSelectedReferenceRaster(options);if(result.state!=="raster")return result;
 return matchPagedVisualReference({...options,query:result.raster});
}
