import roster from "./reviewedBrandNameHints.json" with {type:"json"};
import {foldedBrandWords,rankUploadBrandSuggestions,shortBrandPrefixSearch} from "./uploadBrandSuggestionRank.ts";
import {webRetailBarcodeEnabled} from "./webRetailBarcodePolicy.ts";
type Brand={id:string|null;slug:string;name:string};
export const LOCAL_BRAND_NAME_HINTS=webRetailBarcodeEnabled(process.env.EXPO_PUBLIC_PENCHANT_LOCAL_BRAND_NAME_HINTS,
 process.env.EXPO_PUBLIC_SUPABASE_URL,process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY)&&process.env.EXPO_PUBLIC_PENCHANT_PHOTO_PRODUCT_LABEL==="1";
const key=(s:string)=>foldedBrandWords(s).replace(/ /g,"");
const names=roster.map(row=>({...row,id:null}));
/** Names are text help, not a catalog identity. A reserved local slug cannot
 * be used to find a canonical brand or product even if a backend has it. */
export const isReviewedBrandNameHint=(brand:Brand|null|undefined)=>!!brand&&brand.id===null&&
 names.some(row=>row.slug===brand.slug&&row.name===brand.name);
export const isNameHintSlug=(slug:unknown)=>typeof slug==="string"&&slug.startsWith("name-hint-");
/** Never compete with matching local catalog names or visible canonical rows
 * (including aliases/duplicate names). A hint does not certify global absence.
 * It is offered only as an explicit unlinked name choice, with no source. */
export function mergeReviewedBrandNameHints(term:string,base:readonly Brand[],known:readonly Brand[],enabled=LOCAL_BRAND_NAME_HINTS):Brand[]{
 if(!enabled||typeof term!=="string"||term.length>80||/[\p{C}]/u.test(term))return [...base];
 const q=key(term);if(q.length<2)return [...base];
 const occupied=new Set(known.concat(base).flatMap(row=>[key(row.name),key(row.slug)]));
 const prefix=shortBrandPrefixSearch(term);
 const hints=names.filter(row=>!occupied.has(key(row.name))&&!occupied.has(key(row.slug))&&
   (prefix?key(row.name).startsWith(q):key(row.name).includes(q)));
 if(!hints.length)return [...base];
 // Canonical and local product-backed choices keep the existing sort/cap.
 // A name hint is never inserted into a separate canonical lookup response.
 return rankUploadBrandSuggestions(term,[...base,...hints]).slice(0,12);
}
