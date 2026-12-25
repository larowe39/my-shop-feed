// This is suggestion ordering, not brand identity. Do not deduplicate by
// accent-folded/compact words: distinct manufacturers can have similar names.
export const EXACT_BRAND_SUGGESTION_RANK = process.env.EXPO_PUBLIC_PENCHANT_EXACT_BRAND_SUGGESTION_RANK === "1";
export const SHORT_BRAND_PREFIX_SEARCH = EXACT_BRAND_SUGGESTION_RANK && process.env.EXPO_PUBLIC_PENCHANT_SHORT_BRAND_PREFIX_SEARCH === "1";
// For only the ASCII two-character typeahead case tested against the
// trigram index, use prefix rather than an unindexable contains pattern.
// Single-character exact and non-ASCII/multi-character behavior stays intact.
export function shortBrandPrefixSearch(term:string,enabled=SHORT_BRAND_PREFIX_SEARCH):boolean {
  return enabled && /^[a-z0-9]{2}$/i.test(term.trim());
}

export function foldedBrandWords(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

const compact = (value: string) => foldedBrandWords(value).replace(/ /g, "");

export function typedCompactBrandSlug(value: string): string | null {
  const words = foldedBrandWords(value);
  const joined = words.replace(/ /g, "");
  return words.includes(" ") && /^[a-z0-9]{2,80}$/.test(joined) ? joined : null;
}

export function matchesFoldedStarterBrand(label: string, term: string): boolean {
  const key = foldedBrandWords(term);
  return !!key && (foldedBrandWords(label).includes(key) || compact(label).includes(compact(term)));
}

export function rankUploadBrandSuggestions<T extends { name: string }>(term: string, candidates: readonly T[]): T[] {
  const q = foldedBrandWords(term);
  if (!q) return [];
  const joined = compact(q);
  const rank = (label: string) => {
    const words = foldedBrandWords(label);
    const code = compact(label);
    if (words === q) return 0;
    if (code === joined) return 1;
    if (words.startsWith(q)) return 2;
    if (code.startsWith(joined)) return 3;
    if (words.includes(q) || code.includes(joined)) return 4;
    // Canonical alias matches from the bounded backend read stay available.
    return 5;
  };
  return [...candidates].sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)).slice(0, 12);
}

// A normalized name is a *search key*, not an identity. Canonical brand
// names are not unique in the catalog. Never collapse two catalog IDs or
// promote a same-name starter into an unrelated canonical brand.
export type BrandIdentityRow = {id:string|null;slug:string;name:string};
export function mergeUploadBrandIdentities<T extends BrandIdentityRow>(live:readonly T[],starter:readonly T[]):T[]{
  const canonical=new Map<string,T>(),conflictingIds=new Set<string>();
  const slugs=new Map<string,string>(),conflictingSlugs=new Set<string>();
  for(const row of live){
    if(!row.id||!row.slug||!row.name.trim())continue;
    const previous=canonical.get(row.id);
    if(previous&&(previous.slug!==row.slug||previous.name!==row.name))conflictingIds.add(row.id);
    else if(!previous)canonical.set(row.id,row);
    const priorId=slugs.get(row.slug);
    if(priorId&&priorId!==row.id)conflictingSlugs.add(row.slug);
    else slugs.set(row.slug,row.id);
  }
  const rows=[...canonical.values()].filter(row=>!conflictingIds.has(row.id!)&&!conflictingSlugs.has(row.slug));
  const seenStarter=new Set<string>();
  for(const row of starter){
    if(row.id!==null||!row.slug||!row.name.trim()||slugs.has(row.slug)||seenStarter.has(row.slug))continue;
    seenStarter.add(row.slug);rows.push(row);
  }
  return rows;
}

export function brandIdentityChoiceLabel<T extends BrandIdentityRow>(row:T,choices:readonly T[]){
  const sameName=foldedBrandWords(row.name);
  const ambiguous=choices.some(other=>(other.id!==row.id||other.slug!==row.slug)&&foldedBrandWords(other.name)===sameName);
  return ambiguous?row.name+" · "+(row.id?"catalog "+row.slug:"starter "+row.slug):row.name;
}

// Literal name reads are separate from the bounded contains read. Do not
// turn punctuation/casefolded matches into an identity or silently choose
// between multiple exact names.
export function exactTypedBrandName(label:string,query:string){
  const typed=query.trim().slice(0,80).replace(/[\u0000-\u001f*]/g," ").trim();
  return !!typed&&label.trim().normalize("NFC").toLocaleLowerCase("en-US")===typed.normalize("NFC").toLocaleLowerCase("en-US");
}


// Some real brand names are a single Latin or non-Latin character. A
// one-character query may run a bounded literal name lookup, never a broad
// contains/prefix/alias query. NFC absorbs a decomposed accent.
export function shortExactBrandName(value:string):string|null {
  const term=value.trim().normalize("NFC");
  return /^\p{L}$|^\p{N}$/u.test(term)?term:null;
}
export function canSearchUploadBrand(value:string,enabled=EXACT_BRAND_SUGGESTION_RANK):boolean {
  return value.trim().length>=2||enabled&&shortExactBrandName(value)!==null;
}
export function shortExactBrandRows<T extends BrandIdentityRow>(rows:readonly T[],term:string,limit:number){
  if(!shortExactBrandName(term)||!Number.isInteger(limit)||limit<1)return {rows:[] as T[],complete:false};
  const literal=rows.filter(row=>row.id&&row.slug&&exactTypedBrandName(row.name,term));
  const merged=mergeUploadBrandIdentities(literal,[]);
  return {rows:merged,complete:rows.length<limit&&literal.length===rows.length&&merged.length===rows.length};
}

type BrandReadScope={kind:"contains"|"prefix"|"slug-prefix"|"slug-exact";term:string}|{kind:"ids";ids:readonly string[]};
const catalogUuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const literalBrandWords=(value:string)=>value.normalize("NFC").toLocaleLowerCase("en-US");
export function brandLiteralLookupTerm(term:string){
  return term.trim().slice(0,80).replace(/[\u0000-\u001f*]/g," ").trim();
}
// Query results are positive suggestions only when the returned brand
// identity and the exact query scope agree. Invalid/foreign/duplicate rows
// are not evidence that a missing brand does not exist.
export function verifyUploadBrandPage(value:unknown,scope:BrandReadScope,limit:number):{rows:BrandIdentityRow[];coherent:boolean;limited:boolean}{
  if(!Array.isArray(value)||!Number.isInteger(limit)||limit<1)return {rows:[],coherent:false,limited:false};
  let coherent=value.length<=limit;
  const items:BrandIdentityRow[]=[],seen=new Set<string>();
  for(const raw of value.slice(0,limit)){
    if(!raw||typeof raw!=="object"||typeof raw.id!=="string"||!catalogUuid.test(raw.id)||
      typeof raw.slug!=="string"||!raw.slug.trim()||typeof raw.name!=="string"||!raw.name.trim()){
      coherent=false;continue;
    }
    const match=scope.kind==="ids"?scope.ids.includes(raw.id):
      scope.kind==="slug-prefix"?raw.slug.startsWith(scope.term):
      scope.kind==="slug-exact"?raw.slug===scope.term:
      scope.kind==="prefix"?literalBrandWords(raw.name).startsWith(literalBrandWords(scope.term)):
      literalBrandWords(raw.name).includes(literalBrandWords(scope.term));
    if(!match){coherent=false;continue;}
    if(seen.has(raw.id))coherent=false;
    seen.add(raw.id);items.push({id:raw.id,slug:raw.slug,name:raw.name});
  }
  const rows=mergeUploadBrandIdentities(items,[]);
  if(rows.length!==seen.size)coherent=false;
  if(scope.kind==="ids"&&rows.length!==scope.ids.length)coherent=false;
  return {rows,coherent,limited:scope.kind!=="ids"&&value.length>=limit};
}

// An offline starter's slug is a lookup key, not proof of a canonical
// manufacturer. Only an exact, case-insensitive name + slug confirmation
// may hydrate that starter into a canonical brand for downstream products.
export function verifiedStarterBrandId(starter:BrandIdentityRow,response:unknown):string|null {
  if(starter.id!==null||!starter.slug.trim()||!starter.name.trim()||!Array.isArray(response)||response.length!==1)return null;
  const row=response[0];
  if(!row||typeof row!=="object"||typeof row.id!=="string"||!catalogUuid.test(row.id)||
     row.slug!==starter.slug||typeof row.name!=="string"||!exactTypedBrandName(row.name,starter.name))return null;
  return row.id;
}
