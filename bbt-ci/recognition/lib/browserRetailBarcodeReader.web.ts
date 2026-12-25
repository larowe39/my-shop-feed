import {encodeLocalCanvas,decodeBrowserLabelBitmap,type BrowserLabelBitmap} from "./browserLabelBitmap";
import {inspectWebLabelHeader} from "./readLocalWebLabel";
import {scanPreparedRetailJpeg} from "./localRetailBarcodeJpeg";
import {MAX_BARCODE_SOURCE_BYTES,MAX_BARCODE_SOURCE_PIXELS,isBarcodeSourceTooLarge,type LocalRetailBarcodeRead} from "./barcodePhotoSourceSize";
import {localWebBarcodeSource,type WebRetailBarcodePhoto} from "./webRetailBarcodePolicy";

const SAMPLE_SIDE=1280;
const MAX_SAMPLE_BYTES=3*1024*1024;
const empty=():LocalRetailBarcodeRead=>({printedCodes:[]});

// Called only from an explicit scan button. Read picked local bytes, not a
// served URL. A temporary canvas is never attached to the page or published.
export async function inspectPickedWebBarcode(photo:WebRetailBarcodePhoto, signal:AbortSignal):Promise<LocalRetailBarcodeRead>{
 if(signal.aborted)return empty();
 if(!localWebBarcodeSource(photo,typeof location==="undefined"?undefined:location.origin))return {...empty(),failure:"unsupported"};
 if(isBarcodeSourceTooLarge(photo))return {...empty(),sourceTooLarge:true};
 let bitmap:BrowserLabelBitmap|null=null;
 let canvas:HTMLCanvasElement|undefined;
 try{
  let blob:Blob;
  if(typeof Blob!=="undefined"&&photo.file instanceof Blob)blob=photo.file;
  else{
   // Guard data URL allocation even when picker metadata is absent.
   if(photo.uri.startsWith("data:")&&photo.uri.length>MAX_BARCODE_SOURCE_BYTES*1.38)return {...empty(),sourceTooLarge:true};
   const response=await fetch(photo.uri,{signal,redirect:"error"});
   if(!response.ok)return {...empty(),failure:"unavailable"};
   blob=await response.blob();
  }
  if(signal.aborted)return empty();
  if(blob.size>MAX_BARCODE_SOURCE_BYTES)return {...empty(),sourceTooLarge:true};
  if(blob.size<24||!["image/jpeg","image/png"].includes(blob.type))return {...empty(),failure:"unsupported"};
  const head=new Uint8Array(await blob.slice(0,65536).arrayBuffer());
  const size=inspectWebLabelHeader(head,blob.type,{maxSide:8192,maxPixels:MAX_BARCODE_SOURCE_PIXELS});
  if(signal.aborted)return empty();
  if(!size)return {...empty(),failure:"unsupported"};
  bitmap=await decodeBrowserLabelBitmap(blob,signal,true);
  if(signal.aborted)return empty();
  if(!bitmap||!((bitmap.width===size.width&&bitmap.height===size.height)||
    (bitmap.width===size.height&&bitmap.height===size.width)))return {...empty(),failure:"unavailable"};
  const scale=Math.min(1,SAMPLE_SIDE/Math.max(bitmap.width,bitmap.height));
  canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext("2d");
  if(!ctx)return {...empty(),failure:"unavailable"};
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(bitmap.source,0,0,canvas.width,canvas.height);
  const sample=await encodeLocalCanvas(canvas,signal,"image/jpeg",0.92);
  if(signal.aborted)return empty();
  if(!sample||sample.type!=="image/jpeg"||sample.size<4||sample.size>MAX_SAMPLE_BYTES)return {...empty(),failure:"unavailable"};
  const bytes=new Uint8Array(await sample.arrayBuffer());
  if(signal.aborted)return empty();
  return await scanPreparedRetailJpeg(bytes,signal);
 }catch{return signal.aborted?empty():{...empty(),failure:"unavailable"};}
 finally{bitmap?.release();if(canvas)canvas.width=canvas.height=1;}
}
