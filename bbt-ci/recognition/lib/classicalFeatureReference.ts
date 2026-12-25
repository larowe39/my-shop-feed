// Source-only geometry experiment. This is classical image processing, not
// learned object recognition or Internet search. Never use this alone for a
// production product suggestion: calibration and a complete licensed cohort
// of competing products are prerequisites. No image persistence or network.
import type {Raster} from "./localVisualReference.ts";
const SIDE=192, BORDER=15, MAX_POINTS=48, PATCH=7, CELLS=PATCH*PATCH;
const ANGLES=[-30,-15,0,15,30].map(a=>a*Math.PI/180);
const SCALES=[.85,1,1.18];
export const CLASSICAL_FEATURE_VERSION="classical-corner-patch-v1";
type Spot={x:number;y:number;descriptors:readonly (readonly number[])[]};
export type ClassicalFeatureSignature={version:typeof CLASSICAL_FEATURE_VERSION;spots:readonly Spot[]};
type Pair={ax:number;ay:number;bx:number;by:number;distance:number};
export type ClassicalReference={productKey:string;referenceKey:string;signature:ClassicalFeatureSignature};
type Result={state:"unavailable"|"none"|"ambiguous"}|{state:"review-only";productKey:string;inliers:number;competitorInliers:number};
const validRaster=(r:Raster)=>!!r&&Number.isInteger(r.width)&&Number.isInteger(r.height)&&r.width>=64&&r.height>=64&&r.width<=1024&&r.height<=1024&&r.width*r.height<=1024*1024&&r.rgba instanceof Uint8ClampedArray&&r.rgba.length===4*r.width*r.height;
function sampledGray(r:Raster):Float64Array|null{
 const result=new Float64Array(SIDE*SIDE);
 // Bilinear gray sampling, preserve source aspect by using a square product
 // crop supplied explicitly by the caller. Do not bind coordinates to a post.
 if(!validRaster(r)||r.width/r.height<.8||r.width/r.height>1.25)return null;
 for(let y=0;y<SIDE;y++)for(let x=0;x<SIDE;x++){
  const xx=(x+.5)*r.width/SIDE-.5,yy=(y+.5)*r.height/SIDE-.5;
  const ax=Math.max(0,Math.floor(xx)),ay=Math.max(0,Math.floor(yy)),bx=Math.min(r.width-1,ax+1),by=Math.min(r.height-1,ay+1);
  const fx=Math.max(0,xx-ax),fy=Math.max(0,yy-ay);
  const indexes=[(ay*r.width+ax)*4,(ay*r.width+bx)*4,(by*r.width+ax)*4,(by*r.width+bx)*4];
  if(indexes.some(i=>r.rgba[i+3]<250))return null;
  const vals=indexes.map(i=>.2126*r.rgba[i]+.7152*r.rgba[i+1]+.0722*r.rgba[i+2]);
  result[y*SIDE+x]=(vals[0]*(1-fx)+vals[1]*fx)*(1-fy)+(vals[2]*(1-fx)+vals[3]*fx)*fy;
 }
 return result;
}
function sample(grid:Float64Array,x:number,y:number){
 const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,t=j*SIDE+i;
 return (grid[t]*(1-a)+grid[t+1]*a)*(1-b)+(grid[t+SIDE]*(1-a)+grid[t+SIDE+1]*a)*b;
}
function patch(grid:Float64Array,x:number,y:number,angle:number,scale:number):number[]|null{
 const cos=Math.cos(angle)*scale,sin=Math.sin(angle)*scale,values=[];
 for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++){
   values.push(sample(grid,x+2*(cos*dx-sin*dy),y+2*(sin*dx+cos*dy)));
 }
 const avg=values.reduce((a,b)=>a+b,0)/CELLS;
 const centered=values.map(v=>v-avg),energy=Math.sqrt(centered.reduce((a,b)=>a+b*b,0));
 if(energy<100)return null;
 return centered.map(v=>Math.round(v/energy*1024));
}
export function classicalFeatureSignature(raster:Raster):ClassicalFeatureSignature|null{
 const g=sampledGray(raster);if(!g)return null;
 const response=new Float64Array(SIDE*SIDE),dx=new Float64Array(SIDE*SIDE),dy=new Float64Array(SIDE*SIDE);
 for(let y=1;y<SIDE-1;y++)for(let x=1;x<SIDE-1;x++){const i=y*SIDE+x;dx[i]=g[i+1]-g[i-1];dy[i]=g[i+SIDE]-g[i-SIDE];}
 // Harris corner score, then spatial nonmaximum suppression across the
 // bounded raster. Reject textureless regions and clustered single logos.
 for(let y=BORDER;y<SIDE-BORDER;y++)for(let x=BORDER;x<SIDE-BORDER;x++){
  let xx=0,yy=0,xy=0;
  for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const p=(y+j)*SIDE+x+i,a=dx[p],b=dy[p];xx+=a*a;yy+=b*b;xy+=a*b;}
  const score=xx*yy-xy*xy-.05*(xx+yy)**2;
  response[y*SIDE+x]=score>0?score:0;
 }
 const candidates:{x:number;y:number;score:number}[]=[];
 for(let y=BORDER;y<SIDE-BORDER;y++)for(let x=BORDER;x<SIDE-BORDER;x++){
  const i=y*SIDE+x,score=response[i];
  if(score<1e8)continue;
  let max=true;for(let j=-1;j<=1&&max;j++)for(let k=-1;k<=1;k++)if((j||k)&&response[i+j*SIDE+k]>score){max=false;break;}
  if(max)candidates.push({x,y,score});
 }
 candidates.sort((a,b)=>b.score-a.score||a.y-b.y||a.x-b.x);
 const spots:Spot[]=[];
 for(const v of candidates){
  if(spots.some(p=>(p.x-v.x)**2+(p.y-v.y)**2<10**2))continue;
  const center=patch(g,v.x,v.y,0,1);if(!center)continue;
  const descriptors=[center];
  for(const angle of ANGLES)for(const scale of SCALES){if(angle===0&&scale===1)continue;const p=patch(g,v.x,v.y,angle,scale);if(p)descriptors.push(p);}
  spots.push({x:v.x,y:v.y,descriptors});
  if(spots.length===MAX_POINTS)break;
 }
 return spots.length>=12?{version:CLASSICAL_FEATURE_VERSION,spots}:null;
}
function validSignature(v:unknown):v is ClassicalFeatureSignature {
 if(!v||typeof v!=="object")return false;
 const s=v as ClassicalFeatureSignature;
 return s.version===CLASSICAL_FEATURE_VERSION&&Array.isArray(s.spots)&&s.spots.length>=12&&s.spots.length<=MAX_POINTS&&
   new Set(s.spots.map(p=>p&&p.x+","+p.y)).size===s.spots.length&&
   s.spots.every(p=>p&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=BORDER&&p.x<SIDE-BORDER&&p.y>=BORDER&&p.y<SIDE-BORDER&&
     Array.isArray(p.descriptors)&&p.descriptors.length>=1&&p.descriptors.length<=ANGLES.length*SCALES.length&&
     p.descriptors.every((d:readonly number[])=>Array.isArray(d)&&d.length===CELLS&&d.every(n=>Number.isInteger(n)&&Math.abs(n)<=1024)&&
       Math.abs(d.reduce((a,b)=>a+b*b,0)-1024**2)<9000));
}
// All descriptor terms are nonnegative integers. Once the partial sum
// reaches an already observed best sum, the candidate cannot improve it.
// Integer sums fit exactly in Number (49 * 2048^2 < 2^53).
function closestDescriptor(a:readonly number[],options:readonly (readonly number[])[]){
 let best=Infinity;
 for(const b of options){
  let d=0;
  for(let i=0;i<CELLS;i++){const delta=a[i]-b[i];d+=delta*delta;if(d>=best)break;}
  if(d<best)best=d;
 }
 return best/(1024**2);
}
function compare(a:ClassicalFeatureSignature,b:ClassicalFeatureSignature):number{
 const matrix=a.spots.map(p=>b.spots.map(q=>closestDescriptor(p.descriptors[0],q.descriptors)));
 const pairs:Pair[]=[];
 // Stable first/second minima in ascending index order are identical to
 // sorting each row and column by distance, then index.
 const minima=(length:number,at:(i:number)=>number)=>{
  let first=-1,best=Infinity,second=Infinity;
  for(let i=0;i<length;i++){const d=at(i);if(d<best){second=best;best=d;first=i;}else if(d<second)second=d;}
  return {first,best,second};
 };
 const reverse=b.spots.map((_,j)=>minima(matrix.length,i=>matrix[i][j]));
 for(let i=0;i<matrix.length;i++){
  const forward=minima(matrix[i].length,j=>matrix[i][j]);
  if(forward.best>.22||forward.best>=forward.second*.65)continue;
  const back=reverse[forward.first];
  if(back.first!==i||back.best>=back.second*.65)continue;
  const p=a.spots[i],q=b.spots[forward.first];pairs.push({ax:p.x,ay:p.y,bx:q.x,by:q.y,distance:forward.best});
 }
 if(pairs.length<8)return 0;
 // Deterministic bounded similarity-transform support: fit two points,
 // count mutual matches consistent with one global scale/rotation/shift.
 let best=0;
 for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){
  const p=pairs[i],q=pairs[j],ax=q.ax-p.ax,ay=q.ay-p.ay,bx=q.bx-p.bx,by=q.by-p.by,n=ax*ax+ay*ay;
  if(n<30**2)continue;
  const c=(ax*bx+ay*by)/n,s=(ax*by-ay*bx)/n,scale=Math.hypot(c,s),angle=Math.atan2(s,c);
  if(scale<.76||scale>1.30||Math.abs(angle)>Math.PI/5)continue;
  const tx=p.bx-c*p.ax+s*p.ay,ty=p.by-s*p.ax-c*p.ay;
  const inliers=pairs.filter(v=>Math.hypot(c*v.ax-s*v.ay+tx-v.bx,s*v.ax+c*v.ay+ty-v.by)<4);
  if(inliers.length<8||inliers.length/pairs.length<.65)continue;
  const spreadX=Math.max(...inliers.map(v=>v.ax))-Math.min(...inliers.map(v=>v.ax));
  const spreadY=Math.max(...inliers.map(v=>v.ay))-Math.min(...inliers.map(v=>v.ay));
  if(spreadX<60||spreadY<60)continue;
  best=Math.max(best,inliers.length);
 }
 return best;
}
const token=(v:string)=>typeof v==="string"&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(v);
const MAX_GEOMETRY_EVALUATION_REFERENCES=96;
const MAX_GEOMETRY_BATCH=12;
const MAX_GEOMETRY_BATCHES=32;

/** Bounded, nonruntime accumulator; never emits partial results. */
export function createClassicalReferenceEvaluation(query:ClassicalFeatureSignature|null,index:{
 complete:boolean;version:string;expectedReferences:number;
}){
 const results=new Map<string,number>(),seen=new Set<string>();
 let invalid=!validSignature(query)||!index||index.complete!==true||index.version!==CLASSICAL_FEATURE_VERSION||
   !Number.isInteger(index.expectedReferences)||index.expectedReferences<2||index.expectedReferences>MAX_GEOMETRY_EVALUATION_REFERENCES;
 let pageCount=0,finished=false;
 function add(batch:readonly ClassicalReference[]):boolean{
  if(finished||invalid||++pageCount>MAX_GEOMETRY_BATCHES||!Array.isArray(batch)||!batch.length||batch.length>MAX_GEOMETRY_BATCH||
      seen.size+batch.length>index.expectedReferences){invalid=true;return false;}
  try{
   for(const row of batch){
    if(!row||!token(row.productKey)||!token(row.referenceKey)||!validSignature(row.signature)||seen.has(row.referenceKey)){invalid=true;return false;}
    seen.add(row.referenceKey);
    results.set(row.productKey,Math.max(results.get(row.productKey)??0,compare(query!,row.signature)));
   }
  }catch{invalid=true;return false;}
  return true;
 }
 function finish():Result{
  if(finished)return {state:"unavailable"};
  finished=true;
  if(!query)return {state:"none"};
  if(invalid||seen.size!==index.expectedReferences||results.size<2)return {state:"unavailable"};
  const ranks=[...results].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),[winner,support]=ranks[0],runner=ranks[1][1];
  if(support<8)return {state:"none"};
  if(runner>=8||support-runner<4||runner>=support*.65)return {state:"ambiguous"};
  return {state:"review-only",productKey:winner,inliers:support,competitorInliers:runner};
 }
 return {add,finish};
}

/** Offline exhaustive geometry comparison. Never discards a competitor. */
export function compareClassicalReferenceBatches(query:ClassicalFeatureSignature|null,index:{
 complete:boolean;version:string;expectedReferences:number;batches:Iterable<readonly ClassicalReference[]>;
}):Result{
 if(!query)return {state:"none"};
 if(!index||!index.batches||typeof index.batches[Symbol.iterator]!=="function")return {state:"unavailable"};
 const evaluation=createClassicalReferenceEvaluation(query,index);
 try{for(const batch of index.batches)if(!evaluation.add(batch))return {state:"unavailable"};}
 catch{return {state:"unavailable"};}
 return evaluation.finish();
}
export function compareClassicalReferenceCohort(query:ClassicalFeatureSignature|null,index:{complete:boolean;version:string;rows:readonly ClassicalReference[]}):Result{
 if(!query)return {state:"none"};
 if(!index||!Array.isArray(index.rows)||index.rows.length<2||index.rows.length>MAX_GEOMETRY_BATCH)return {state:"unavailable"};
 return compareClassicalReferenceBatches(query,{complete:index.complete,version:index.version,expectedReferences:index.rows.length,batches:[index.rows]});
}

/** Compact quantized descriptor storage experiment; externally reviewed
 * package identity/digest is still required. Never changes query or runtime
 * flags. A bounded encoding cannot substitute for reference rights. */
export const CLASSICAL_PACKED_VERSION="classical-corner-patch-int8-v1";
const PACKED_LIMIT=48*(3+ANGLES.length*SCALES.length*CELLS)+1;
export function packClassicalFeatureSignature(signature:ClassicalFeatureSignature):string|null{
 if(!validSignature(signature)||typeof btoa!=="function")return null;
 const bytes:number[]=[signature.spots.length];
 for(const spot of signature.spots){
  bytes.push(spot.x,spot.y,spot.descriptors.length);
  for(const descriptor of spot.descriptors)for(const value of descriptor)
   bytes.push(Math.max(-127,Math.min(127,Math.round(value/8)))+128);
 }
 if(bytes.length>PACKED_LIMIT)return null;
 return btoa(String.fromCharCode(...bytes));
}
export function unpackClassicalFeatureSignature(packed:unknown):ClassicalFeatureSignature|null{
 if(typeof atob!=="function"||typeof btoa!=="function"||typeof packed!=="string"||packed.length<4||packed.length>4*Math.ceil(PACKED_LIMIT/3)||
   !/^[A-Za-z0-9+/]+={0,2}$/.test(packed)||packed.length%4!==0)return null;
 let bytes:Uint8Array;
 try{const raw=atob(packed);if(btoa(raw)!==packed||raw.length>PACKED_LIMIT)return null;bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));}catch{return null;}
 const count=bytes[0];if(count<12||count>MAX_POINTS)return null;
 const spots:Spot[]=[];let at=1;
 for(let i=0;i<count;i++){
  if(at+3>bytes.length)return null;
  const x=bytes[at++],y=bytes[at++],num=bytes[at++];
  if(num<1||num>ANGLES.length*SCALES.length||at+num*CELLS>bytes.length)return null;
  const descriptors:number[][]=[];
  for(let d=0;d<num;d++){
   const data=Array.from(bytes.slice(at,at+CELLS),n=>n-128);at+=CELLS;
   if(data.some(n=>n===-128))return null;
   const energy=Math.sqrt(data.reduce((s,n)=>s+n*n,0));
   // Encoded unit-vector patch energy should be approximately 128. Reject
   // hostile or malformed flat/extreme vectors before renormalization.
   if(energy<123||energy>133)return null;
   descriptors.push(data.map(n=>Math.round(n/energy*1024)));
  }
  spots.push({x,y,descriptors});
 }
 const value={version:CLASSICAL_FEATURE_VERSION,spots} as const;
 return at===bytes.length&&validSignature(value)?value:null;
}
