import React, { useEffect, useRef } from "react";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import type { Product } from "../hooks/ProductsContext";
import { relatedPhotoPreview } from "../lib/relatedListings";
import { SavedPhotoListPicker } from "./SavedListControls";

// The caller confirms the photo is eligible for the current viewer. The
// picker writes device-local list membership, not a Save or a Like.
export function FeedSavedPhotoOrganizer({ accountId, product, onClose, independent = false }: {
  accountId: string; product: Product; onClose: () => void; independent?: boolean;
}) {
  const lists = useSavedPhotoLists(accountId);
  const loadOnMount = useRef(lists.load);
  useEffect(() => { void loadOnMount.current(); }, []);
  return <SavedPhotoListPicker product={product} state={lists} onClose={onClose} allowCreateList independent={independent}
    previewUri={relatedPhotoPreview(product) ?? undefined} />;
}
