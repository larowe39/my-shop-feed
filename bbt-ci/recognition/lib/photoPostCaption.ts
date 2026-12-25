import { listingMediaPolicy, type ListingModerationFields } from "./listingMediaPolicy.ts";
import { isPrivateStagingListingPhoto } from "./stagingListingPhotos.ts";

export const PHOTO_POST_CAPTION_ENABLED = process.env.EXPO_PUBLIC_PHOTO_POST_CAPTIONS === "1";
export const PHOTO_POST_CAPTION_MAX_LENGTH = 280;
export const PHOTO_POST_CAPTION_VISIBILITY = "Anyone who can see this post can read its caption. Leave out personal details.";

export function photoPostCaption(text: string | null | undefined): string | null {
  return text?.replace(/\r\n?/g, "\n").trim() || null;
}

type PhotoStory = {
  caption?: string | null;
  image_url?: string | null;
  moderation?: ListingModerationFields;
};

/** Only use in public photo surfaces. Owners can still edit their own caption. */
export function publicPhotoPostCaption(post: PhotoStory): string | null {
  return post.image_url?.trim() && post.moderation?.status === "approved" &&
    listingMediaPolicy(post.moderation) === "visible" && !isPrivateStagingListingPhoto(post.image_url)
    ? photoPostCaption(post.caption) : null;
}

/** Reviewed private story is never public metadata. The exact current
 * signed-in gateway image must have decoded before the optional story
 * becomes visible, and any non-approved review fails closed. */
export function reviewedPrivatePhotoPostCaption(post: PhotoStory & {
  id:string; moderation?: (NonNullable<ListingModerationFields> & {product_id?:string}) | null;
}, decodedGateway:boolean):string|null {
  return decodedGateway&&isPrivateStagingListingPhoto(post.image_url)&&post.moderation?.product_id===post.id&&
    post.moderation.status==="approved"&&post.moderation.is_hidden===false&&post.moderation.is_blurred===false
    ? photoPostCaption(post.caption):null;
}
