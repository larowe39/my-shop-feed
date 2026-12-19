// Keep the opening call inside the user's press, but do not launch duplicate
// windows while it is pending or during an accidental double tap.
const DOUBLE_TAP_MS = 650;

export function createStoreLaunchGuard(now = Date.now) {
  let latest: { key: string; openedAt: number | null } | null = null;

  return async (key: string, open: () => Promise<unknown>): Promise<"opened" | "failed" | "ignored"> => {
    if (latest?.key === key) {
      if (latest.openedAt === null) return "ignored";
      const elapsed = now() - latest.openedAt;
      if (elapsed >= 0 && elapsed < DOUBLE_TAP_MS) return "ignored";
    }

    const attempt: NonNullable<typeof latest> = { key, openedAt: null };
    latest = attempt;
    try {
      await open();
      if (latest !== attempt) return "ignored";
      attempt.openedAt = now();
      return "opened";
    } catch {
      if (latest !== attempt) return "ignored";
      latest = null; // Failed launches can be retried immediately.
      return "failed";
    }
  };
}
