import { PHOTO_POST_CAPTION_MAX_LENGTH, photoPostCaption } from "./photoPostCaption.ts";
import { resolveStoreLink } from "./storeLink.ts";
import { displayListingPrice } from "./listingPrice.ts";

export const UNASSIGNED_PHOTO_CATEGORY = "uncategorized";

type Draft = {
  hasPhoto: boolean;
  title: string;
  caption?: string;
  brand: string;
  selectedCategory: string;
  customCategory: string;
  price: string;
  url: string;
};

type Fields = Pick<Draft, "title" | "brand" | "price" | "url" | "caption"> & { category: string };

export function ownsListing(ownerId: string | null | undefined, viewerId: string | null | undefined): boolean {
  return Boolean(ownerId && viewerId && ownerId === viewerId);
}

function normalizeListingFields(draft: Fields) {
  const errors: Record<string, string> = {};
  const title = draft.title.trim();
  const caption = photoPostCaption(draft.caption);
  const brand = draft.brand.trim();
  const category = draft.category.trim().toLowerCase();
  const priceInput = draft.price.trim();
  const urlInput = draft.url.trim();
  const parsed = urlInput ? resolveStoreLink(urlInput) : null;
  const validPrice = !priceInput || /^\$?\s*(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(priceInput);
  if (!title) errors.title = "Post title is required.";
  else if (title.length < 2) errors.title = "Title must be at least 2 characters long.";
  if (caption && caption.length > PHOTO_POST_CAPTION_MAX_LENGTH) errors.caption = "Use 280 characters or fewer for your caption.";
  if (!category) errors.category = "Please choose or specify a category.";
  if (!validPrice) errors.price = "Enter a price like 29.99, or leave it blank.";
  if (urlInput && (!parsed || !parsed.hostname.includes("."))) {
    errors.url = "Enter an HTTP(S) store link, like brand.com/product.";
  }
  return {
    errors,
    listing: {
      title,
      ...(draft.caption !== undefined ? { caption } : {}),
      brand,
      category,
      price: priceInput ? priceInput.replace(/[$,\s]/g, "") : null,
      url: parsed?.toString() ?? null,
    },
  };
}

export function prepareListingFields(draft: Fields) {
  const checked = normalizeListingFields(draft);
  return Object.keys(checked.errors).length ? { errors: checked.errors, listing: null } : checked;
}

export function prepareListingEdit(original: Fields, edited: Fields, {
  photoCaptionPrimary = false, photoCategoryOptional = false,
} = {}) {
  const normalize = (fields: Fields) => normalizeListingFields(photoCategoryOptional && !fields.category.trim()
    ? { ...fields, category: UNASSIGNED_PHOTO_CATEGORY } : fields);
  const before = normalize(original);
  const after = normalize(edited);
  const fields = ["title", "brand", "price", "category", "url", "caption"] as const;
  const changed = fields.filter((field) => (original[field] ?? "").trim() !== (edited[field] ?? "").trim());
  const errors = Object.fromEntries(changed.flatMap((field) =>
    after.errors[field] ? [[field, after.errors[field]]] : []));
  if (photoCaptionPrimary && changed.includes("title")) {
    const caption = after.listing.title;
    if (!caption) errors.title = "Add a caption for your photo.";
    else if (caption.length < 2) errors.title = "Use at least 2 characters for your caption.";
    else if (caption.length > PHOTO_POST_CAPTION_MAX_LENGTH) errors.title = "Use 280 characters or fewer for your caption.";
  }
  if (Object.keys(errors).length) return { errors, patch: null };

  const sameValue = (field: typeof fields[number]) => {
    if (field !== "price") return before.listing[field] === after.listing[field];
    // The rendered dollar amounts compare digits exactly. Never use a
    // floating point conversion that could erase a real change in price.
    return displayListingPrice(before.listing.price) === displayListingPrice(after.listing.price);
  };
  const patch = Object.fromEntries(changed
    .filter((field) => before.errors[field] || !sameValue(field))
    .map((field) => [field, after.listing[field]])) as Partial<typeof after.listing>;
  return { errors, patch };
}

export function prepareListingDraft(draft: Draft) {
  const checked = prepareListingFields({
    title: draft.title, brand: draft.brand, price: draft.price, url: draft.url,
    ...(draft.caption?.trim() ? { caption: draft.caption } : {}),
    category: draft.selectedCategory === "other" ? draft.customCategory : draft.selectedCategory,
  });
  if (!draft.hasPhoto) {
    return { errors: { image: "Choose or take a photo first.", ...checked.errors }, listing: null };
  }
  return checked;
}

type Photo = { uri: string; fileName?: string | null; mimeType?: string | null };
const FORMATS = {
  "image/jpeg": ["jpg", "image/jpeg"],
  "image/jpg": ["jpg", "image/jpeg"],
  "image/png": ["png", "image/png"],
  "image/webp": ["webp", "image/webp"],
  "image/heic": ["heic", "image/heic"],
  "image/heif": ["heif", "image/heif"],
} as const;
const EXTENSIONS: Record<string, keyof typeof FORMATS> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

export function getListingPhotoFormat(photo: Photo, responseType?: string | null) {
  const dataType = /^data:([^;,]+)/i.exec(photo.uri)?.[1];
  const mime = [dataType, photo.mimeType, responseType]
    .map((type) => type?.split(";")[0].trim().toLowerCase())
    .find((type) => type && type !== "application/octet-stream");
  const filename = photo.fileName || photo.uri.split(/[?#]/, 1)[0];
  const suffix = /\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase();
  const type = mime ?? (suffix ? EXTENSIONS[suffix] : "image/jpeg");
  if (!type || !Object.prototype.hasOwnProperty.call(FORMATS, type)) return null;
  const [extension, contentType] = FORMATS[type as keyof typeof FORMATS];
  return { extension, contentType };
}

export function listingInsertWasRejected(error: unknown): boolean {
  // Explicit PostgreSQL data, constraint and privilege errors mean the
  // insert did not commit. Transport errors do not tell us the outcome.
  if (!error || typeof error !== "object" || !("code" in error)) return false;
  return typeof error.code === "string" && /^(22|23|42)[A-Z0-9]{3}$/.test(error.code);
}


// Only a confirmed rejection from the known optional product-link
// constraints is safe to describe as a stale tag. Never display DB text.
export function listingInsertLostCatalogTag(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, constraint, message } = error as { code?: unknown; constraint?: unknown; message?: unknown };
  if (code !== "23503") return false;
  const names = ["products_catalog_product_id_fkey", "products_catalog_variant_id_fkey"];
  if (typeof constraint === "string") return names.includes(constraint);
  return typeof message === "string" && names.some((name) =>
    message.startsWith('insert or update on table "products" violates foreign key constraint "' + name + '"'));
}

export function listingPhotoPermissionRecovery(source: "camera" | "library", canAskAgain: boolean, hasPhoto: boolean) {
  const permission = source === "camera" ? "Camera" : "Photo library";
  const nextStep = canAskAgain ? "You can try again." : "To enable access, open this app’s settings.";
  const fallback = hasPhoto ? " Your current photo was kept." : source === "camera"
    ? " You can also use the photo library." : " You can also use the camera.";
  return { text: permission + " access wasn’t granted. " + nextStep + fallback, offerSettings: !canAskAgain };
}
