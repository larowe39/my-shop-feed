import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createServer} from "node:http";
import {fileURLToPath} from "node:url";
import {assertLocalLabelFixtureAssets} from "./fixtures/local-label-asset-preflight.mjs";
import {buildClassicalWorkerAssets} from "./build-classical-local-worker.mjs";
import {strip} from "./fixtures/retail-barcode-jpeg.mjs";
const require=createRequire(import.meta.url),ts=require("typescript"),{chromium,webkit}=require(process.env.PENCHANT_PLAYWRIGHT_MODULE||"playwright-core");
const modules=["browserClassicalReferenceWorker","classicalReferenceWorkerProtocol","classicalFeatureReference","browserVisualReference","browserLabelBitmap","readLocalWebLabel","localVisualReference","localVisualDetailGate","packedVisualReference","shardedVisualReference","pagedVisualReference","photoSuggestionReview","photoPostCaption","listingMediaPolicy","stagingListingPhotos","syntheticClassicalReferenceFixture","browserRetailBarcodeReader.web","localRetailBarcodeJpeg","catalogTradeItemCode","barcodePhotoSourceSize","webRetailBarcodePolicy","stagingHeicUpload","catalogReadDeadline","classicalProductCorroboration","localPhotoReviewEvidence","photoLabelCatalogEvidence","localKnownPrintedBrand","reviewedBrandNameHints","uploadBrandSuggestionRank"];
test("same picked synthetic browser JPEG is read independently by the actual local worker and retail barcode decoder",async()=>{
 const actualOcr=process.env.PENCHANT_CLASSICAL_OCR_FIXTURE==="1";
 if(actualOcr)assertLocalLabelFixtureAssets(fileURLToPath(new URL("../",import.meta.url)));
 const ocrAssets=new Set(["recognize-worker.js","tesseract.min.js","worker.min.js","tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js","eng.traineddata.gz"]);
 const sources=new Map(modules.map(name=>[name,ts.transpileModule(readFileSync(new URL("../lib/"+name+".ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText]));
 // Only test-server adapters for the pinned installed dependency bytes. No
 // CDN, remote calls, runtime package changes, or simulated decoder outputs.
 const jpeg=readFileSync(require.resolve("jpeg-js/lib/decoder.js"),"utf8");
 const zxing=readFileSync(require.resolve("@zxing/library/umd/index.min.js"),"utf8");
 const wrappers=new Map([
 ["/jpeg-decoder.js","const module={exports:{}};const exports=module.exports;\n"+jpeg+"\nexport {decode};"],
 ["/zxing-decoder.js","const module={exports:{}};const exports=module.exports;\n"+zxing+"\nexport const RGBLuminanceSource=module.exports.RGBLuminanceSource,BinaryBitmap=module.exports.BinaryBitmap,HybridBinarizer=module.exports.HybridBinarizer,EAN13Reader=module.exports.EAN13Reader,BitArray=module.exports.BitArray,NotFoundException=module.exports.NotFoundException,ChecksumException=module.exports.ChecksumException,FormatException=module.exports.FormatException;"]
 ]);
 const assets=buildClassicalWorkerAssets(),received=[];
 const reviewedData=new Map(["uploadCatalogBrands.json","uploadFoodDrinkCatalog.json","reviewedBrandNameHints.json"].map(name=>["/"+name,readFileSync(new URL("../lib/"+name,import.meta.url))]));
 const server=createServer((req,res)=>{
  received.push([req.method,req.url]);if(req.method!=="GET"){res.writeHead(405).end();return;}
  if(req.url==="/"){res.setHeader("content-type","text/html");res.end('<!doctype html><meta charset=utf-8><title>Local two-reader fixture</title><script type="importmap">{"imports":{"jpeg-js":"/jpeg-decoder.js","@zxing/library":"/zxing-decoder.js"}}</script><script>window.process={env:{}}</script>');return;}
  const ocr=req.url?.match(/^\/penchant-local-label-v1\/([^/]+)$/)?.[1];
  if(actualOcr&&ocrAssets.has(ocr)){res.setHeader("content-type",ocr.endsWith(".gz")?"application/octet-stream":"text/javascript");res.end(readFileSync(new URL("../public/penchant-local-label-v1/"+ocr,import.meta.url)));return;}
  const worker=req.url?.match(/^\/penchant-classical-local-v1\/([a-z-]+\.js)$/)?.[1];
  if(worker&&assets.has(worker)){res.setHeader("content-type","text/javascript");res.setHeader("content-security-policy","default-src 'none'; script-src 'self'; connect-src 'none'");res.end(assets.get(worker));return;}
  if(reviewedData.has(req.url)){res.setHeader("content-type","application/json");res.end(reviewedData.get(req.url));return;}
  if(wrappers.has(req.url)){res.setHeader("content-type","text/javascript");res.end(wrappers.get(req.url));return;}
  const name=req.url?.match(/^\/([A-Za-z]+(?:\.web)?)(?:\.ts)?$/)?.[1],source=name&&sources.get(name);
  if(!source){res.writeHead(404).end();return;}
  res.setHeader("content-type","text/javascript");res.end(source);
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port;
 let browser;
 try{
  browser=process.env.PENCHANT_CLASSICAL_WEBKIT_PATH?await webkit.launch({executablePath:process.env.PENCHANT_CLASSICAL_WEBKIT_PATH,headless:true}):await chromium.launch({executablePath:process.env.PENCHANT_CHROMIUM_PATH||undefined});
  const context=await browser.newContext({serviceWorkers:"block"}),page=await context.newPage();let writes=0,external=0;
  await context.route("**/*",route=>{const req=route.request();if(!req.url().startsWith(origin+"/")){external++;return route.abort();}if(req.method()!=="GET"){writes++;return route.abort();}return route.continue();});
  await page.goto(origin);
  const codes=["0012345678905","4006381333931"];
  const result=await page.evaluate(async({codes,bits,unknownBits,actualOcr})=>{
   const {fixtureClassicalReferenceRaster,fixtureClassicalReferenceIndex}=await import("/syntheticClassicalReferenceFixture.ts");
   const {readBrowserClassicalReferenceWorker}=await import("/browserClassicalReferenceWorker.ts");
   const {inspectPickedWebBarcode}=await import("/browserRetailBarcodeReader.web.ts");
   const {corroborateClassicalProductReview}=await import("/classicalProductCorroboration.ts");
   const index=fixtureClassicalReferenceIndex(),source=fixtureClassicalReferenceRaster("speaker");
   const label=document.createElement("canvas");label.width=label.height=source.width;label.getContext("2d").putImageData(new ImageData(source.rgba,source.width,source.height),0,0);
   const scope={photoRevision:1,accountRevision:2,requestRevision:3};
   const brands=[{key:"fixture-brand",name:"Fixture Audio"}],products=codes.map((code,i)=>({key:"canonical-"+i,brandKey:"fixture-brand",name:i?"Fixture Amplifier":"Fixture Speaker",models:[],category:"electronics",tradeItemCodes:[code]}));
   const bindings=[{referenceProductKey:"fixture-speaker",canonicalProductKey:"canonical-0"},{referenceProductKey:"fixture-amplifier",canonicalProductKey:"canonical-1"}];
   const outputs=[];let workerCreated=0,workerTerminated=0;const NativeWorker=window.Worker;
   window.Worker=class extends NativeWorker{constructor(...args){super(...args);this.isClassical=String(args[0]).includes("penchant-classical-local-v1");if(this.isClassical)workerCreated++;}terminate(){if(this.isClassical)workerTerminated++;return super.terminate();}};
   for(const bit of [...bits,null,[bits[0],unknownBits],...(actualOcr?[{ocr:true,pattern:bits[0],printedMaker:"LL BEAN"},{ocr:true,pattern:bits[0],printedMaker:"BUCK MASON"}]:[])]){
    const withOcr=bit?.ocr===true;
    const canvas=document.createElement("canvas");canvas.width=512;canvas.height=withOcr?640:512;const ctx=canvas.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,512,canvas.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(label,64,0,384,384);
    const paint=(pattern,top,height)=>{const width=pattern.length*4,x0=Math.floor((512-width)/2);ctx.fillStyle="black";for(let i=0;i<pattern.length;i++)if(pattern[i]==="1")ctx.fillRect(x0+i*4,top,4,height);};
    if(Array.isArray(bit)){paint(bit[0],391,51);paint(bit[1],453,51);}
    else if(withOcr){paint(bit.pattern,401,94);ctx.fillStyle="black";ctx.font="bold 60px Arial";ctx.textAlign="center";ctx.fillText(bit.printedMaker,256,595);}
    else if(bit)paint(bit,401,94);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.95));
    const digest=async()=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer()))].join(",");
    const before=await digest(),signal=new AbortController().signal;
    const geometry=await readBrowserClassicalReferenceWorker({explicitlyRequested:true,blob,crop:{left:.125,top:0,width:.75,height:384/canvas.height},requested:scope,current:()=>scope,signal,index});
    const barcode=await inspectPickedWebBarcode({uri:"",file:blob,width:512,height:canvas.height,mimeType:"image/jpeg"},signal);
    let seenPrintedLabel=false,observations=[];
    if(withOcr){
      const {readLocalWebLabel}=await import("/readLocalWebLabel.ts");const result=await readLocalWebLabel(blob,signal);
      if(result.state==="read"){observations=result.labels.map(({text,confidence})=>({text,confidence}));seenPrintedLabel=observations.some(x=>x.text.toUpperCase().replace(/[^A-Z0-9]+/g," ").trim()===bit.printedMaker&&x.confidence>=(bit.printedMaker==="BUCK MASON"?.94:.75));}
    }
    const options={explicitlyRequested:true,catalogScopeComplete:true,geometry,geometryScope:scope,printedScope:scope,current:scope,bindings,brands:bit?.printedMaker==="BUCK MASON"?[{key:"fixture-brand",name:"Buck Mason"}]:brands,products,observations,printedCodes:barcode.printedCodes};
    const reviewed=corroborateClassicalProductReview(options);
    let observedCompleteHint=false;
    if(bit?.printedMaker==="BUCK MASON"){
     const {observedCompleteReviewedMakerSlugs}=await import("/localKnownPrintedBrand.ts");
     observedCompleteHint=observedCompleteReviewedMakerSlugs(observations).includes("name-hint-buck-mason");
    }
    // The competing line is a synthetic independent observation injected into
    // the admission policy; actual geometry and barcode use the original JPEG.
    // This test does not claim OCR measured the additional text on that JPEG.
    const withCompetingMaker=corroborateClassicalProductReview({...options,observations:[{text:"LL BEAN",confidence:.8}]});
    outputs.push({geometry,barcodeCount:barcode.printedCodes.length,reviewed,withCompetingMaker,seenPrintedLabel,observedCompleteHint,originalUnchanged:before===await digest()});
   }
   window.Worker=NativeWorker;
   return {outputs,workerCreated,workerTerminated};
  },{codes,bits:codes.map(strip),unknownBits:strip("9780201379624"),actualOcr});
  assert.equal(result.workerCreated,actualOcr?6:4);assert.equal(result.workerTerminated,actualOcr?6:4);
  assert.deepEqual(result.outputs.map(row=>row.geometry.state),Array(actualOcr?6:4).fill("review-only"));
  assert.ok(result.outputs.every(row=>row.geometry.productKey==="fixture-speaker"&&row.originalUnchanged));
  assert.deepEqual(result.outputs.map(row=>row.barcodeCount),[1,1,0,2,...(actualOcr?[1,1]:[])]);
  assert.deepEqual(result.outputs.map(row=>row.reviewed.state),["corroborated-review","conflict","insufficient-evidence","insufficient-evidence",...(actualOcr?["conflict","corroborated-review"]:[])]);
  if(actualOcr){
   assert.equal(result.outputs.at(-2).seenPrintedLabel,true,"actual OCR must observe the independent competing maker");
   assert.equal(result.outputs.at(-1).seenPrintedLabel,true,"actual OCR must observe the equivalent canonical maker");
   assert.equal(result.outputs.at(-1).observedCompleteHint,true,"recognition must actually cross the complete name-hint confidence threshold");
   assert.equal(result.outputs.at(-1).reviewed.evidence.brand.name,"Buck Mason");
  }
  assert.equal(result.outputs[0].reviewed.evidence.product.key,"canonical-0");
  assert.deepEqual(result.outputs.map(row=>row.withCompetingMaker),Array(actualOcr?6:4).fill({state:"conflict"}));
  assert.doesNotMatch(JSON.stringify(result.outputs.map(row=>row.reviewed)),/0012345678905|4006381333931|https?:|caption/);
  assert.equal(external,0);assert.equal(writes,0);assert.ok(received.some(([,url])=>url==="/jpeg-decoder.js"));assert.ok(received.some(([,url])=>url==="/zxing-decoder.js"));
  assert.ok(received.every(([method,url])=>method==="GET"&&!url.includes("?")));
  console.log(JSON.stringify({localWorker:actualOcr?6:4,localBarcode:actualOcr?6:4,localOCR:actualOcr?2:0,corroborated:actualOcr?2:1,conflicts:actualOcr?2:1,insufficient:2,originalByteDigestsUnchanged:true,externalRequests:external,networkWrites:writes,physicalDeviceTested:false}));
 }finally{await browser?.close();server.close();}
});
