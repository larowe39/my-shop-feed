import { useEffect, useMemo, useState } from "react";
import type { Product } from "./ProductsContext";
import { catalogReadWithDeadline } from "../lib/catalogReadDeadline";
import { PHOTO_POST_CAPTION_ENABLED } from "../lib/photoPostCaption";
import { photoCanBeShared, publicPostShareHref } from "../lib/sharePublicPost";
import type { ProductModeration } from "../lib/moderation";

const origin = process.env.EXPO_PUBLIC_POST_SHARE_ORIGIN;
const backend = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const publicKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
type Outcome = { status: "idle" | "loading" | "missing" | "error" } | { status: "ready"; product: Product };
type Row = Product & { product_moderation: ProductModeration | ProductModeration[] | null };
const columns = "id,title,brand,price,url,category,image_url,user_id,created_at,product_moderation(product_id,status,is_hidden,is_blurred)";

async function loadOlderPublicPhoto(id: string, signal: AbortSignal): Promise<Product | null> {
  if (!publicKey) return null;
  const read = (includeCaption: boolean) => {
    const url = new URL("/rest/v1/products", backend);
    url.searchParams.set("id", "eq." + id);
    url.searchParams.set("select", includeCaption ? columns + ",caption" : columns);
    url.searchParams.set("limit", "1");
    // Same public-read policy as share verification; never reuse the viewer
    // session to classify an older photo as publicly available.
    return fetch(url.href, { signal, credentials: "omit", redirect: "error", cache: "no-store",
      headers: { apikey: publicKey, Authorization: "Bearer " + publicKey } });
  };
  let response = await read(PHOTO_POST_CAPTION_ENABLED);
  if (!signal.aborted && PHOTO_POST_CAPTION_ENABLED && response.status === 400) {
    const problem = await response.json().catch(() => null);
    if (problem?.code === "42703" && /(?:column (?:products\\.)?caption does not exist)/i.test(problem?.message ?? "")) {
      response = await read(false);
    }
  }
  if (response.status === 401 || response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error("Photo lookup did not respond.");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length > 1) throw new Error("Unexpected photo lookup response.");
  if (!rows.length) return null;
  const row = rows[0] as Row;
  if (!row || row.id !== id || typeof row.title !== "string" || typeof row.category !== "string") return null;
  const { product_moderation: relation, ...rest } = row;
  if (Array.isArray(relation) && relation.length !== 1) return null;
  const product = { ...rest, moderation: Array.isArray(relation) ? relation[0] : relation };
  return photoCanBeShared(product, backend) ? product : null;
}

export function useOlderPublicPhoto(id: string | undefined, enabled: boolean, viewerId: string | undefined): Outcome {
  const key = useMemo(() => Symbol(JSON.stringify([id, enabled, viewerId])), [id, enabled, viewerId]);
  const target = enabled && typeof id === "string" && publicPostShareHref(origin, id) ? id : undefined;
  const [settled, setSettled] = useState<{ scope: symbol; result: Outcome } | null>(null);
  useEffect(() => {
    if (!target) return;
    let active = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    void catalogReadWithDeadline(async (signal) => {
      signal.addEventListener("abort", cancel, { once: true });
      try {
        return await loadOlderPublicPhoto(target, controller.signal);
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    }, 8_000).then((product) => {
      if (active) setSettled({ scope: key, result: product ? { status: "ready", product } : { status: "missing" } });
    }).catch(() => {
      if (active) setSettled({ scope: key, result: { status: "error" } });
    });
    return () => { active = false; cancel(); };
  }, [key, target]);
  return target ? settled?.scope === key ? settled.result : { status: "loading" } : { status: "idle" };
}
