import { useEffect, useMemo, useState } from "react";
import type { Product } from "./ProductsContext";
import { catalogReadWithDeadline } from "../lib/catalogReadDeadline";
import { listingMediaPolicy } from "../lib/listingMediaPolicy";
import type { ProductModeration } from "../lib/moderation";
import { supabase } from "../lib/supabase";

const idPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Outcome={ status:"idle"|"loading"|"missing"|"error" } | { status:"ready"; product:Product };
type Row=Product & { product_moderation:ProductModeration | ProductModeration[] | null };
const fields="id,title,brand,price,url,category,image_url,user_id,created_at,product_moderation(product_id,status,is_hidden,is_blurred)";
export const PAGED_DISCOVERY_WALL =
  process.env.EXPO_PUBLIC_PENCHANT_PAGED_DISCOVER === "1" &&
  process.env.EXPO_PUBLIC_PENCHANT_PAGED_PHOTO_WALL === "1";

/** The older photo came from signed-in discovery, rather than a guest share.
 * Recheck the exact listing through the authorized viewer's existing RLS.
 * Do not repurpose the guest share verifier or permit a signed-out fallback. */
export function usePagedDiscoveryPhoto(id:string|undefined, viewerId:string|undefined, enabled:boolean, retry:number):Outcome {
  const target=enabled && viewerId && id && idPattern.test(id) ? id : "";
  const key=useMemo(()=>Symbol("paged-photo"),[target,viewerId,retry]);
  const [done,setDone]=useState<{key:symbol; result:Outcome}|null>(null);
  useEffect(()=>{
    if (!target || !viewerId) return;
    let live=true;
    const controller=new AbortController();
    void catalogReadWithDeadline(async (signal):Promise<Outcome>=>{
      const cancel=()=>controller.abort();
      signal.addEventListener("abort",cancel,{once:true});
      try {
        const { data, error }=await supabase.auth.getSession();
        if (error || data.session?.user.id!==viewerId || controller.signal.aborted) return {status:"missing"};
        const read=await supabase.from("products").select(fields).eq("id",target).limit(1).abortSignal(controller.signal);
        if(read.error) throw read.error;
        const fresh=await supabase.auth.getSession();
        if(fresh.error || fresh.data.session?.user.id!==viewerId || controller.signal.aborted) return {status:"missing"};
        const row=read.data?.[0] as Row|undefined;
        if (!row || row.id!==target || typeof row.title!=="string" || typeof row.category!=="string" ||
          typeof row.image_url!=="string" || !row.image_url.trim()) return {status:"missing"};
        const {product_moderation:rel,...rest}=row;
        if(Array.isArray(rel) && rel.length>1) return {status:"missing"};
        const moderation=Array.isArray(rel)?rel[0]??null:rel;
        if(listingMediaPolicy(moderation)!=="visible" || (moderation?.status && moderation.status!=="approved")) return {status:"missing"};
        return {status:"ready",product:{...rest,moderation}};
      } finally {signal.removeEventListener("abort",cancel);}
    },8_000).then(result=>{if(live)setDone({key,result});}).catch(()=>{if(live)setDone({key,result:{status:"error"}});});
    return ()=>{live=false;controller.abort();};
  },[target,viewerId,key]);
  return !target ? {status:"idle"} : done?.key===key ? done.result : {status:"loading"};
}
