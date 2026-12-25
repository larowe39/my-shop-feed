// Deterministic, token-free *near-reference* retrieval; not general object
// recognition. Run only on an explicitly selected product crop. The caller
// supplies a licensed/approved complete local product reference cohort.
export const VISUAL_REFERENCE_VERSION = "grid-chroma-luma-v1";
const GRID = 16;
const CELLS = GRID * GRID;
const N = CELLS * 3;
const MAX_PIXELS = 1024 * 1024;
const MAX_REFERENCES = 500;
export type Raster = Readonly<{ width:number;height:number;rgba:Uint8ClampedArray }>;
export type Signature = Readonly<{version:typeof VISUAL_REFERENCE_VERSION;values:readonly number[]}>;
export type VisualReference = Readonly<{referenceKey:string;productKey:string;brand:string;model:string;signature:Signature}>;
export type ReferenceIndex = Readonly<{complete:boolean;version:typeof VISUAL_REFERENCE_VERSION;rows:readonly VisualReference[]}>;
export type ReferenceResult = {state:"unavailable"|"none"|"ambiguous"}|{state:"review";productKey:string;brand:string;model:string;distance:number;runnerUpDistance:number};

export function visualReferenceSignature(raster:Raster):Signature|null {
  const {width:w,height:h,rgba}=raster;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<64||h<64||w>1024||h>1024||w*h>MAX_PIXELS||!(rgba instanceof Uint8ClampedArray)||rgba.length!==w*h*4)return null;
  const grid=new Float64Array(N); let sumLuma=0,transparent=0;
  for(let gy=0;gy<GRID;gy++)for(let gx=0;gx<GRID;gx++){
    const x0=Math.floor(gx*w/GRID),x1=Math.floor((gx+1)*w/GRID),y0=Math.floor(gy*h/GRID),y1=Math.floor((gy+1)*h/GRID);
    let r=0,g=0,b=0,count=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=(y*w+x)*4;
      if(rgba[i+3]<250)transparent++;
      r+=rgba[i];g+=rgba[i+1];b+=rgba[i+2];count++;
    }
    r/=count;g/=count;b/=count;
    const total=r+g+b;
    const at=(gy*GRID+gx)*3;
    grid[at]=total>12?r/total:1/3;
    grid[at+1]=total>12?g/total:1/3;
    grid[at+2]=(0.2126*r+0.7152*g+0.0722*b)/255;
    sumLuma+=grid[at+2];
  }
  if(transparent>w*h*0.01)return null;
  const mean=sumLuma/CELLS;
  let variance=0,chroma=0;
  for(let i=0;i<N;i+=3){
    variance+=(grid[i+2]-mean)**2;
    chroma+=(grid[i]-1/3)**2+(grid[i+1]-1/3)**2;
  }
  // Blank/dark/single-color crops cannot identify a product.
  if(mean<0.045||mean>0.97||Math.sqrt(variance/CELLS)<0.048)return null;
  if(!Number.isFinite(chroma))return null;
  const values=Array.from(grid);
  for(let i=0;i<N;i+=3){
    values[i]=Math.round(grid[i]*1024);
    values[i+1]=Math.round(grid[i+1]*1024);
    // Relative brightness reduces ordinary exposure shifts; clamp avoids
    // turning near-dark areas into unbounded values.
    values[i+2]=Math.round(Math.max(-1,Math.min(1,(grid[i+2]-mean)/Math.max(mean,0.12)))*1024);
  }
  return {version:VISUAL_REFERENCE_VERSION,values};
}
function validSignature(v:unknown):v is Signature {
  if(!v||typeof v!=="object")return false;
  const x=v as Signature;
  return x.version===VISUAL_REFERENCE_VERSION&&Array.isArray(x.values)&&x.values.length===N&&
    x.values.every((n,i)=>Number.isInteger(n)&&n>=((i%3===2)?-1024:0)&&n<=1024);
}
function distance(a:Signature,b:Signature):number {
  let color=0,light=0;
  for(let i=0;i<N;i+=3){
    color+=Math.abs(a.values[i]-b.values[i])+Math.abs(a.values[i+1]-b.values[i+1]);
    light+=Math.abs(a.values[i+2]-b.values[i+2]);
  }
  return (color*0.4+light*0.2)/(CELLS*1024);
}
const safeText=(s:unknown)=>typeof s==="string"&&s.trim().length>0&&s.length<=80&&!/\p{C}|(?:https?:\/\/|www\.)/iu.test(s);
const safeKey=(s:unknown)=>typeof s==="string"&&/^[a-z0-9][a-z0-9_.:-]{0,79}$/i.test(s);
// Shared strict accumulator for complete, independently verified reference
// pages. No partial result is exposed: the expected total must be seen once.
export function createCoarseReferenceAccumulator(query:Signature,expectedReferences:number){
 const seen=new Set<string>(),names=new Map<string,{brand:string;model:string;best:number}>();
 let invalid=!validSignature(query)||!Number.isInteger(expectedReferences)||expectedReferences<2||expectedReferences>5000,finished=false;
 function add(ref:VisualReference):boolean{
  if(invalid||finished||seen.size>=expectedReferences||!ref||!safeKey(ref.referenceKey)||seen.has(ref.referenceKey)||!safeKey(ref.productKey)||!safeText(ref.brand)||!safeText(ref.model)||!validSignature(ref.signature)){invalid=true;return false;}
  seen.add(ref.referenceKey);
  const previous=names.get(ref.productKey);
  if(previous&&(previous.brand!==ref.brand||previous.model!==ref.model)){invalid=true;return false;}
  const score=distance(query,ref.signature);
  if(!previous||score<previous.best)names.set(ref.productKey,{brand:ref.brand,model:ref.model,best:score});
  return true;
 }
 function finish():ReferenceResult{
  if(finished)return {state:"unavailable"};
  finished=true;
  if(invalid||seen.size!==expectedReferences||names.size<2)return {state:"unavailable"};
  const ranked=[...names].sort((a,b)=>a[1].best-b[1].best);
  const [key,best]=ranked[0],runner=ranked[1][1].best;
  // Conservative near-reference thresholds, synthetic calibration only.
  if(best.best>0.065)return {state:"none"};
  if(runner-best.best<0.045)return {state:"ambiguous"};
  return {state:"review",productKey:key,brand:best.brand,model:best.model,distance:best.best,runnerUpDistance:runner};
 }
 return {add,finish};
}
export function matchLocalVisualReference(query:Signature|null,index:ReferenceIndex):ReferenceResult {
 if(!query)return {state:"none"};
 if(!validSignature(query)||!index||index.complete!==true||index.version!==VISUAL_REFERENCE_VERSION||!Array.isArray(index.rows)||index.rows.length>MAX_REFERENCES)return {state:"unavailable"};
 const accumulator=createCoarseReferenceAccumulator(query,index.rows.length);
 for(const ref of index.rows)if(!accumulator.add(ref))return {state:"unavailable"};
 return accumulator.finish();
}
