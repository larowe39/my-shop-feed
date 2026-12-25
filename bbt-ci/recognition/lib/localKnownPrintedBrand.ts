import brands from "./uploadCatalogBrands.json" with {type:"json"};
import food from "./uploadFoodDrinkCatalog.json" with {type:"json"};
import roster from "./reviewedBrandNameHints.json" with {type:"json"};
import {LOCAL_BRAND_NAME_HINTS} from "./reviewedBrandNameHints.ts";
import type {WebLabelLine} from "./readLocalWebLabel";
export const LOCAL_KNOWN_BRAND_REVIEW=process.env.EXPO_PUBLIC_PENCHANT_LOCAL_KNOWN_BRAND_REVIEW==="1";
export type LocalKnownPrintedBrand={id:null;slug:string;name:string};
const clean=(value:string)=>value.normalize("NFKD").replace(/\p{M}/gu,"").toLocaleLowerCase("en-US").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const validText=(line:WebLabelLine)=>!!line&&typeof line.text==="string"&&line.text.length<=160&&!/[\p{C}@]|https?:\/\/|www\./iu.test(line.text)&&
 Number.isFinite(line.confidence)&&line.confidence>=0&&line.confidence<=1;
const valid=(line:WebLabelLine)=>validText(line)&&line.confidence>=.85;
const unique=[...new Map([...brands,...food.brands].map(b=>[b.slug,b])).values()];
const choices=unique.map(brand=>({brand,forms:[clean(brand.name),...(brand.slug==="red-bull"?["redbull"]:brand.slug==="ski-doo"?["skidoo"]:brand.slug==="ll-bean"?["ll bean","llbean"]:[])].filter(v=>v.replace(/ /g,"").length>=3)}));
const contains=(line:string,phrase:string)=>(" "+line+" ").includes(" "+phrase+" ");
// The pinned real local reader consistently transcribed synthetic SKI-DOO
// and SKIDOO exactly at .86–.89, below its usual .94 name threshold. Only
// this complete maker token may receive the lower-confidence *manual*
// proposal, with a well-formed observed line box. No fuzzy text, inferred
// year, product, competing-maker choice or automatic tag is unlocked.
function calibratedSkiDooLine(line:WebLabelLine){
 const b=line.bounds;
 return line.confidence>=.86&&/^ski(?:[-‐‑–—])?doo$/i.test(line.text)&&!!b&&
  [b.left,b.right,b.top,b.bottom].every(Number.isFinite)&&
  b.left>=0&&b.top>=0&&b.right<=1&&b.bottom<=1&&b.left<b.right&&b.top<b.bottom;
}

/** Only reviewed local brand names, never an ID or a product inference.
 * Exact complete high-confidence label line and no competing visible brand.
 * This result is always a proposal, never an automatically applied tag. */
export function localKnownPrintedBrand(lines:readonly WebLabelLine[]):LocalKnownPrintedBrand|null{
 if(!Array.isArray(lines)||lines.length>32)return null;
 const observed=lines.filter(valid).map(line=>({text:clean(line.text),confidence:line.confidence,calibratedSkiDoo:calibratedSkiDooLine(line)})).filter(line=>line.text);
 const exact=choices.filter(({brand,forms})=>observed.some(line=>forms.includes(line.text)&&(line.confidence>=.94||(brand.slug==="ski-doo"&&line.calibratedSkiDoo))));
 if(exact.length!==1)return null;
 const current=exact[0];
 const others=choices.filter(c=>c.brand.slug!==current.brand.slug);
 if(others.some(({forms})=>observed.some(line=>forms.some(form=>line.text===form||(form.length>=4&&contains(line.text,form))))))return null;
 // Even a separately readable .75-.85 competing known maker can make
 // a strong exact maker ambiguous. Never promote the weak name; abstain
 // rather than offering a false single-maker recovery after a model veto.
 // This applies consistently to both strong and calibrated Ski-Doo picks.
 if(lines.some(line=>validText(line)&&line.confidence>=.75&&line.confidence<.85&&
   others.some(({forms})=>forms.some(form=>clean(line.text)===form||(form.length>=4&&contains(clean(line.text),form))))))return null;
 if(hasOtherCompleteReviewedMaker(lines,current.brand.slug))return null;
 return {id:null,slug:current.brand.slug,name:current.brand.name};
}

/** Only reviewed catalog slugs are retained from a whole-photo read.
 * A weaker readable competing name prevents quick single-line recovery,
 * without keeping or exposing raw background OCR. */
export function observedPrintedMakerSlugs(lines:readonly WebLabelLine[]):readonly string[]{
 if(!Array.isArray(lines)||lines.length>32)return [];
 const observed=lines.filter(line=>validText(line)&&line.confidence>=.75).map(line=>clean(line.text));
 return choices.filter(({forms})=>observed.some(text=>forms.some(form=>text===form||(form.length>=4&&contains(text,form))))).map(row=>row.brand.slug);
}

/** Distinct, independently exact high-confidence printed maker names. This
 * is only a choice presented to the creator when several known labels appear
 * in one photo, never a product inference or automatic tag. No raw text,
 * score, location or canonical ID escapes this helper. */
export function localCompetingPrintedBrands(lines:readonly WebLabelLine[]):readonly LocalKnownPrintedBrand[]{
 if(!Array.isArray(lines)||lines.length>32)return [];
 const found=new Map<string,LocalKnownPrintedBrand>();
 for(const line of lines){
  if(!line||!valid(line)||line.confidence<.94)continue;
  const form=clean(line.text);
  const exact=choices.filter(choice=>choice.forms.includes(form));
  // A colliding alias is not independent evidence for any brand.
  if(exact.length!==1)continue;
  const {brand}=exact[0];
  found.set(brand.slug,{id:null,slug:brand.slug,name:brand.name});
 }
 if(found.size<2||found.size>4)return [];
 return [...found.values()];
}


// Name-only roster entries are not product-backed catalog identities. A
// separate opt-in permits a manual, single-name proposal from a bounded
// complete local read. No crop recovery, spelling repair, product, category,
// source or canonical ID is inferred. Already catalog-backed names remain
// in the unchanged catalog path.
export const LOCAL_PRINTED_NAME_HINT_REVIEW=LOCAL_BRAND_NAME_HINTS&&LOCAL_KNOWN_BRAND_REVIEW&&
 process.env.EXPO_PUBLIC_PENCHANT_LOCAL_PRINTED_NAME_HINT_REVIEW==="1";
const catalogNameKeys=new Set(choices.flatMap(({brand,forms})=>[clean(brand.slug).replace(/ /g,""),...forms.map(form=>form.replace(/ /g,""))]));
const nameHints=roster.filter(row=>!catalogNameKeys.has(clean(row.name).replace(/ /g,"")))
 .map(row=>({brand:{...row,id:null} as LocalKnownPrintedBrand,form:clean(row.name)}));
// Complete competing reviewed maker lines are a recognition safety veto,
// independently of whether the name-only suggestion UI is enabled. Catalog
// aliases require an already-readable line; name-only hints must be strong
// complete distinctive names. Pure, bounded; never retains OCR or reveals it.
export function observedCompleteReviewedMakerSlugs(lines:readonly WebLabelLine[]):readonly string[]{
 if(!Array.isArray(lines)||lines.length>32)return [];
 const found=new Set<string>();
 for(const line of lines){
   if(!validText(line)||line.confidence<.75)continue;
   const form=clean(line.text);
   for(const choice of choices)if(choice.forms.includes(form))found.add(choice.brand.slug);
   if(line.confidence>=.94)for(const hint of nameHints){
     if(hint.form.replace(/ /g,"").length>=6&&form===hint.form)found.add(hint.brand.slug);
   }
 }
 return [...found];
}
// Only a diagnostic for an already-unsuggested read, not an identity
// claim. Contained catalog maker phrases and distinct complete names can
// explain why recognition abstained without exposing any raw label text.
export function hasCompetingReviewedMakerEvidence(lines:readonly WebLabelLine[]):boolean{
 return new Set([...observedPrintedMakerSlugs(lines),...observedCompleteReviewedMakerSlugs(lines)]).size>1;
}
// Canonical catalog identities may be UUIDs or scoped synthetic keys. Use
// the expected canonical maker NAME only to resolve independently reviewed
// forms, never a supplied alias or a geometry prediction. This catches a
// distinct complete maker that lies outside a bounded catalog cohort.
export function hasOtherCompleteReviewedMakerForName(lines:readonly WebLabelLine[],expectedName:string):boolean{
 if(typeof expectedName!=="string"||expectedName.length>80)return false;
 const form=clean(expectedName);
 const expected=[
  ...choices.filter(row=>row.forms.includes(form)).map(row=>row.brand.slug),
  ...nameHints.filter(row=>row.form===form).map(row=>row.brand.slug),
 ];
 const observed=observedCompleteReviewedMakerSlugs(lines);
 if(expected.length>1)return observed.length>0;
 return observed.some(slug=>slug!==expected[0]);
}
export function hasOtherCompleteReviewedMaker(lines:readonly WebLabelLine[],expectedSlug:string):boolean{
 return observedCompleteReviewedMakerSlugs(lines).some(slug=>slug!==expectedSlug);
}
export type PrintedNameHintReview={state:"none"}|{state:"ambiguous"}|{state:"review";brand:LocalKnownPrintedBrand};
export function reviewPrintedNameHint(lines:readonly WebLabelLine[],enabled=LOCAL_PRINTED_NAME_HINT_REVIEW):PrintedNameHintReview{
 if(!enabled||!Array.isArray(lines)||lines.length>32)return {state:"none"};
 const observed=lines.filter(line=>validText(line)&&line.confidence>=.75).map(line=>({text:clean(line.text),confidence:line.confidence}));
 const hints=nameHints.filter(({form})=>observed.some(line=>line.text===form||(form.length>=5&&contains(line.text,form))));
 if(!hints.length)return {state:"none"};
 // Any distinct supported maker is a veto, including a weaker competing
 // name, or a complete product label containing a catalog maker.
 if(hints.length!==1||observedPrintedMakerSlugs(lines).length)return {state:"ambiguous"};
 const {brand,form}=hints[0];
 // Short generic words (e.g. GAP) are not enough to identify a maker
 // from a photograph. Offer no automatic tag or product guess.
 if(form.replace(/ /g,"").length<4||!observed.some(line=>line.confidence>=.94&&line.text===form))return {state:"ambiguous"};
 return {state:"review",brand};
}
