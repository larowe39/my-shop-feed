// Additional conservative near-reference check. A coarse color match is
// never enough by itself. This experimental gate requires similar local
// edge structure in the same normalized view and never breaks a coarse tie.
// It is NOT a general product recognizer or a calibrated real-world model.
import {visualReferenceSignature,matchLocalVisualReference,VISUAL_REFERENCE_VERSION,type Raster,type VisualReference,type ReferenceIndex,type ReferenceResult} from "./localVisualReference.ts";
export const VISUAL_DETAIL_VERSION="local-gradient-v1";
const SIDE=64,TILE=8,COUNT=SIDE*SIDE;
export type DetailSignature=Readonly<{version:typeof VISUAL_DETAIL_VERSION;gx:readonly number[];gy:readonly number[]}>;
export type DetailedReference=VisualReference&{detail:DetailSignature};
export type DetailedReferenceIndex=Readonly<{version:typeof VISUAL_DETAIL_VERSION;complete:boolean;rows:readonly DetailedReference[]}>;
export function localDetailSignature(raster:Raster):DetailSignature|null{
 if(!visualReferenceSignature(raster))return null;
 const {width:w,height:h,rgba}=raster,grid=new Float64Array(COUNT);
 for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
  const x0=Math.floor(x*w/SIDE),x1=Math.floor((x+1)*w/SIDE),y0=Math.floor(y*h/SIDE),y1=Math.floor((y+1)*h/SIDE);
  let sum=0,count=0;
  for(let sy=y0;sy<y1;sy++)for(let sx=x0;sx<x1;sx++){const p=(sy*w+sx)*4;sum+=.2126*rgba[p]+.7152*rgba[p+1]+.0722*rgba[p+2];count++;}
  grid[y*SIDE+x]=sum/count;
 }
 const avg=grid.reduce((a,b)=>a+b,0)/COUNT;
 const blur=new Float64Array(COUNT);
 for(let y=1;y<SIDE-1;y++)for(let x=1;x<SIDE-1;x++){
  const p=y*SIDE+x;
  blur[p]=(4*grid[p]+2*(grid[p-1]+grid[p+1]+grid[p-SIDE]+grid[p+SIDE])+grid[p-SIDE-1]+grid[p-SIDE+1]+grid[p+SIDE-1]+grid[p+SIDE+1])/16;
 }
 const gx=Array<number>(COUNT).fill(0),gy=Array<number>(COUNT).fill(0);
 let energy=0;
 for(let y=2;y<SIDE-2;y++)for(let x=2;x<SIDE-2;x++){
  const p=y*SIDE+x,scale=1024/Math.max(avg,25);
  gx[p]=Math.max(-1024,Math.min(1024,Math.round((blur[p+1]-blur[p-1])*scale)));
  gy[p]=Math.max(-1024,Math.min(1024,Math.round((blur[p+SIDE]-blur[p-SIDE])*scale)));
  energy+=Math.abs(gx[p])+Math.abs(gy[p]);
 }
 // Low-detail blank packaging cannot establish structural confirmation.
 if(energy<COUNT*12)return null;
 return {version:VISUAL_DETAIL_VERSION,gx,gy};
}
function valid(v:unknown):v is DetailSignature{
 if(!v||typeof v!=="object")return false;
 const z=v as DetailSignature;
 return z.version===VISUAL_DETAIL_VERSION&&[z.gx,z.gy].every(a=>Array.isArray(a)&&a.length===COUNT&&a.every(n=>Number.isInteger(n)&&Math.abs(n)<=1024));
}
export function confirmLocalDetailSignature(q:DetailSignature,r:DetailSignature):boolean{
 if(!valid(q)||!valid(r))return false;
 // Compare a handful of tiny global translations. Never independently align
 // each tile (that would let visually different marks appear equivalent).
 let best=Infinity;
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  let wholeDelta=0,wholeEnergy=0,activeTiles=0,worst=0;
  for(let ty=0;ty<SIDE;ty+=TILE)for(let tx=0;tx<SIDE;tx+=TILE){
   let delta=0,energy=0,referenceEnergy=0;
   for(let y=Math.max(3,ty);y<Math.min(SIDE-3,ty+TILE);y++)for(let x=Math.max(3,tx);x<Math.min(SIDE-3,tx+TILE);x++){
    const i=y*SIDE+x,j=(y+dy)*SIDE+x+dx;
    const a=Math.abs(q.gx[j])+Math.abs(q.gy[j]),b=Math.abs(r.gx[i])+Math.abs(r.gy[i]);
    delta+=Math.abs(q.gx[j]-r.gx[i])+Math.abs(q.gy[j]-r.gy[i]);
    energy+=a+b;referenceEnergy+=b;
   }
   wholeDelta+=delta;wholeEnergy+=energy;
   // Penalize a strong local structural disagreement, not low-texture noise.
   if(referenceEnergy>=2600||energy>=5200){activeTiles++;worst=Math.max(worst,delta/Math.max(energy,1));}
  }
  if(activeTiles<3||wholeEnergy<COUNT*20)continue;
  const whole=wholeDelta/wholeEnergy;
  best=Math.min(best,Math.max(whole/.26,worst/.67));
 }
 return best<=1;
}
export function matchDetailedLocalVisualReference(query:Raster,index:DetailedReferenceIndex):ReferenceResult{
 if(!index||index.complete!==true||index.version!==VISUAL_DETAIL_VERSION||!Array.isArray(index.rows)||index.rows.length>500||index.rows.some(r=>!r||!valid(r.detail)))return {state:"unavailable"};
 const signature=visualReferenceSignature(query),detail=localDetailSignature(query);
 if(!signature||!detail)return {state:"none"};
 const coarse:ReferenceIndex={complete:true,version:VISUAL_REFERENCE_VERSION,rows:index.rows};
 const result=matchLocalVisualReference(signature,coarse);
 if(result.state!=="review")return result;
 const candidates=index.rows.filter(r=>r.productKey===result.productKey);
 // Different views of the same product can be compared, but a previously
 // ambiguous coarse result is never promoted by this gate.
 return candidates.some(r=>confirmLocalDetailSignature(detail,r.detail))?result:{state:"none"};
}
