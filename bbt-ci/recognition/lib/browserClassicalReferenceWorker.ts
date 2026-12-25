// Source-only browser experiment: no app route or live reference release.
// Decode the creator's explicit crop locally, then transfer ONLY that bounded
// derivative raster to one same-origin module worker. No cloud image transfer.
import {readBrowserSelectedReferenceRaster,type BrowserReadOptions} from "./browserVisualReference.ts";
import {CLASSICAL_WORKER_PATH,snapshotClassicalWorkerIndex,validateClassicalWorkerResult,type ClassicalWorkerResult} from "./classicalReferenceWorkerProtocol.ts";
import {isCurrentPhotoReview} from "./photoSuggestionReview.ts";
type Result=ClassicalWorkerResult|{state:"not-requested"|"stale"|"cancelled"};
export async function readBrowserClassicalReferenceWorker(options:BrowserReadOptions&{index:unknown;comparisonDeadlineMs?:number}):Promise<Result>{
 const {signal,current,comparisonDeadlineMs=8000}=options;
 const requested=Object.freeze({...options.requested});
 const retired=():Result|null=>{if(signal.aborted)return {state:"cancelled"};try{return isCurrentPhotoReview(requested,current())?null:{state:"stale"};}catch{return {state:"stale"};}};
 if(options.explicitlyRequested!==true)return {state:"not-requested"};
 const before=retired();if(before)return before;
 if(!Number.isInteger(comparisonDeadlineMs)||comparisonDeadlineMs<1||comparisonDeadlineMs>12000||typeof Worker==="undefined"||typeof location==="undefined")return {state:"unavailable"};
 const index=snapshotClassicalWorkerIndex(options.index);if(!index)return {state:"unavailable"};
 let rasterResult:Awaited<ReturnType<typeof readBrowserSelectedReferenceRaster>>;
 try{rasterResult=await readBrowserSelectedReferenceRaster({...options,requested});}catch{return retired()??{state:"unavailable"};}
 if(rasterResult.state!=="raster")return rasterResult;
 const after=retired();if(after)return after;
 const {width,height,rgba}=rasterResult.raster;
 try{
  const origin=location.origin,url=new URL(CLASSICAL_WORKER_PATH,origin);
  if(url.origin!==origin||url.protocol!=="https:"&&!(url.protocol==="http:"&&["127.0.0.1","localhost"].includes(url.hostname)))return {state:"unavailable"};
  // The canvas raster is a new derivative. Copy only if its view is not
  // one complete transferable ArrayBuffer; never detach the original File.
  const buffer=rgba.buffer instanceof ArrayBuffer&&rgba.byteOffset===0&&rgba.byteLength===rgba.buffer.byteLength?rgba.buffer:new Uint8ClampedArray(rgba).buffer;
  return await new Promise<Result>(resolve=>{
   let worker:Worker|null=null,deadline:ReturnType<typeof setTimeout>|undefined,poll:ReturnType<typeof setInterval>|undefined,settled=false;
   const finish=(result:Result)=>{
    if(settled)return;settled=true;
    if(deadline!==undefined)clearTimeout(deadline);if(poll!==undefined)clearInterval(poll);
    signal.removeEventListener("abort",abort);worker?.terminate();resolve(retired()??result);
   };
   const abort=()=>finish({state:"cancelled"});
   signal.addEventListener("abort",abort,{once:true});
   try{
    const changed=retired();if(changed){finish(changed);return;}
    worker=new Worker(url,{type:"module",name:"penchant-local-classical-review",credentials:"omit"});
    worker.onmessage=event=>finish(validateClassicalWorkerResult(event.data,index));
    worker.onerror=event=>{event.preventDefault();finish({state:"unavailable"});};
    worker.onmessageerror=()=>finish({state:"unavailable"});
    deadline=setTimeout(()=>finish({state:"unavailable"}),comparisonDeadlineMs);
    poll=setInterval(()=>{const changed=retired();if(changed)finish(changed);},25);
    const later=retired();if(later){finish(later);return;}
    worker.postMessage({type:"compare-classical-v1",index,raster:{width,height,buffer}},[buffer]);
   }catch{finish({state:"unavailable"});}
  });
 }catch{return retired()??{state:"unavailable"};}
}
