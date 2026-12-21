# Optional close-up label review contract

A user can choose a separate local photo of a label for recognition without
changing the photo in their post. The local adapter receives the close-up path
only, and only after a deliberate request. An invalid, duplicate or
unrecognized close-up does not trigger a scan of the post photo. Replacing the
close-up, switching account, changing the post photo or starting a new scan
invalidates an older result.

The result still contains only verified catalog suggestions and the existing
draft-review scope. It does not contain either photo path, raw OCR lines or
barcode strings. The caller should present these suggestions for review and
leave the post photo and caption as they are.

This is an offline contract with synthetic fixtures. It does not install an
OCR model, enable a hosted service, or claim recognition from an iPhone photo.

Text readers may also provide normalized rectangle coordinates for lines on
the chosen close-up. Two close, vertically consecutive, strongly aligned
lines can form a candidate only if the complete text matches an independently
verified printed catalog name. Widely separated, misaligned, weak or ambiguous
lines do not become a product guess. Original observations remain in the
decision so that a competing brand is not ignored, and rectangle coordinates
are not returned. Ordinary whole-photo recognition does not combine lines.
