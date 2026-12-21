type DeviceStorage = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

export const PUBLISH_REVIEW_TTL_MS = 24 * 60 * 60 * 1000;
const accountId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// An unresolved receipt reminder is not a draft. Keep only the time in
// an account-scoped slot, never a caption, photo, source link, or token.
export function createDevicePublishReview(storage: DeviceStorage, now = Date.now) {
  const inFlight = new Map<string, Promise<unknown>>();
  const slot = (owner: string) => {
    if (!accountId.test(owner)) throw new Error("Publish review requires a signed-in account");
    return "penchant.publish-review.v1." + owner.toLowerCase();
  };
  const enqueue = <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const next = (inFlight.get(key) ?? Promise.resolve()).catch(() => {}).then(run);
    inFlight.set(key, next);
    return next.finally(() => { if (inFlight.get(key) === next) inFlight.delete(key); });
  };
  return {
    mark(owner: string) {
      const key = slot(owner);
      return enqueue(key, () => storage.set(key, String(now())));
    },
    check(owner: string) {
      const key = slot(owner);
      return enqueue(key, async () => {
        const stored = await storage.get(key);
        if (stored === null) return false;
        const markedAt = /^\d{1,16}$/.test(stored) ? Number(stored) : NaN;
        const age = now() - markedAt;
        if (Number.isSafeInteger(markedAt) && age >= 0 && age < PUBLISH_REVIEW_TTL_MS) return true;
        await storage.remove(key);
        return false;
      });
    },
    clear(owner: string) {
      const key = slot(owner);
      return enqueue(key, () => storage.remove(key));
    },
  };
}
