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
  const purchasePressure = /\b(?:felt like (?:a |another )?(?:shopping app|storefront)|(?:kept pushing|pushes|pressured|pushed|trying to push) (?:me |us |people |creators? )?to (?:buy|purchase|shop)|too many (?:buy|checkout|purchase) buttons|(?:pushing|pushes) (?:a |the )?sale|(?:felt|feels) (?:too )?(?:salesy|like a checkout screen))\b/i.test(text);
  const externalSource = /\b(check (?:the )?(?:source )?link|external (?:site|links?|source|destination)|(?:store|product|merchant|retailer|source) (?:links?|pages?|destinations?)|retailers?)\b/i.test(text) ||
    (!purchasePressure && /\bcheckout\b/i.test(text));
  if (purchasePressure) mentions.push("purchase-pressure");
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
  const pendingProfileSave = /\b(?:profile save|saving (?:my |the )?(?:profile|profile changes))\b(?:\s+(?:is|was|kept))?\s+(?:still waiting|waiting for confirmation|never confirmed|not confirmed|stuck|pending)\b/i;
  if (surface === "account" && pendingProfileSave.test(text)) {
    mentions.push("account-profile-save-unconfirmed");
  }
  const pendingPostEdit = /\b(?:post edit save|saving (?:my |the )?(?:post changes|caption changes))\b(?:\s+(?:is|was|kept))?\s+(?:still waiting|waiting for confirmation|never confirmed|not confirmed|stuck|pending)\b/i;
  if (surface === "post" && pendingPostEdit.test(text)) mentions.push("post-edit-save-unconfirmed");
  const replacementUnconfirmed = /\b(?:couldn[’']t confirm (?:the |my )?(?:photo replacement|replacement photo)|(?:photo replacement|replacement photo) (?:save )?(?:(?:was|is) )?(?:never confirmed|not confirmed|still waiting for confirmation)|(?:not sure|couldn[’']t tell) (?:if|whether) (?:the |my )?(?:photo replacement|replacement photo) (?:was )?saved)\b/i;
  if (["post", "photo"].includes(surface ?? "") && replacementUnconfirmed.test(text)) {
    mentions.push("replacement-confirmation-unavailable");
  }
  const bookmarkConfirmation = /\b(?:bookmark (?:change|update)|saved change)\s+(?:(?:is|was)\s+)?(?:still waiting for confirmation|waiting for confirmation|not confirmed|never confirmed)\b/i;
  if (["photo", "feed", "profile"].includes(surface ?? "") && bookmarkConfirmation.test(text)) {
    mentions.push("bookmark-confirmation-unavailable");
  }
  return mentions;
}
