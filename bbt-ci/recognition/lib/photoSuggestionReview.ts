import { PHOTO_POST_CAPTION_MAX_LENGTH } from "./photoPostCaption.ts";

export type PhotoSuggestion = { caption?: string; brand?: string; model?: string; category?: string };
export type ReviewField = "caption" | "brand" | "product" | "category";
export type ReviewScope = Readonly<{ photoRevision: number; accountRevision: number; requestRevision: number }>;
export type VerifiedProduct = Readonly<{ key: string; brandKey: string; category: string; matchedModel: string }>;
export type ReviewDraft = Readonly<{
  caption: string;
  brand: string;
  brandKey?: string;
  productKey?: string;
  category?: string;
  userEdited: readonly ReviewField[];
}>;
export type ReviewChange = Pick<PhotoSuggestion, "caption" | "brand" | "category"> &
  { productKey?: string; brandKey?: string };

function boundedText(value: unknown, limit: number): string | undefined {
  if (typeof value !== "string" || value.length > 2 * limit) return undefined;
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text.length > limit || /(?:https?:\/\/|www\.)/i.test(text)) return undefined;
  return text;
}

// Provider output is suggestions, never a trusted catalog key or link.
export function readPhotoSuggestion(value: unknown, categoryIds: readonly string[]): PhotoSuggestion {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const fields = value as Record<string, unknown>;
  const caption = boundedText(fields.caption, PHOTO_POST_CAPTION_MAX_LENGTH);
  const brand = boundedText(fields.brand, 80);
  const model = brand ? boundedText(fields.model, 80) : undefined;
  const category = typeof fields.category === "string" && categoryIds.includes(fields.category) ? fields.category : undefined;
  return { ...(caption && { caption }), ...(brand && { brand }), ...(model && { model }), ...(category && { category }) };
}

export function isCurrentPhotoReview(request: ReviewScope, current: ReviewScope): boolean {
  return request.photoRevision === current.photoRevision &&
    request.accountRevision === current.accountRevision &&
    request.requestRevision === current.requestRevision;
}

// Call only after a person explicitly applies the reviewed suggestions. A
// write-once manual edit marker preserves intentionally cleared fields, too.
export function applyReviewedPhotoSuggestions({
  suggestion, requested, current, draft, accepted, verifiedBrand, verifiedProduct,
}: {
  suggestion: PhotoSuggestion;
  requested: ReviewScope;
  current: ReviewScope;
  draft: ReviewDraft;
  accepted: readonly ReviewField[];
  verifiedBrand?: Readonly<{ key: string; name: string; matchedBrand: string }>;
  verifiedProduct?: VerifiedProduct;
}): ReviewChange {
  if (!isCurrentPhotoReview(requested, current)) return {};
  const permits = (field: ReviewField) => accepted.includes(field) && !draft.userEdited.includes(field);
  const change: ReviewChange = {};
  if (permits("caption") && !draft.caption.trim() && suggestion.caption) change.caption = suggestion.caption;
  if (permits("brand") && !draft.brand.trim() && suggestion.brand) {
    const match = verifiedBrand?.matchedBrand === suggestion.brand ? verifiedBrand : undefined;
    change.brand = match?.name ?? suggestion.brand;
    if (match) change.brandKey = match.key;
  }
  const brandKey = draft.brandKey ?? change.brandKey;
  if (permits("product") && !draft.productKey && suggestion.model && verifiedProduct &&
    brandKey && verifiedProduct.brandKey === brandKey && verifiedProduct.matchedModel === suggestion.model &&
    (!draft.category || draft.category === verifiedProduct.category) &&
    (draft.category === verifiedProduct.category || permits("category"))) {
    change.productKey = verifiedProduct.key;
    if (!draft.category) change.category = verifiedProduct.category;
  } else if (permits("category") && !draft.category && !draft.productKey && suggestion.category) {
    change.category = suggestion.category;
  }
  return change;
}
