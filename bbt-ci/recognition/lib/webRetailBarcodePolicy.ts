import {isStagingPhotoUpload} from "./stagingHeicUpload.ts";
import type {BarcodeSourceSize} from "./barcodePhotoSourceSize.ts";

export type WebRetailBarcodePhoto = BarcodeSourceSize & {uri:string;file?:Blob;fileName?:string|null;mimeType?:string|null};

// Only the designated Staging endpoint or the isolated browser rehearsal
// may offer this opt-in. A release flag cannot silently turn it on elsewhere.
export function webRetailBarcodeEnabled(flag?:string,backend?:string,anonKey?:string) {
  return flag==="1" && (isStagingPhotoUpload(backend) ||
    (anonKey==="offline-test-only" && /^http:\/\/127\.0\.0\.1:\d+$/.test(backend??"")));
}
export function localWebBarcodeSource(photo:WebRetailBarcodePhoto,origin?:string) {
  if(!photo || typeof photo.uri!=="string")return false;
  if(typeof Blob!=="undefined"&&photo.file instanceof Blob)return true;
  if(/^data:image\/(?:jpeg|png);base64,/i.test(photo.uri))return true;
  if(!photo.uri.startsWith("blob:")||!origin)return false;
  try{return new URL(photo.uri).origin===origin;}catch{return false;}
}
