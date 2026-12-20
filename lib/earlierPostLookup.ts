const EARLIER_POST_LOOKUP_DEADLINE_MS = 8_000;

// Give the author back control if confirmation stalls. A timeout is not
// evidence of a failed insert, and a late response must not change the UI.
export async function boundedEarlierPostLookup<T>(
  read: () => Promise<T>,
  deadlineMs = EARLIER_POST_LOOKUP_DEADLINE_MS,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Earlier post lookup timed out")), deadlineMs);
      }),
      read(),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
