// Narrow, offline keywords for triage; they are mentions, not sentiment or
// confirmed defects. Keep labels fixed so count-only reports never echo text.
const TOPICS = [
  ["sign-in", /\b(sign[ -]?(?:in|up|out)|log[ -]?(?:in|out)|password|verification email)\b/i],
  ["post-and-edit", /\b(upload\w*|publish\w*|edit\w*|drafts?|captions?|post a photo|camera|photo library)\b/i],
  ["find-and-browse", /\b(search\w*|filter\w*|categor(?:y|ies)|for you|feed|discover\w*)\b/i],
  ["saved-posts", /\b(save[ds]?|saving|bookmarks?|undo|saved photos)\b/i],
  ["device-history", /\b(recently[ -]viewed|view(?:ing|ed) history|browsing history|(?:clear|turn off|turn on)(?: the| my)? history)\b/i],
  ["creator-browsing", /\b(creator (?:page|profile)|(?:find|found|browse) (?:a |the )?creator)\b/i],
  ["creator-credit", /\b(creator(?:'s)? name|who posted|posted by|maker(?:'s)? name|brand (?:shown|displayed) as creator)\b/i],
  ["following", /\b(follow\w*|unfollow\w*)\b/i],
  ["feedback-and-safety", /\b(ledger|feedback|block(?:ed)? (?:a )?creator|report(?:ed|ing)? (?:a )?(?:post|photo|user))\b/i],
  ["availability-and-speed", /\b(slow\w*|timeout|load(?:ed|ing)?|crash\w*|freez\w*|network|offline|blank screen|screen (?:is|was|went) blank)\b/i],
  ["accessibility-and-layout", /\b(contrast|keyboard|screen reader|voiceover|font\w*|scroll\w*|layout|small text)\b/i],
];

export function ledgerTopicMentions(body, { surface } = {}) {
  if (typeof body !== "string") return [];
  const text = body.normalize("NFKC");
  const mentions = TOPICS.filter(([, rule]) => rule.test(text)).map(([topic]) => topic);
  const externalSource = /\b(check (?:the )?(?:source )?link|external (?:site|links?|source|destination)|(?:store|product|merchant|retailer|source) (?:links?|pages?|destinations?)|retailers?|checkout)\b/i.test(text);
  const photoSharing = /\b(shar(?:e|es|ed|ing) (?:(?:this|the|a|my|their) )?(?:posts?|photos?)|(?:posts?|photos?) (?:shar(?:e|ing)|links?)|links? to (?:(?:the|this|a|my) )?(?:posts?|photos?)|penchant (?:share|links?))\b/i.test(text);
  if (externalSource) mentions.push("external-source");
  if (photoSharing) mentions.push("photo-sharing");
  if (!externalSource && !photoSharing && /\b(links?|shar(?:e|es|ed|ing) (?:button|menu|sheet))\b/i.test(text)) {
    mentions.push("links-and-sharing");
  }
  if (/\b(captions?|photo stor(?:y|ies))\b/i.test(text) &&
      /\b(search\w*|find\w*|found|filter\w*|match\w*)\b/i.test(text)) mentions.push("caption-find");
  const setupContext = surface === "account_setup" || /\b(setup|onboarding|first[ -]time)\b/i.test(text);
  if (setupContext &&
      /\b((?:not|weren[’']t|aren[’']t|isn[’']t|wasn[’']t) enough photos|photo (?:choices|picks)|(?:one|two|three|four|five|[0-9]+) (?:approved |eligible |selectable |visible )?photos)\b/i.test(text)) {
    mentions.push("setup-photos");
  }
  const concreteUnavailable = /\b(unavailable|withdrawn|hidden|covered|(?:aren|isn|wasn|weren)[’']t available|(?:are|is|was|were) not available)\b/i.test(text);
  if (concreteUnavailable && /\b(saved photos?|saved posts?|saved gallery|bookmark(?:ed|s)?)\b/i.test(text)) {
    mentions.push("saved-availability");
  }
  if (concreteUnavailable && (surface === "saved_history" ||
      /\b(recently[ -]viewed|view(?:ing|ed) history|viewed photos?)\b/i.test(text))) {
    mentions.push("history-availability");
  }
  if (setupContext && /\b(photos?|images?|thumbnails?)\b/i.test(text) &&
      /\b(never load(?:ed|s)?|(?:couldn|didn|doesn|won|wouldn)[’']t load|fail(?:s|ed)? to load|blank (?:photos?|images?|thumbnails?)|(?:photos?|images?|thumbnails?) (?:stayed|is|was|were) blank)\b/i.test(text)) {
    mentions.push("setup-photo-load");
  }
  if (surface === "search") {
    // Only distinguish an explicit results read problem from an explicit
    // no-match message. Thumbnail failures and "nothing loaded" alone
    // do not establish that Search returned an empty result.
    const readStalled = /\b(?:stopp(?:ed|s) loading (?:the )?(?:photos?|results)|(?:photos?|results) (?:never loaded|kept loading|wouldn[’']t load)|(?:couldn|can|didn)[’']t load (?:(?:any|the|search) )?(?:photos?|results)|(?:search|results?) timed out|search spinner (?:never stopped|kept spinning))\b/i;
    const explicitNoMatches = /\b(?:no (?:photos?|posts?) match|(?:no|zero) (?:search )?results(?!\s+(?:loaded|loading|yet|ever loaded))|no matches (?:for|found)|search (?:said|shows?|showed|returned) (?:nothing found|no matches))\b/i;
    if (readStalled.test(text)) mentions.push("search-read-stalled");
    if (explicitNoMatches.test(text)) mentions.push("search-no-matches");
  }
  if (surface === "feed" && /\b(?:following(?: feed)? (?:kept loading|never loaded|timed out|wouldn[’']t load)|(?:couldn|can)[’']t load (?:the )?following(?: feed)?)\b/i.test(text)) {
    mentions.push("following-feed-stalled");
  }
  if (surface === "account" && /\b(?:edit profile(?: screen)? (?:kept loading|never loaded|timed out|wouldn[’']t load)|(?:couldn|can)[’']t load (?:the )?edit profile(?: screen)?)\b/i.test(text)) {
    mentions.push("account-profile-editor-stalled");
  }
  if (surface === "feed" &&
      /\b(?:for you (?:feed )?(?:wouldn[’']t load|never loaded|timed out|kept loading)|(?:couldn|can)[’']t load (?:the )?for you feed|unable to load (?:the )?for you feed)\b/i.test(text)) {
    mentions.push("for-you-feed-stalled");
  }
  if (surface === "creator" &&
      /\b(?:creator (?:page|profile) (?:kept loading|never loaded|timed out|wouldn[’']t load)|(?:couldn|can)[’']t load (?:the |this )?creator (?:page|profile)|unable to load (?:the |this )?creator (?:page|profile))\b/i.test(text)) {
    mentions.push("creator-page-stalled");
  }
  // Classify the page read, not an individual thumbnail or a withdrawn photo.
  if (surface === "photo" &&
      /\b(?:(?:photo page|listing page) (?:kept loading|never loaded|timed out|wouldn[’']t load)|(?:couldn|can)[’']t load (?:the |this )?(?:photo page|listing page)|couldn[’']t load this listing right now)\b/i.test(text)) {
    mentions.push("photo-page-read-stalled");
  }
  if (surface === "photo" &&
      /\b(?:photo image|thumbnail) (?:wouldn[’']t load|never loaded|timed out|failed to load)(?: after retrying)?\b/i.test(text)) {
    mentions.push("photo-image-load-failed");
  }
  const pendingProfileSave = /\b(?:profile save|saving (?:my |the )?(?:profile|profile changes))\b(?:\s+(?:is|was|kept))?\s+(?:still waiting|waiting for confirmation|never confirmed|not confirmed|stuck|pending)\b/i;
  if (surface === "account" && pendingProfileSave.test(text)) {
    mentions.push("account-profile-save-unconfirmed");
  }
  const pendingPostEdit = /\b(?:post edit save|saving (?:my |the )?(?:post changes|caption changes))\b(?:\s+(?:is|was|kept))?\s+(?:still waiting|waiting for confirmation|never confirmed|not confirmed|stuck|pending)\b/i;
  if (surface === "post" && pendingPostEdit.test(text)) mentions.push("post-edit-save-unconfirmed");
  if (surface === "post") {
    // Report the symptom explicitly described on the composer, not guesses
    // about storage, recognition, or whether a database write happened.
    const studioRules = [
      ["post-starter-catalog-check-incomplete", /\b(?:only some catalog (?:results|matches) (?:were|could be) checked for (?:my |the )?starter category|(?:my |the )?starter category catalog check (?:was incomplete|didn[’']t finish))\b/i],
      ["post-missing-brand-suggestion", /\b(?:missing brand suggestion|brand (?:was |is )?missing from (?:the )?(?:catalog |brand )?suggestions|no matching brands? (?:came up|appeared|were shown))\b/i],
      ["post-missing-product-suggestion", /\b(?:missing product suggestion|product (?:was |is )?missing from (?:the )?(?:catalog |product )?suggestions|no matching products? (?:came up|appeared|were shown))\b/i],
      ["post-photo-transfer-rejected", /\b(?:photo storage (?:rejected|refused) (?:the |this |my )?upload|(?:couldn|can|wouldn)[’']t upload (?:the |this |my )?(?:photo|image)|(?:the |my )?photo was rejected)\b/i],
      ["post-publish-reminder-unavailable", /\b(?:(?:couldn[’']t|can[’']t|could not|cannot) (?:check or save|check|read|save) (?:the |my )?publish reminder|(?:the )?publish reminder (?:could not be read|is unavailable|was unavailable))\b/i],
      ["post-product-tag-unavailable", /\b(?:(?:selected|proposed|this) product tag (?:is|was) no longer available|(?:the )?product tag was unavailable when (?:i |we )?(?:published|saved my edits))\b/i],
      ["post-publish-unconfirmed", /\b(?:(?:couldn|can)[’']t confirm whether (?:my |your |the )?post was published|publish receipt (?:never arrived|was not confirmed|is still waiting for confirmation))\b/i],
      ["post-photo-label-unrecognized", /\b(?:no supported brand label (?:was )?recognized|(?:couldn[’']t|didn[’']t|could not|did not) recognize (?:the |a |my )?brand(?: label)? (?:from|in|on) (?:the |this |my )?(?:photo|picture|image)|brand label (?:from|in|on) (?:the |this |my )?(?:photo|picture|image) (?:was |is )?not recognized)\b/i],
      ["post-barcode-not-visible", /\b(?:(?:front label|(?:the |this |my )?(?:photo|picture|image|label)) (?:had no|has no|(?:did|does) not have (?:a|any)|(?:didn|doesn)[’']t have (?:a|any)) (?:visible )?(?:product )?barcodes?|no visible (?:product )?barcode (?:on|in) (?:the |this |my )?(?:photo|picture|image|label))\b/i],
      ["post-barcode-unreadable", /\b(?:no readable (?:product )?barcode (?:was )?found|(?:couldn|can)[’']t read (?:the |this |my )?(?:product )?barcode)\b/i],
      ["post-barcode-no-match", /\b(?:barcode (?:was )?read[, ]+(?:but )?no match (?:came back|was found)|no exact product match came back)\b/i],
      ["post-barcode-catalog-unavailable", /\b(?:barcode (?:was )?read[, ]+(?:but )?(?:the )?catalog (?:couldn[’']t|could not) be checked|the product catalog (?:couldn[’']t|could not) be checked)\b/i],
      ["post-barcode-ambiguous", /\bmore than one (?:product )?barcode was found\b/i],
    ];
    for (const [topic, rule] of studioRules) if (rule.test(text)) mentions.push(topic);
  }
  const bookmarkConfirmation = /\b(?:bookmark (?:change|update)|saved change)\s+(?:(?:is|was)\s+)?(?:still waiting for confirmation|waiting for confirmation|not confirmed|never confirmed)\b/i;
  if (["photo", "feed", "profile"].includes(surface ?? "") && bookmarkConfirmation.test(text)) {
    mentions.push("bookmark-confirmation-unavailable");
  }
  return mentions;
}
