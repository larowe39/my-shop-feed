import { useCallback, useEffect, useMemo, useState } from "react";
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

async function loadOlderPublicPhotos(ids: string[], signal: AbortSignal): Promise<Product[]> {
  if (!publicKey || !ids.length) return [];
  const read = (includeCaption: boolean) => {
    const url = new URL("/rest/v1/products", backend);
    url.searchParams.set("id", ids.length === 1 ? "eq." + ids[0] : "in.(" + ids.join(",") + ")");
    url.searchParams.set("select", includeCaption ? columns + ",caption" : columns);
    url.searchParams.set("limit", String(ids.length));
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
  if (response.status === 401 || response.status === 403 || response.status === 404) return [];
  if (!response.ok) throw new Error("Photo lookup did not respond.");
  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || rows.length > ids.length) throw new Error("Unexpected photo lookup response.");
  const verified: Product[] = [];
  const seen = new Set<string>();
  for (const row of rows as Row[]) {
    if (!row || !ids.includes(row.id) || seen.has(row.id)) throw new Error("Unexpected photo lookup row.");
    seen.add(row.id);
    if (typeof row.title !== "string" || typeof row.category !== "string") continue;
    const { product_moderation: relation, ...rest } = row;
    if (Array.isArray(relation) && relation.length !== 1) continue;
    const product = { ...rest, moderation: Array.isArray(relation) ? relation[0] : relation };
    if (photoCanBeShared(product, backend)) verified.push(product);
  }
  return verified;
}

const EMPTY: Product[] = [];
type PublicPhotoRead = { status: "idle" | "loading" | "ready" | "error"; products: Product[] };

function usePublicPhotoRead(targetKey: string, viewerId: string | undefined, attempt: number): PublicPhotoRead {
  const key = useMemo(() => Symbol(JSON.stringify([targetKey, viewerId, attempt])), [targetKey, viewerId, attempt]);
  const [settled, setSettled] = useState<{ scope: symbol; result: PublicPhotoRead } | null>(null);
  useEffect(() => {
    if (!targetKey) return;
    let active = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    void catalogReadWithDeadline(async (signal) => {
      signal.addEventListener("abort", cancel, { once: true });
      try {
        const ids = targetKey.split(",");
        const pageSize = 24;
        const maxBatchCount = 24;
        if (ids.length > pageSize * maxBatchCount) throw new Error("Public photo read exceeds its batch budget.");
        const products: Product[] = [];
        for (let start = 0; start < ids.length; start += pageSize) {
          if (controller.signal.aborted) throw new Error("Public photo read cancelled.");
          products.push(...await loadOlderPublicPhotos(ids.slice(start, start + pageSize), controller.signal));
        }
        return products;
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    }, 8_000).then((products) => {
      if (active) setSettled({ scope: key, result: { status: "ready", products } });
    }).catch(() => {
      if (active) setSettled({ scope: key, result: { status: "error", products: EMPTY } });
    });
    return () => { active = false; cancel(); };
  }, [key, targetKey]);
  return targetKey ? settled?.scope === key ? settled.result : { status: "loading", products: EMPTY }
    : { status: "idle", products: EMPTY };
}

export function useOlderPublicPhoto(id: string | undefined, enabled: boolean, viewerId: string | undefined): Outcome {
  const target = enabled && typeof id === "string" && publicPostShareHref(origin, id) ? id : "";
  const result = usePublicPhotoRead(target, viewerId, 0);
  if (result.status !== "ready") return { status: result.status };
  return result.products[0] ? { status: "ready", product: result.products[0] } : { status: "missing" };
}

export function useOlderSavedPublicPhotos(ids: readonly string[], enabled: boolean, viewerId: string | undefined) {
  const targetKey = useMemo(() => !enabled || !viewerId ? "" : [...new Set(ids
    .filter((id) => publicPostShareHref(origin, id) !== null))].sort().join(","), [enabled, ids, viewerId]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(async () => { setAttempt((previous) => previous + 1); }, []);
  return { ...usePublicPhotoRead(targetKey, viewerId, attempt), retry };
}

export function useRecoveredCreatorCredit(creatorId: string | undefined, viewerId: string | undefined) {
  const key = useMemo(() => Symbol(JSON.stringify([creatorId, viewerId])), [creatorId, viewerId]);
  const [credit, setCredit] = useState<{ scope: symbol; name: string } | null>(null);
  useEffect(() => {
    if (!creatorId || !publicKey || !publicPostShareHref(origin, creatorId)) return;
    let current = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    void catalogReadWithDeadline(async (signal) => {
      signal.addEventListener("abort", cancel, { once: true });
      try {
        const url = new URL("/rest/v1/user_profiles", backend);
        url.searchParams.set("user_id", "eq." + creatorId);
        url.searchParams.set("select", "user_id,display_name");
        url.searchParams.set("limit", "1");
        const reply = await fetch(url.href, { signal: controller.signal, credentials: "omit",
          redirect: "error", cache: "no-store",
          headers: { apikey: publicKey, Authorization: "Bearer " + publicKey } });
        if (!reply.ok) return;
        const rows: unknown = await reply.json();
        if (current && Array.isArray(rows) && rows.length === 1 && rows[0]?.user_id === creatorId &&
          typeof rows[0]?.display_name === "string" && rows[0].display_name.trim()) {
          setCredit({ scope: key, name: rows[0].display_name.trim() });
        }
      } finally {
        signal.removeEventListener("abort", cancel);
      }
    }, 5_000).catch(() => {
      // Creator credit is optional. A public profile outage must not hide the
      // recovered photo, creator navigation, or its optional source link.
    });
    return () => { current = false; cancel(); };
  }, [creatorId, key]);
  return credit?.scope === key ? credit.name : undefined;
}
