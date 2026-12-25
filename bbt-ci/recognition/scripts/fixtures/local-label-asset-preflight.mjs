import {readFileSync,statSync,lstatSync} from "node:fs";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {verifySparseLocalLabelAssets} from "../verify-sparse-local-label-assets.mjs";

// The worker and bundled model are ignored build artifacts. A clean
// checkout can be source-valid while missing them; fail before expensive
// Metro export instead of reporting an app recognition regression.
export const requiredLocalLabelAssets=[
  "recognize-worker.js","tesseract.min.js","worker.min.js",
  "tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js","eng.traineddata.gz",
  "client-bundle-notices.txt","worker-bundle-notices.txt","tesseract-license.md","core-license.txt",
];
export function sparseLabelFixtureRequired(env){
 return env.PENCHANT_SMOKE_LABEL_CROP_CONTROL_THEME!=null||
  env.PENCHANT_SMOKE_FOREGROUND_LABEL==="sparse"||
  env.PENCHANT_SMOKE_POSSIBLE_PRINTED_BRAND==="on";
}
export function assertLocalLabelFixtureAssets(repo,{sparse=false}={}){
  const root=join(repo,"public","penchant-local-label-v1");
  const staged=()=>Error("Missing or stale pinned local label assets. Run the offline tools/local-label-ocr/stage-assets.mjs preparation with locked dependencies before this fixture.");
  for(const name of requiredLocalLabelAssets){
    try{const entry=statSync(join(root,name));if(!entry.isFile()||entry.size===0)throw staged();}
    catch{throw staged();}
  }
  try{
    if(!readFileSync(join(root,"recognize-worker.js")).equals(readFileSync(join(repo,"tools","local-label-ocr","recognize-worker.js"))))throw staged();
  }catch{throw staged();}
  if(sparse){
    // A sparse fixture is derived from the exact pinned primary coordinator,
    // not copied from a donor, guessed from an untrusted worker, or fetched.
    // Refuse an unexpected existing file and never overwrite it.
    const destination=join(root,"recognize-sparse-worker.js");
    const ignored=spawnSync("git",["check-ignore","-q","--",destination],{cwd:repo,stdio:"ignore",timeout:10000});
    if(ignored.error||ignored.status!==0)throw Error("Sparse label fixture is not an ignored build artifact.");
    let missing=false;
    try{const entry=lstatSync(destination);if(!entry.isFile()||entry.isSymbolicLink())throw Error("Unsafe sparse fixture.");}
    catch(error){if(error.code!=="ENOENT")throw error;missing=true;}
    if(missing)verifySparseLocalLabelAssets(root,{prepare:true});
    verifySparseLocalLabelAssets(root);
  }
}
