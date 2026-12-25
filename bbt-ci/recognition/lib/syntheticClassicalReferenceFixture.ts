// Fictional deterministic texture for a local loopback app rehearsal only.
// Not a real product photo or a rights/recognition assertion.
import {classicalFeatureSignature,packClassicalFeatureSignature,CLASSICAL_PACKED_VERSION} from "./classicalFeatureReference.ts";
import type {PackedWorkerIndex} from "./classicalReferenceWorkerProtocol.ts";

export function fixtureClassicalReferenceRaster(kind:"speaker"|"amplifier"|"unknown"){
 const n=192,rgba=new Uint8ClampedArray(n*n*4);
 const fill=(x:number,y:number,w:number,h:number,v:number)=>{
  for(let yy=Math.max(0,y);yy<Math.min(n,y+h);yy++)for(let xx=Math.max(0,x);xx<Math.min(n,x+w);xx++)rgba.set([v,v,v,255],(yy*n+xx)*4);
 };
 fill(0,0,n,n,212);
 let seed=kind==="speaker"?42:kind==="amplifier"?103:99999;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
 for(let gy=0;gy<5;gy++)for(let gx=0;gx<5;gx++){
   const x0=32+gx*30,y0=32+gy*30;
   for(let i=0;i<4;i++){
    const x=x0+Math.floor(random()*14)-9,y=y0+Math.floor(random()*14)-9,w=3+Math.floor(random()*10),h=3+Math.floor(random()*10),v=Math.floor(random()*160);
    fill(x,y,w,h,v);
   }
 }
 return {width:n,height:n,rgba};
}
export function fixtureClassicalReferenceIndex(ambiguous=false):PackedWorkerIndex|null{
 const row=(kind:"speaker"|"amplifier",productKey:string,referenceKey:string)=>{
  const signature=classicalFeatureSignature(fixtureClassicalReferenceRaster(kind));if(!signature)return null;
  const data=packClassicalFeatureSignature(signature);return data?{productKey,referenceKey,data}:null;
 };
 const speaker=row("speaker","fixture-speaker","speaker-view"),amplifier=row("amplifier","fixture-amplifier","amplifier-view");
 if(!speaker||!amplifier)return null;
 return {complete:true,version:CLASSICAL_PACKED_VERSION,expectedReferences:ambiguous?3:2,batches:[
  [speaker,amplifier],...(ambiguous?[[{...speaker,productKey:"fixture-lookalike",referenceKey:"lookalike-view"}]]:[])
 ]};
}
