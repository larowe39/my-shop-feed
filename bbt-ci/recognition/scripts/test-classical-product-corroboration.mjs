import {test} from "node:test";import assert from "node:assert/strict";
import {corroborateClassicalProductReview as review} from "../lib/classicalProductCorroboration.ts";
import {applyReviewedPhotoSuggestions} from "../lib/photoSuggestionReview.ts";
const scope={photoRevision:2,accountRevision:1,requestRevision:3},high=text=>({text,confidence:.96});
const brands=[{key:"brand-a",name:"Fixture Workshop"},{key:"brand-b",name:"Fixture Audio"}];
const products=[
 {key:"product-a",brandKey:"brand-a",name:"Ratchet R94",models:["R094"],category:"tools",tradeItemCodes:["00012345678905"]},
 {key:"product-b",brandKey:"brand-a",name:"Ratchet R62",models:["R062"],category:"tools"},
 {key:"product-c",brandKey:"brand-b",name:"Speaker B12",models:["B012"],category:"electronics",tradeItemCodes:["4006381333931"]},
];
const bindings=[{referenceProductKey:"opaque-a",canonicalProductKey:"product-a"},{referenceProductKey:"opaque-c",canonicalProductKey:"product-c"}];
const input={explicitlyRequested:true,catalogScopeComplete:true,geometry:{state:"review-only",productKey:"opaque-a",inliers:20,competitorInliers:2},geometryScope:scope,printedScope:scope,current:scope,bindings,brands,products,observations:[high("Fixture Workshop"),high("R094")],printedCodes:[]};
const run=changes=>review({...input,...changes});
test("matching distinct printed model can corroborate base identity for explicit review, never apply by itself",()=>{
 const r=run({});assert.equal(r.state,"corroborated-review");assert.equal(r.evidence.product.key,"product-a");
 const draft={caption:"My own words",brand:"",userEdited:["caption"]};
 const args={draft,requested:r.scope,current:scope,suggestion:r.evidence.suggestion,verifiedBrand:r.evidence.brand,verifiedProduct:r.evidence.product};
 assert.deepEqual(applyReviewedPhotoSuggestions({...args,accepted:[]}),{});
 assert.deepEqual(applyReviewedPhotoSuggestions({...args,accepted:["brand","product","category"]}),{brand:"Fixture Workshop",brandKey:"brand-a",productKey:"product-a",category:"tools"});
 assert.doesNotMatch(JSON.stringify(r),/R094|My own words|https?:|caption|opaque-a/);
});
test("strong geometry or a generic brand alone cannot create a linked suggestion",()=>{
 for(const observations of [[],[high("Fixture Workshop")],[high("Fixture Workshop"),{text:"R094",confidence:.4}]])assert.deepEqual(run({observations}),{state:"insufficient-evidence"});
});
test("separately read exact barcode may corroborate but is not exposed",()=>{
 const r=run({observations:[],printedCodes:["012345678905"]});
 assert.equal(r.state,"corroborated-review");assert.equal(r.evidence.product.key,"product-a");assert.doesNotMatch(JSON.stringify(r),/012345678905/);
});
test("unrepresented rival with printed same-brand model or other-brand code is blocked",()=>{
 assert.deepEqual(run({observations:[high("Fixture Workshop"),high("R062")]}),{state:"conflict"});
 assert.deepEqual(run({observations:[],printedCodes:["4006381333931"]}),{state:"conflict"});
 assert.deepEqual(run({observations:[high("Fixture Workshop"),high("R094"),high("R062")]}),{state:"insufficient-evidence"});
});
test("photo, account or request retirement independently blocks either evidence tier",()=>{
 for(const field of ["photoRevision","accountRevision","requestRevision"])for(const key of ["geometryScope","printedScope","current"])assert.deepEqual(run({[key]:{...scope,[field]:scope[field]+1}}),{state:"stale"});
});
test("unreviewed, incomplete, ambiguous and malformed scope cannot bind",()=>{
 assert.deepEqual(run({explicitlyRequested:false}),{state:"not-requested"});
 for(const overrides of [
  {catalogScopeComplete:false},{geometry:null},{geometry:{...input.geometry,competitorInliers:8}},{geometry:{...input.geometry,productKey:"missing"}},
  {bindings:[bindings[0],bindings[0]]},{bindings:[...bindings,{referenceProductKey:"another-a",canonicalProductKey:"product-a"}]},
  {products:[...products,products[0]]},{observations:[{text:null,confidence:.96}]},{printedCodes:[null]},{observations:Array(33).fill(high("R094"))},
 ])assert.deepEqual(run(overrides),{state:"unavailable"});
});
test("geometry winner with an additional unfamiliar exact retail code is not corroborated",()=>{
 assert.deepEqual(run({observations:[],printedCodes:["012345678905","9780201379624"]}),{state:"insufficient-evidence"});
 assert.deepEqual(run({printedCodes:["012345678905","9780201379624"]}),{state:"insufficient-evidence"});
 assert.equal(run({observations:[],printedCodes:["012345678905","00012345678905"]}).state,"corroborated-review");
});

test("geometry and exact barcode cannot overrule a complete competing maker outside the bounded cohort",()=>{
 const observations=[...input.observations,{text:"LL BEAN",confidence:.8}];
 assert.deepEqual(run({observations}),{state:"conflict"});
 assert.deepEqual(run({observations,printedCodes:["012345678905"]}),{state:"conflict"});
 assert.deepEqual(run({observations:[...input.observations,{text:"BUCK MASON",confidence:.99}]}),{state:"conflict"});
 assert.equal(run({observations:[...input.observations,{text:"LL BEAN",confidence:.74}]}).state,"corroborated-review");
});

test("a canonical maker from name hints can corroborate itself but not a distinct observed label",()=>{
 const brands=[{key:"brand-a",name:"Buck Mason"},{key:"brand-b",name:"Fixture Audio"}];
 const own=[high("BUCK MASON"),high("R094")];
 assert.equal(run({brands,observations:own}).state,"corroborated-review");
 assert.equal(run({brands,observations:own,printedCodes:["012345678905"]}).state,"corroborated-review");
 assert.deepEqual(run({brands,observations:[...own,{text:"LL BEAN",confidence:.8}]}),{state:"conflict"});
});
