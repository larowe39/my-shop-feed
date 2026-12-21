import * as SecureStore from "expo-secure-store";
import { createDevicePublishReview } from "./devicePublishReview";

const deviceOnly = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export const nativePublishReview = createDevicePublishReview({
  get: (key) => SecureStore.getItemAsync(key, deviceOnly),
  set: (key, value) => SecureStore.setItemAsync(key, value, deviceOnly),
  remove: (key) => SecureStore.deleteItemAsync(key, deviceOnly),
});

export const publishReviewFixture = createDevicePublishReview({
  get: async (key) => window.sessionStorage.getItem(key),
  set: async (key, value) => window.sessionStorage.setItem(key, value),
  remove: async (key) => window.sessionStorage.removeItem(key),
});
