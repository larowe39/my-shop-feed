import { catalogMarker, type CatalogMarker } from "./discoveryCatalogCursor.ts";

const fields = "id,title,brand,category,image_url,user_id,created_at,product_moderation(product_id,status,is_blurred,is_hidden)";
/** A photo-only read template; auth and network delivery belong to the caller. */
export function discoveryCatalogPageQuery(size: number, after?: CatalogMarker): URLSearchParams {
  if (!Number.isInteger(size) || size < 1 || size > 200) throw new RangeError("Invalid discovery page size");
  const params = new URLSearchParams({
    select: fields,
    order:"created_at.desc,id.desc",
    created_at:"not.is.null",
    limit:String(size + 1),
  });
  if (after) {
    const marker = catalogMarker({id:after.id,created_at:after.createdAt});
    if (!marker) throw new Error("Invalid discovery catalog boundary");
    const {createdAt,id}=marker;
    // The order and two-column comparison must agree for equal timestamps.
    params.set("or", `(created_at.lt.${createdAt},and(created_at.eq.${createdAt},id.lt.${id}))`);
  }
  return params;
}

export function splitDiscoveryCatalogWindow<Row>(window: readonly Row[], size: number) {
  if (!Number.isInteger(size) || size < 1 || size > 200) throw new RangeError("Invalid discovery page size");
  if (!Array.isArray(window) || window.length > size + 1) throw new Error("Invalid discovery catalog page");
  return { rows: window.slice(0,size), hasMore: window.length > size };
}
