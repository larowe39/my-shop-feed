export const PHOTO_POST_CAPTION_ENABLED = process.env.EXPO_PUBLIC_PHOTO_POST_CAPTIONS === "1";
export const PHOTO_POST_CAPTION_MAX_LENGTH = 280;
export const PHOTO_POST_CAPTION_VISIBILITY = "Anyone who can see this post can read its caption. Leave out personal details.";

export function photoPostCaption(text: string | null | undefined): string | null {
  return text?.replace(/\r\n?/g, "\n").trim() || null;
}
