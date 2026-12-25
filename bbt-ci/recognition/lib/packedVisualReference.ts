// Lossless bounded reference serialization. Coarse signatures are decoded
// once; detailed arrays are only materialized for the coarse winning product.
// No network, external service, image bytes, automatic tag, or license claim.
import {VISUAL_REFERENCE_VERSION,visualReferenceSignature,matchLocalVisualReference,type Raster,type ReferenceResult,type VisualReference} from "./localVisualReference.ts";
import {VISUAL_DETAIL_VERSION,localDetailSignature,confirmLocalDetailSignature,type DetailedReferenceIndex,type DetailedReference,type DetailSignature} from "./localVisualDetailGate.ts";
export const PACKED_VISUAL_VERSION="packed-visual-delta-rle16-v2";
const COARSE=768,DETAIL=4096,MAX_ROWS=500,MAX_TOTAL_ENCODED=13_000_000;
export type PackedRow=Readonly<{referenceKey:string;productKey:string;brand:string;model:string;coarse:string;gx:string;gy:string}>;
export type PackedReferenceIndex=Readonly<{version:typeof PACKED_VISUAL_VERSION;complete:true;rows:readonly PackedRow[]}>;
const key=(s:unknown)=>typeof s==="string"&&/^[a-z0-9][a-z0-9_.:-]{0,79}$/i.test(s);
const label=(s:unknown)=>typeof s==="string"&&s.trim().length>0&&s.length<=80&&!/\p{C}|https?:\/\/|www\./iu.test(s);
const validNumbers=(a:unknown,count:number,coarse=false):a is number[]=>Array.isArray(a)&&a.length===count&&a.every((n,i)=>Number.isInteger(n)&&n>=((coarse&&i%3!==2)?0:-1024)&&n<=1024);
function bytesToText(bytes:Uint8Array):string{
 let binary="";
 for(let i=0;i<bytes.length;i+=4096)binary+=String.fromCharCode(...bytes.subarray(i,i+4096));
 return btoa(binary);
}
function textToBytes(value:unknown,max:number):Uint8Array|null{
 if(typeof value!=="string"||value.length===0||value.length%4!==0||value.length>4*Math.ceil(max/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))return null;
 try{
  const s=atob(value);if(s.length>max||btoa(s)!==value)return null;
  const bytes=new Uint8Array(s.length);for(let i=0;i<s.length;i++)bytes[i]=s.charCodeAt(i);return bytes;
 }catch{return null;}
}
// Encode deltas separately per color channel. A smooth neighboring cell
// usually needs just one byte, while any legal value still fits two bytes.
// Never quantize or omit values: scores and ambiguity stay identical.
function packCoarse(values:readonly number[]):string{
 const bytes=new Uint8Array(COARSE*2);let p=0;
 for(let c=0;c<3;c++){
  let previous=0;
  for(let i=c;i<COARSE;i+=3){
   const n=values[i],delta=n-previous,zigzag=delta>=0?delta*2:-delta*2-1;
   if(zigzag<128)bytes[p++]=zigzag;
   else{bytes[p++]=(zigzag&127)|128;bytes[p++]=zigzag>>>7;}
   previous=n;
  }
 }
 return bytesToText(bytes.subarray(0,p));
}
function unpackCoarse(value:unknown):number[]|null{
 const bytes=textToBytes(value,COARSE*2);if(!bytes||bytes.length<COARSE)return null;
 const out=Array<number>(COARSE);let p=0;
 for(let c=0;c<3;c++){
  let previous=0;
  for(let i=c;i<COARSE;i+=3){
   if(p>=bytes.length)return null;
   let encoded=bytes[p++];
   if(encoded&128){
    if(p>=bytes.length)return null;
    const high=bytes[p++];if(high===0||high>32)return null;
    encoded=(encoded&127)|(high<<7);
   }
   const delta=encoded&1?-(encoded+1)/2:encoded/2,n=previous+delta;
   if(n<(c===2?-1024:0)||n>1024)return null;
   out[i]=n;previous=n;
  }
 }
 return p===bytes.length?out:null;
}
// Each token is a signed-independent little-endian u16. High bit is a
// zero run; otherwise length nonzero signed 16-bit literals follow. Strict
// canonical alternation prevents producing multiple encodings of one grid.
function packDetail(values:readonly number[]):string{
 const buffer=new Uint8Array(DETAIL*4+2),view=new DataView(buffer.buffer);let p=0;
 for(let i=0;i<values.length;){
  const zero=values[i]===0;let j=i+1;
  while(j<values.length&&(values[j]===0)===zero)j++;
  view.setUint16(p,(zero?0x8000:0)|(j-i),true);p+=2;
  if(!zero)for(let n=i;n<j;n++){view.setInt16(p,values[n],true);p+=2;}
  i=j;
 }
 return bytesToText(buffer.subarray(0,p));
}
function readDetail(value:unknown,materialize:boolean):number[]|true|null{
 const bytes=textToBytes(value,DETAIL*4+2);if(!bytes||bytes.length%2!==0)return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const out=materialize?Array<number>(DETAIL).fill(0):null;
 let p=0,at=0,previous:boolean|undefined;
 while(p<bytes.length){
  const token=view.getUint16(p,true);p+=2;
  const zero=!!(token&0x8000),count=token&0x7fff;
  if(!count||zero===previous||at+count>DETAIL||(!zero&&p+count*2>bytes.length))return null;
  if(!zero)for(let i=0;i<count;i++){const value=view.getInt16(p,true);p+=2;if(value===0||Math.abs(value)>1024)return null;if(out)out[at+i]=value;}
  at+=count;
  previous=zero;
 }
 return at===DETAIL?(out??true):null;
}
function validRow(r:unknown):r is PackedRow{
 if(!r||typeof r!=="object"||Array.isArray(r))return false;
 const v=r as PackedRow;
 return Object.keys(v).sort().join(",")==="brand,coarse,gx,gy,model,productKey,referenceKey"&&key(v.referenceKey)&&key(v.productKey)&&label(v.brand)&&label(v.model)&&
  [v.coarse,v.gx,v.gy].every(s=>typeof s==="string"&&s.length>0);
}
export function packDetailedReferenceIndex(index:DetailedReferenceIndex):PackedReferenceIndex|null{
 if(!index||index.complete!==true||index.version!==VISUAL_DETAIL_VERSION||!Array.isArray(index.rows)||index.rows.length<2||index.rows.length>MAX_ROWS)return null;
 const seen=new Set<string>(),products=new Map<string,string>(),rows:PackedRow[]=[];let size=0;
 for(const r of index.rows){
  if(!r||!key(r.referenceKey)||!key(r.productKey)||!label(r.brand)||!label(r.model)||seen.has(r.referenceKey)||
   r.signature?.version!==VISUAL_REFERENCE_VERSION||!validNumbers(r.signature.values,COARSE,true)||
   r.detail?.version!==VISUAL_DETAIL_VERSION||!validNumbers(r.detail.gx,DETAIL)||!validNumbers(r.detail.gy,DETAIL))return null;
  const identity=r.brand+"\0"+r.model;if(products.has(r.productKey)&&products.get(r.productKey)!==identity)return null;
  products.set(r.productKey,identity);seen.add(r.referenceKey);
  const row={referenceKey:r.referenceKey,productKey:r.productKey,brand:r.brand,model:r.model,
   coarse:packCoarse(r.signature.values),gx:packDetail(r.detail.gx),gy:packDetail(r.detail.gy)};
  size+=row.coarse.length+row.gx.length+row.gy.length;if(size>MAX_TOTAL_ENCODED)return null;
  rows.push(row);
 }
 return products.size>=2?{version:PACKED_VISUAL_VERSION,complete:true,rows}:null;
}
// Decode only after the full declared comparison cohort has been validated.
// A missing/corrupt row can never make another product appear more unique.
function inspect(index:PackedReferenceIndex):VisualReference[]|null{
 if(!index||index.version!==PACKED_VISUAL_VERSION||index.complete!==true||!Array.isArray(index.rows)||index.rows.length<2||index.rows.length>MAX_ROWS)return null;
 let size=0;const rows:VisualReference[]=[],seen=new Set<string>(),products=new Map<string,string>();
 for(const row of index.rows){
  if(!validRow(row)||seen.has(row.referenceKey))return null;
  size+=row.coarse.length+row.gx.length+row.gy.length;if(size>MAX_TOTAL_ENCODED)return null;
  const identity=row.brand+"\0"+row.model;if(products.has(row.productKey)&&products.get(row.productKey)!==identity)return null;
  const coarse=unpackCoarse(row.coarse);
  if(!coarse||readDetail(row.gx,false)!==true||readDetail(row.gy,false)!==true)return null;
  products.set(row.productKey,identity);seen.add(row.referenceKey);
  rows.push({referenceKey:row.referenceKey,productKey:row.productKey,brand:row.brand,model:row.model,signature:{version:VISUAL_REFERENCE_VERSION,values:coarse}});
 }
 return products.size>=2?rows:null;
}
export function decodePackedDetailPair(row:{gx:string;gy:string}):DetailSignature|null{
 const gx=readDetail(row.gx,true),gy=readDetail(row.gy,true);
 return Array.isArray(gx)&&Array.isArray(gy)?{version:VISUAL_DETAIL_VERSION,gx,gy}:null;
}
export function unpackDetailedReferenceIndex(index:PackedReferenceIndex):DetailedReferenceIndex|null{
 const coarse=inspect(index);if(!coarse)return null;
 const rows:DetailedReference[]=[];
 for(let i=0;i<coarse.length;i++){const detail=decodePackedDetailPair(index.rows[i]);if(!detail)return null;rows.push({...coarse[i],detail});}
 return {version:VISUAL_DETAIL_VERSION,complete:true,rows};
}
export function matchPackedLocalVisualReference(query:Raster,index:PackedReferenceIndex):ReferenceResult{
 const rows=inspect(index);if(!rows)return {state:"unavailable"};
 const sig=visualReferenceSignature(query),queryDetail=localDetailSignature(query);
 if(!sig||!queryDetail)return {state:"none"};
 const match=matchLocalVisualReference(sig,{version:VISUAL_REFERENCE_VERSION,complete:true,rows});
 if(match.state!=="review")return match;
 for(const row of index.rows)if(row.productKey===match.productKey){const detail=decodePackedDetailPair(row);if(!detail)return {state:"unavailable"};if(confirmLocalDetailSignature(queryDetail,detail))return match;}
 return {state:"none"};
}

export function readPackedCoarseRow(row:Pick<PackedRow,"referenceKey"|"productKey"|"brand"|"model"|"coarse">):VisualReference|null{
 if(!row||!key(row.referenceKey)||!key(row.productKey)||!label(row.brand)||!label(row.model))return null;
 const values=unpackCoarse(row.coarse);return values?{referenceKey:row.referenceKey,productKey:row.productKey,brand:row.brand,model:row.model,signature:{version:VISUAL_REFERENCE_VERSION,values}}:null;
}
