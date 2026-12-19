import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createRecentSearchStore } from "./recentSearchStore";

// Do not migrate the old unscoped key: on a shared device it cannot be
// attributed to the account that submitted those terms.
const webCache = new Map<string, string>();
export const recentSearchesStore = createRecentSearchStore(Platform.OS === "web" ? {
  getItem: async (key) => webCache.get(key) ?? null,
  setItem: async (key, value) => { webCache.set(key, value); },
  removeItem: async (key) => { webCache.delete(key); },
} : {
  getItem: SecureStore.getItemAsync,
  setItem: SecureStore.setItemAsync,
  removeItem: SecureStore.deleteItemAsync,
});
