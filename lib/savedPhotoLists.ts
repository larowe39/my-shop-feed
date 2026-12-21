import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createSavedPhotoListStore } from "./savedPhotoListStore";

export const savedPhotoLists = createSavedPhotoListStore(Platform.OS === "web" ? {
  read: async (key) => sessionStorage.getItem(key),
  write: async (key, value) => { sessionStorage.setItem(key, value); },
  remove: async (key) => { sessionStorage.removeItem(key); },
} : {
  read: SecureStore.getItemAsync,
  write: SecureStore.setItemAsync,
  remove: SecureStore.deleteItemAsync,
});
