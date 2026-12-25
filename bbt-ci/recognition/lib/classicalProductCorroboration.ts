// Future source-only admission boundary for real local geometry proposals.
// Matching geometry is not brand/model proof: an absent near-lookalike can
// match a known reference. This function never reads a photo, fetches a
// provider, writes fields or enables a feature.
import {hasOtherCompleteReviewedMakerForName} from "./localKnownPrintedBrand.ts";
import {localPhotoReviewEvidence,type LocalPhotoReviewEvidence} from "./localPhotoReviewEvidence.ts";
import {isCurrentPhotoReview,type ReviewScope} from "./photoSuggestionReview.ts";
import type {LabelBrand,LabelObservation,LabelProduct} from "./photoLabelCatalogEvidence.ts";
type Product=LabelProduct&Readonly<{tradeItemCodes?:readonly string[]}>;
type Binding=Readonly<{referenceProductKey:string;canonicalProductKey:string}>;
type Geometry=Readonly<{state:"review-only";productKey:string;inliers:number;competitorInliers:number}>;
type Options=Readonly<{
 explicitlyRequested:boolean;catalogScopeComplete:boolean;
 geometry:Geometry|null;geometryScope:ReviewScope;printedScope:ReviewScope;current:ReviewScope;
 bindings:readonly Binding[];brands:readonly LabelBrand[];products:readonly Product[];
 // Must originate from an independent on-device printed-label/barcode
 // reader of this same photo, never text derived from the geometry candidate.
 observations:readonly LabelObservation[];printedCodes:readonly string[];
}>;
type Refusal={state:"not-requested"|"stale"|"unavailable"|"insufficient-evidence"|"conflict"};
type Result=Refusal|{state:"corroborated-review";scope:ReviewScope;evidence:LocalPhotoReviewEvidence};
const token=(v:unknown)=>typeof v==="string"&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(v);
const text=(v:unknown,max=160)=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const scopeValid=(s:ReviewScope)=>!!s&&[s.photoRevision,s.accountRevision,s.requestRevision].every(v=>Number.isSafeInteger(v)&&v>=0);
const strings=(rows:readonly unknown[]|undefined,limit:number)=>rows===undefined||Array.isArray(rows)&&rows.length<=limit&&rows.every(v=>text(v));
export function corroborateClassicalProductReview(o:Options):Result{
 if(o.explicitlyRequested!==true)return {state:"not-requested"};
 if(!scopeValid(o.geometryScope)||!scopeValid(o.printedScope)||!scopeValid(o.current)||
   !isCurrentPhotoReview(o.geometryScope,o.current)||!isCurrentPhotoReview(o.printedScope,o.current))return {state:"stale"};
 const g=o.geometry;
 if(o.catalogScopeComplete!==true||!g||Object.keys(g).length!==4||g.state!=="review-only"||!token(g.productKey)||
   !Number.isInteger(g.inliers)||g.inliers<8||g.inliers>48||!Number.isInteger(g.competitorInliers)||
   g.competitorInliers<0||g.competitorInliers>=8||g.inliers-g.competitorInliers<4||g.competitorInliers>=g.inliers*.65||
   !Array.isArray(o.bindings)||o.bindings.length<2||o.bindings.length>96||
   !Array.isArray(o.brands)||o.brands.length<1||o.brands.length>64||
   !Array.isArray(o.products)||o.products.length<2||o.products.length>256||
   !Array.isArray(o.observations)||o.observations.length>32||!Array.isArray(o.printedCodes)||o.printedCodes.length>12||
   o.observations.some(v=>!v||Object.keys(v).length!==2||!text(v.text)||!Number.isFinite(v.confidence)||v.confidence<0||v.confidence>1)||
   o.printedCodes.some(v=>!text(v,32)))return {state:"unavailable"};
 const brands=new Set<string>(),products=new Map<string,Product>(),bindings=new Map<string,string>(),mapped=new Set<string>();
 for(const b of o.brands){
  if(!b||!token(b.key)||brands.has(b.key)||!text(b.name,80)||!strings(b.aliases,8))return {state:"unavailable"};
  brands.add(b.key);
 }
 for(const p of o.products){
  if(!p||!token(p.key)||products.has(p.key)||!brands.has(p.brandKey)||!text(p.name,80)||!token(p.category)||
    !Array.isArray(p.models)||!strings(p.models,8)||!strings(p.verifiedPrintedNames,8)||!strings(p.tradeItemCodes,8))return {state:"unavailable"};
  products.set(p.key,p);
 }
 for(const b of o.bindings){
  if(!b||Object.keys(b).length!==2||!token(b.referenceProductKey)||bindings.has(b.referenceProductKey)||!products.has(b.canonicalProductKey)||mapped.has(b.canonicalProductKey))return {state:"unavailable"};
  bindings.set(b.referenceProductKey,b.canonicalProductKey);mapped.add(b.canonicalProductKey);
 }
 const expected=bindings.get(g.productKey);
 if(!expected)return {state:"unavailable"};
 const expectedBrand=o.brands.find(brand=>brand.key===products.get(expected)?.brandKey);
 if(!expectedBrand)return {state:"unavailable"};
 if(hasOtherCompleteReviewedMakerForName(o.observations,expectedBrand.name))return {state:"conflict"};
 // Broad independent catalog input may include competitors not represented
 // in the geometry cohort. A detected rival conflicts rather than narrowing
 // the printed lookup to the geometry winner.
 const independent=localPhotoReviewEvidence(o.observations,o.printedCodes,o.brands,o.products);
 if(!independent.product||!independent.brand)return {state:"insufficient-evidence"};
 if(independent.product.key!==expected||independent.product.brandKey!==products.get(expected)?.brandKey)return {state:"conflict"};
 return {state:"corroborated-review",scope:{...o.current},evidence:independent};
}
