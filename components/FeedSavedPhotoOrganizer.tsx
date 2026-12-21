import React, { useEffect, useRef } from "react";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import type { Product } from "../hooks/ProductsContext";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { SavedPhotoListPicker } from "./SavedListControls";

// Only mounted for the current viewer's confirmed saved photo. The existing
// picker writes device-local list membership, not a Save or a Like.
export function FeedSavedPhotoOrganizer({ accountId, product, onClose }: {
  accountId: string; product: Product; onClose: () => void;
}) {
  const lists = useSavedPhotoLists(accountId);
  const loadOnMount = useRef(lists.load);
  useEffect(() => { void loadOnMount.current(); }, []);
  return <SavedPhotoListPicker product={product} state={lists} onClose={onClose} allowCreateList
    previewUri={relatedPhotoPreview(product) ?? undefined} />;
}
