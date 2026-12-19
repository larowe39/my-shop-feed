import { AppState, Platform } from "react-native";

export function isAppForeground() {
  return Platform.OS === "web"
    ? typeof document !== "undefined" && document.visibilityState === "visible"
    : AppState.currentState === "active";
}

export function subscribeAppForeground(listener: (active: boolean) => void) {
  listener(isAppForeground());
  if (Platform.OS === "web") {
    if (typeof document === "undefined") return () => {};
    const update = () => listener(isAppForeground());
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }
  const subscription = AppState.addEventListener("change", (state) => listener(state === "active"));
  return () => subscription.remove();
}
