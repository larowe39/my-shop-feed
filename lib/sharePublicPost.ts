const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,100}\.(?:png|jpe?g|webp|heic|heif)$/i;
type Moderate = { status?: string | null; is_hidden?: boolean | null; is_blurred?: boolean | null };
export type PublicPostShareRow = {
  id: string;
  user_id?: string | null;
  image_url?: string | null;
  moderation?: Moderate | null;
};

export function publicPostShareHref(config: string | undefined, id: string): string | null {
  if (!config || !UUID.test(id)) return null;
  try {
    const origin = new URL(config);
    const host = origin.hostname;
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.port ||
      origin.pathname !== "/" || origin.search || origin.hash ||
      !host.includes(".") || /^[0-9.]+$/.test(host) || /\.(?:local|localhost)$/.test(host)) return null;
    return new URL("/" + id.toLowerCase(), origin).href;
  } catch {
    return null;
  }
}

export function photoCanBeShared(row: PublicPostShareRow, backend: string): boolean {
  const { id, user_id: owner, image_url: image, moderation } = row;
  if (!UUID.test(id) || !owner || !UUID.test(owner) || !image ||
    moderation?.status !== "approved" || moderation.is_hidden !== false || moderation.is_blurred !== false) return false;
  try {
    const source = new URL(backend);
    const publicPrefix = "/storage/v1/object/public/product-images/";
    if (image.includes("://")) {
      const actual = new URL(image);
      if (actual.origin !== source.origin || !actual.pathname.startsWith(publicPrefix) ||
        actual.username || actual.password || actual.search || actual.hash) return false;
      return publicStoragePath(actual.pathname.slice(publicPrefix.length), owner);
    }
    return publicStoragePath(image, owner);
  } catch {
    return false;
  }
}

function publicStoragePath(path: string, owner: string): boolean {
  const [folder, name, ...rest] = path.split("/");
  return folder === owner && !!name && rest.length === 0 && IMAGE_NAME.test(name);
}

export async function verifyGuestPostShare(
  backend: string, publicKey: string, id: string, fetcher: typeof fetch = fetch, signal?: AbortSignal,
): Promise<boolean> {
  if (!UUID.test(id) || !publicKey) return false;
  try {
    const url = new URL("/rest/v1/products", backend);
    url.searchParams.set("id", "eq." + id);
    url.searchParams.set("select", "id,user_id,image_url,product_moderation(status,is_hidden,is_blurred)");
    url.searchParams.set("limit", "1");
    const response = await fetcher(url.href, {
      headers: { apikey: publicKey, Authorization: "Bearer " + publicKey }, credentials: "omit", redirect: "error", cache: "no-store",
      signal,
    });
    if (!response.ok) return false;
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.id !== id) return false;
    const row = rows[0];
    const relation = row.product_moderation;
    if (Array.isArray(relation) && relation.length !== 1) return false;
    return photoCanBeShared({ ...row, moderation: Array.isArray(relation) ? relation[0] : relation }, backend);
  } catch {
    return false;
  }
}

type GuestShareResult = "ready" | "not_public" | "timed_out" | "cancelled";

/** An unfinished read cannot reveal a guest link or trap the viewer in checking. */
export function startGuestPostShareCheck(
  backend: string, publicKey: string, id: string,
  { fetcher = fetch, timeoutMs = 8000 }: { fetcher?: typeof fetch; timeoutMs?: number } = {},
) {
  const controller = new AbortController();
  let complete: (result: GuestShareResult) => void = () => {};
  const result = new Promise<GuestShareResult>((resolve) => { complete = resolve; });
  let settled = false;
  const finish = (verdict: GuestShareResult) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    complete(verdict);
  };
  const timer = setTimeout(() => {
    finish("timed_out");
    controller.abort();
  }, timeoutMs);
  void verifyGuestPostShare(backend, publicKey, id, fetcher, controller.signal)
    .then((verified) => finish(verified ? "ready" : "not_public"));
  return {
    result,
    cancel: () => {
      finish("cancelled");
      controller.abort();
    },
  };
}
