import type { LocalWebLabelPick } from "../lib/localWebLabelSuggestion";

export type LocalWebLabelReviewProps = {
  postPhoto: object;
  disabled: boolean;
  selectedCategory?: string;
  onApply: (pick: LocalWebLabelPick) => void;
};

// The optional browser OCR pilot adds no native reader or device permission.
export function LocalWebLabelReview(_props: LocalWebLabelReviewProps) { return null; }
