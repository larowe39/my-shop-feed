// Source-only build of a fixed three-module same-origin worker asset set.
// Never writes into the app public directory automatically. The test uses
// the returned modules in its isolated loopback origin; release requires
// independently reviewed source/rights, deployment and device readiness.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url),ts=require("typescript");
const mappings={
 "classicalReferenceWorkerEntry":"worker.js",
 "classicalReferenceWorkerProtocol":"classical-worker-protocol.js",
 "classicalFeatureReference":"classical-feature-reference.js",
};
export function buildClassicalWorkerAssets(){
 const assets=new Map();
 for(const [source,name] of Object.entries(mappings)){
  const code=readFileSync(new URL(`../lib/${source}.ts`,import.meta.url),"utf8");
  const result=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
  if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw Error("Could not compile local worker source.");
  const js=result.outputText.replace(/from ["']\.\/([A-Za-z]+)\.ts["']/g,(_,dep)=>{if(!mappings[dep])throw Error("Unreviewed worker module dependency.");return `from "./${mappings[dep]}"`;});
  // No source maps or path/credential metadata in the static module asset.
  if(/\b(?:importScripts|fetch|XMLHttpRequest|WebSocket|indexedDB|localStorage|eval)\s*\(/.test(js))throw Error("Unexpected worker API.");
  assets.set(name,js);
 }
 return assets;
}
export function classicalWorkerAssetManifest(assets=buildClassicalWorkerAssets()){
 return {scope:"source-only same-origin fixture",entry:"worker.js",files:[...assets].map(([name,body])=>({name,bytes:Buffer.byteLength(body),sha256:createHash("sha256").update(body).digest("hex")})),deployed:false,rightsVerified:false};
}
