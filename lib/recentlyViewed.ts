import AsyncStorage from "@react-native-async-storage/async-storage";
import { createRecentlyViewedStore } from "./recentlyViewedStore";

export const recentlyViewed = createRecentlyViewedStore(AsyncStorage);
