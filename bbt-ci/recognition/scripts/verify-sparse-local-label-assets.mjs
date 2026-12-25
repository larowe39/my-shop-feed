import {createHash} from "node:crypto";
import {lstatSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {buildSparseLocalLabelWorker} from "./build-sparse-local-label-worker.mjs";

// Exact locally exercised asset set, not an upstream signature or deployed proof.
// A changed library/version must be deliberately reviewed and re-pinned.
export const pinnedAssets=Object.freeze({
 "recognize-worker.js":"5b85d12052860bd64d79963dc6e0d07e678c8566db0a22ca8af7a923a1439b72",
 "tesseract.min.js":"10fff78484067759c43028a02a72d76d0b90eb17302bb23b58a9ec5410bc928b",
 "worker.min.js":"38645599043239c0eb6db08a6504a92dcdc292200535f3e9339cd77c4443b842",
 "tesseract-core-lstm.wasm.js":"775a35df6f2ae100e02609443e6bd5cafcd07983dd6175454ca4a432a7730687",
 "tesseract-core-simd-lstm.wasm.js":"9d7c43fb206dc9f48475228b46bf35f888fa9e6259da2e67d5a75c77049f2dc7",
 "eng.traineddata.gz":"45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91",
});
const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const regular=path=>{const info=lstatSync(path);if(!info.isFile()||info.isSymbolicLink()||info.size>8*1024*1024)throw Error("Expected bounded regular file");return readFileSync(path);};

export function verifySparseLocalLabelAssets(directory,{prepare=false}={}){
 const info=lstatSync(directory);
 if(!info.isDirectory()||info.isSymbolicLink())throw Error("Expected a local regular asset directory");
 const observed={};
 let coordinator;
 for(const [name,pin] of Object.entries(pinnedAssets)){
   const bytes=regular(join(directory,name));
   if(digest(bytes)!==pin)throw Error("Asset digest mismatch: "+name);
   observed[name]={sha256:pin,bytes:bytes.length};if(name==="recognize-worker.js")coordinator=bytes;
 }
 const proposed=buildSparseLocalLabelWorker({source:coordinator,expectedSha256:pinnedAssets["recognize-worker.js"],explicitReviewOnly:true});
 if(!proposed)throw Error("Could not derive distinct sparse asset");
 const sparse=join(directory,proposed.receipt.filename);
 if(prepare)writeFileSync(sparse,proposed.worker,{flag:"wx"});
 const sparseBytes=regular(sparse);
 if(!sparseBytes.equals(proposed.worker)||digest(sparseBytes)!==proposed.receipt.workerSha256)throw Error("Sparse coordinator mismatch");
 observed[proposed.receipt.filename]={sha256:digest(sparseBytes),bytes:sparseBytes.length};
 return {schema:"penchant-sparse-label-static-assets-v1",assets:observed,scope:"local files only",runtimeEnabled:false,physicalDeviceVerified:false,deploymentAuthorized:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [directory,option,...extra]=process.argv.slice(2);
 if(!directory||extra.length||option!==undefined&&option!=="--prepare-new")throw Error("Usage: node scripts/verify-sparse-local-label-assets.mjs DIRECTORY [--prepare-new]");
 console.log(JSON.stringify(verifySparseLocalLabelAssets(directory,{prepare:option==="--prepare-new"}),null,2));
}
