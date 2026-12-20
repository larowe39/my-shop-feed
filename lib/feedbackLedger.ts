export const LEDGER_SURFACES = [
  "feed", "categories", "search", "post", "profile", "photo", "creator", "brand",
  "category", "saved_history", "account_setup", "account", "other",
] as const;
export const LEDGER_KINDS = ["blocked", "disliked", "suggestion"] as const;
export type LedgerSurface = typeof LEDGER_SURFACES[number];
export type LedgerKind = typeof LEDGER_KINDS[number];
export const LEDGER_MAX_LENGTH = 1000;

const LEDGER_SECTION_LABELS: Readonly<Record<LedgerSurface, string>> = Object.freeze({
  feed: "Feed", categories: "Categories", search: "Search", post: "Posting and editing",
  profile: "Profile", photo: "Photo", creator: "Creator", brand: "Brand",
  category: "Category", saved_history: "Recently viewed", account_setup: "Account setup",
  account: "Account", other: "Other",
});

export function ledgerSectionLabel(surface: LedgerSurface): string {
  return LEDGER_SECTION_LABELS[surface];
}

// Use only Expo Router's fixed route patterns. Never send product IDs,
// raw paths, search terms, or query strings with feedback.
export function ledgerSurface(segments: readonly string[]): LedgerSurface {
  const first = segments[0];
  if (first === "(tabs)") {
    switch (segments[1]) {
      case "categories": return "categories";
      case "search": return "search";
      case "upload": return "post";
      case "profile": return "profile";
      case undefined:
      case "index": return "feed";
      default: return "other";
    }
  }
  switch (first) {
    case undefined:
    case "index": return "feed";
    case "[id]": return "photo";
    case "edit": return "post";
    case "seller":
    case "seller-followers":
    case "seller-following":
    case "seller-follows": return "creator";
    case "brand": return "brand";
    case "shoe-brands":
    case "shoe-products": return "category";
    case "category": return "category";
    case "recently-viewed": return "saved_history";
    case "sign-in":
    case "onboarding": return "account_setup";
    case "edit-profile":
    case "delete-account": return "account";
    default: return "other";
  }
}

export function ledgerDraft(surface: LedgerSurface, kind: LedgerKind | null, text: string) {
  if (!kind || !LEDGER_KINDS.includes(kind)) return { error: "Choose what kind of feedback this is." } as const;
  const body = text.trim();
  if (!body) return { error: "Tell us what happened." } as const;
  if (body.length > LEDGER_MAX_LENGTH) return { error: `Use ${LEDGER_MAX_LENGTH} characters or fewer.` } as const;
  return { entry: { surface, kind, body } } as const;
}


// The form can recover even when transport ignores abort. A deadline is
// deliberately not evidence that the operator did or did not get a write.
export async function ledgerSendWithinDeadline<T>(
  send: (signal: AbortSignal) => PromiseLike<T>, timeoutMs = 8000,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("Ledger send deadline"));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => send(controller.signal)), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
