import { PHOTO_POST_CAPTION_MAX_LENGTH } from "./photoPostCaption.ts";

type DeviceStorage = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<void>;
};

const TTL_MS = 24 * 60 * 60 * 1000;
const viewerId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createDeviceCaptionDraft(storage: DeviceStorage, now = Date.now) {
  const inFlight = new Map<string, Promise<unknown>>();

  const key = (owner: string) => {
    if (!viewerId.test(owner)) throw new Error("Caption backup requires a signed-in account");
    return "penchant.caption-draft.v1." + owner.toLowerCase();
  };
  const serialized = <T>(slot: string, work: () => Promise<T>): Promise<T> => {
    const next = (inFlight.get(slot) ?? Promise.resolve()).catch(() => undefined).then(work);
    inFlight.set(slot, next);
    return next.finally(() => { if (inFlight.get(slot) === next) inFlight.delete(slot); });
  };
  const nonEmptyCaption = (value: unknown): string | null =>
    typeof value === "string" && value.length <= PHOTO_POST_CAPTION_MAX_LENGTH && value.trim() ? value.trim() : null;
  const read = async (slot: string): Promise<string | null> => {
    const raw = await storage.get(slot);
    if (raw === null) return null;
    try {
      const value = raw.length <= 2_000 ? JSON.parse(raw) : null;
      if (value && Number.isSafeInteger(value.savedAt)) {
        const age = now() - value.savedAt;
        const caption = nonEmptyCaption(value.caption);
        if (age >= 0 && age < TTL_MS && caption) return caption;
      }
    } catch {
      // Delete the unusable slot below; never return or log corrupted contents.
    }
    await storage.remove(slot);
    return null;
  };
  return {
    read(owner: string) {
      const slot = key(owner);
      return serialized(slot, () => read(slot));
    },
    save(owner: string, value: string) {
      const slot = key(owner);
      const caption = nonEmptyCaption(value);
      if (!caption) throw new Error("Enter a caption before saving it to this device");
      return serialized(slot, async () => {
        await storage.set(slot, JSON.stringify({ caption, savedAt: now() }));
        return caption;
      });
    },
    remove(owner: string) {
      const slot = key(owner);
      return serialized(slot, () => storage.remove(slot));
    },
    async clearIfPublished(owner: string, value: string) {
      const slot = key(owner);
      const published = nonEmptyCaption(value);
      return serialized(slot, async () => {
        if (published && await read(slot) === published) await storage.remove(slot);
      });
    },
  };
}
