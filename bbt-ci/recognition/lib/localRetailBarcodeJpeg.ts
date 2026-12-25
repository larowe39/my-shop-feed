import type { LocalRetailBarcodeRead } from "./barcodePhotoSourceSize.ts";
import { catalogTradeItemForms } from "./catalogTradeItemCode.ts";

const MAX_PREPARED_JPEG_BYTES = 3 * 1024 * 1024;
const MAX_PIXELS = 2_000_000;
// Both platform adapters already prepare a sample at most 1280px wide/high.
const MAX_SAMPLE_SIDE = 1280;
const MAX_SWEEP_ROWS = 96;
const MAX_SWEEP_MILLISECONDS = 2500;
export function barcodeSweepRows(height:number):number[] {
  if(!Number.isSafeInteger(height)||height<1||height>MAX_SAMPLE_SIDE)return [];
  const centerCount=Math.min(height,MAX_SWEEP_ROWS,Math.max(8,Math.ceil(height/12)));
  const result=new Set<number>();
  for(let i=0;i<centerCount;i++){
    const center=Math.floor((i+.5)*height/centerCount);
    result.add(Math.max(0,center-1));result.add(Math.min(height-1,center+1));
  }
  return [...result].sort((a,b)=>a-b);
}

export async function scanPreparedRetailJpeg(
  bytes: Uint8Array, signal?: AbortSignal,
): Promise<LocalRetailBarcodeRead> {
  const empty = { printedCodes: [] };
  if (signal?.aborted) return empty;
  if (bytes.length < 4 || bytes.length > MAX_PREPARED_JPEG_BYTES ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return {...empty, failure:"unsupported"};
  try {
    const [jpeg, zxing] = await Promise.all([import("jpeg-js"), import("@zxing/library")]);
    if (signal?.aborted) return empty;
    const decoded = jpeg.decode(bytes, {
      useTArray: true, formatAsRGBA: true, tolerantDecoding: false,
      maxResolutionInMP: 2, maxMemoryUsageInMB: 48,
    });
    const { width, height, data } = decoded;
    if (signal?.aborted) return empty;
    if (width <= 0 || height <= 0 || width * height > MAX_PIXELS || Math.max(width,height)>MAX_SAMPLE_SIDE || data.length !== width * height * 4) return {...empty, failure:"unavailable"};

    const luminance = new Uint8ClampedArray(width * height);
    for (let i = 0; i < luminance.length; i++) {
      const offset = i * 4;
      luminance[i] = (306 * data[offset] + 601 * data[offset + 1] + 117 * data[offset + 2]) >> 10;
    }
    const codes = new Set<string>();
    // The full-frame decoder returns just its first symbol. A sparse bounded
    // row sweep is a separate ambiguity check, including near-image edges.
    // A work-budget interruption must not return a misleading single match.
    const stopAt = Date.now() + MAX_SWEEP_MILLISECONDS;
    let exhausted = false;
    const stop = () => {
      if (signal?.aborted || codes.size >= 2) return true;
      if (Date.now() >= stopAt) { exhausted = true; return true; }
      return false;
    };
    const expectedMiss = (error:unknown) =>
      error instanceof zxing.NotFoundException || error instanceof zxing.ChecksumException || error instanceof zxing.FormatException;
    const addCode = (code:string) => { if (catalogTradeItemForms(code).length) codes.add(code); };
    const unconfirmed=new Set<string>();
    const sweep = (image:InstanceType<typeof zxing.RGBLuminanceSource>, columns:number, rows:number) => {
      if(columns < 95 || rows < 1) return;
      const bitmap=new zxing.BinaryBitmap(new zxing.HybridBinarizer(image));
      const reader=new zxing.EAN13Reader();
      let row=new zxing.BitArray(columns);
      const evidence=new Map<string,number>();
      const propose=(code:string,y:number)=>{
        if(!catalogTradeItemForms(code).length || codes.has(code))return;
        const earlier=evidence.get(code);
        if(earlier!==undefined&&earlier!==y){codes.add(code);unconfirmed.delete(code);}
        else {evidence.set(code,y);unconfirmed.add(code);}
      };
      for(const y of barcodeSweepRows(rows)){
        if(stop())return;
        try { row=bitmap.getBlackRow(y,row); } catch(error) { if(expectedMiss(error))continue;throw error; }
        for(let turn=0;turn<2;turn++){
          if(stop())return;
          if(turn===1)row.reverse();
          try{
            const result=reader.decodeRow(y,row);
            propose(result.getText(),y);
            if(stop())return;
            // If two upright symbols share one row, reversing alone won't
            // find the second. Scan a suffix starting at the actual white
            // run after the decoded guard, with its existing quiet zone.
            // Never fill, pad, crop into, or synthesize measured bars.
            const point=result.getResultPoints()?.[1]?.getX();
            if(typeof point!=="number"||!Number.isFinite(point))continue;
            const lastBar=row.getNextSet(Math.max(0,Math.floor(point)));
            const start=row.getNextUnset(lastBar);
            if(start<0 || start>=columns || columns-start<95)continue;
            const tail=new zxing.BitArray(columns-start);
            for(let bit=0;bit<columns-start;bit++)if(row.get(start+bit))tail.set(bit);
            try{propose(reader.decodeRow(y,tail).getText(),y);}catch(error){if(!expectedMiss(error))throw error;}
          }catch(error){if(!expectedMiss(error))throw error;}
        }
      }
    };
    const collect = (plane: Uint8ClampedArray, columns: number, rows: number) => {
      const image = new zxing.RGBLuminanceSource(plane, columns, rows);
      const bandWidth = Math.ceil(columns * 0.58);
      const bandHeight = Math.ceil(rows * 0.58);
      // A one-dimensional decoder returns the first readable symbol. Check
      // four bounded overlapping regions too, so two retail labels don't
      // quietly become a single product suggestion.
      const regions = [
        [0, 0, columns, rows], [0, 0, bandWidth, rows], [columns - bandWidth, 0, bandWidth, rows],
        [0, 0, columns, bandHeight], [0, rows - bandHeight, columns, bandHeight],
      ];
      for (const [left, top, w, h] of regions) {
        if (stop()) return;
        if (w < 95 || h < 8) continue;
        try {
          const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(image.crop(left, top, w, h)));
          // UPC-A uses the zero-prefixed EAN-13 representation. Avoid the
          // generic dispatcher, which can log failures and accept other codes.
          const code = new zxing.EAN13Reader().decode(bitmap).getText();
          addCode(code);
        } catch (error) {
          if (!expectedMiss(error)) throw error;
        }
      }
      if(!stop())sweep(image,columns,rows);
    };
    collect(luminance, width, height);
    if (!stop()) {
      // One bounded quarter-turn also handles vertical printed labels, even
      // when a different horizontal barcode was already found in this photo.
      const quarterTurn = new Uint8ClampedArray(luminance.length);
      for (let row = 0; row < height; row++) {
        for (let col = 0; col < width; col++) quarterTurn[col * height + (height - 1 - row)] = luminance[row * width + col];
      }
      collect(quarterTurn, height, width);
    }
    stop();
    // One added scan row alone is not enough to propose an exact product.
    // If it suggested an unresolved alternate, don't silently return one code.
    const unresolved=codes.size<2&&[...unconfirmed].some(code=>!codes.has(code));
    return signal?.aborted ? empty : exhausted||unresolved ? {...empty,failure:"unavailable"} : { printedCodes: [...codes] };
  } catch {
    return signal?.aborted ? empty : {...empty, failure:"unavailable"};
  }
}
