import * as SecureStore from "expo-secure-store";
import { createDeviceCaptionDraft } from "./deviceCaptionDraft";

const storageOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export const nativeCaptionDraft = createDeviceCaptionDraft({
  get: (key) => SecureStore.getItemAsync(key, storageOptions),
  set: (key, value) => SecureStore.setItemAsync(key, value, storageOptions),
  remove: (key) => SecureStore.deleteItemAsync(key, storageOptions),
});

// A test-only seam for the real composer reload. This is not enabled for a
// normal web build, and cannot write to a hosted project.
export const captionBackupFixture = createDeviceCaptionDraft({
  get: async (key) => window.sessionStorage.getItem(key),
  set: async (key, value) => window.sessionStorage.setItem(key, value),
  remove: async (key) => window.sessionStorage.removeItem(key),
});
