import { displayListingPrice, hasSortableListingPrices } from "./listingPrice.ts";
import { TAGGED_PHOTO_COMPOSER } from "./taggedComposerMode.ts";

export function discoveryPriceLabel(price: Parameters<typeof displayListingPrice>[0], photoLed = TAGGED_PHOTO_COMPOSER) {
  return photoLed ? null : displayListingPrice(price);
}

export function canSortDiscoveryPrices(products: Parameters<typeof hasSortableListingPrices>[0], photoLed = TAGGED_PHOTO_COMPOSER) {
  return !photoLed && hasSortableListingPrices(products);
}
