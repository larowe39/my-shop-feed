import {createHash} from "node:crypto";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const marker='tessedit_pageseg_mode: "6"';
/** Source-only variant. No downloads, output writes, or release enablement.
 * Pin the independently reviewed coordinator digest; the single edit selects
 * Tesseract's sparse layout mode, not a different provider or automatic retry. */
export function buildSparseLocalLabelWorker({source,expectedSha256,explicitReviewOnly}={}){
 if(explicitReviewOnly!==true||!(source instanceof Uint8Array)||source.byteLength<100||source.byteLength>128*1024||
    typeof expectedSha256!=="string"||! /^[a-f0-9]{64}$/.test(expectedSha256)||hash(source)!==expectedSha256)return null;
 const text=Buffer.from(source).toString("utf8");
 if(text.split(marker).length!==2)return null;
 const worker=Buffer.from(text.replace(marker,'tessedit_pageseg_mode: "11"'),"utf8");
 return {worker,receipt:{schema:"penchant-sparse-label-coordinator-v1",sourceSha256:expectedSha256,workerSha256:hash(worker),bytes:worker.length,
    filename:"recognize-sparse-worker.js",runtimeEnabled:false,explicitReviewOnly:true}};
}
