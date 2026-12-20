// A proposed caption is only a readable catalog label. Never infer price,
// ownership, quality, location, or anything else from the image.
const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/gu, " ").trim();
export function photoCatalogCaption(brand: string, product: string): string | null {
  const name = clean(product);
  const maker = clean(brand);
  if (name.length < 2 || !maker) return null;
  const modelKey = name.toLowerCase();
  const brandKey = maker.toLowerCase();
  const label = modelKey === brandKey || modelKey.startsWith(brandKey + " ") ? name : `${maker} ${name}`;
  // A very long description is not suitable as a draft caption. Leave the
  // user's field blank rather than shortening a model name into another SKU.
  return label.length <= 96 ? label : null;
}

export type PhotoCaptionDraft = { text: string; suggested?: string };

export function applyPhotoCaptionLabel(current: PhotoCaptionDraft, proposed: string): PhotoCaptionDraft {
  return current.text ? current : { text: proposed, suggested: proposed };
}

export function undoPhotoCaptionLabel(current: PhotoCaptionDraft, proposed: string): PhotoCaptionDraft {
  return current.text === proposed && current.suggested === proposed ? { text: "" } : current;
}
