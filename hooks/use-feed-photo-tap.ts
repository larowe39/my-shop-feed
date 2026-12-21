import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Platform, type GestureResponderEvent } from "react-native";
import { isAppForeground, subscribeAppForeground } from "./foregroundVisibility";

const QUICK_TOUCH_MS = 380;
const DOUBLE_TAP_MS = 280;

// One tap window for the whole Feed, never one per card. Keyboard and mouse
// navigation don't wait, and opening a different tab discards deferred input.
export function useFeedPhotoTap(scope: string, enabled: boolean) {
  const touch = useRef<{ photoId: string; beganAt: number } | null>(null);
  const pending = useRef<{ photoId: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const clear = useCallback(() => {
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    touch.current = null;
  }, []);
  useFocusEffect(useCallback(() => clear, [clear]));
  useLayoutEffect(() => clear, [clear, scope]);
  useEffect(() => {
    if (!enabled) return;
    return subscribeAppForeground((active) => { if (!active) clear(); });
  }, [clear, enabled]);
  useEffect(() => {
    if (!enabled || Platform.OS !== "web") return;
    // React Native Web uses different responder events for the release. The
    // actual DOM touchstart distinguishes a finger from keyboard and mouse.
    const begin = (event: TouchEvent) => {
      const tile = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-feed-photo-tap][id]') : null;
      if (!tile || event.touches.length !== 1) { clear(); return; }
      if (pending.current && pending.current.photoId !== tile.id) clear();
      touch.current = { photoId: tile.id, beganAt: Date.now() };
    };
    document.addEventListener("touchstart", begin, true);
    document.addEventListener("touchcancel", clear, true);
    window.addEventListener("blur", clear);
    return () => {
      document.removeEventListener("touchstart", begin, true);
      document.removeEventListener("touchcancel", clear, true);
      window.removeEventListener("blur", clear);
      clear();
    };
  }, [clear, enabled]);
  return useMemo(() => ({
    clear,
    begin(photoId: string, event: GestureResponderEvent) {
      if (Platform.OS === "web") return;
      if (pending.current && pending.current.photoId !== photoId) clear();
      touch.current = event.nativeEvent.touches?.length === 1 ? { photoId, beganAt: Date.now() } : null;
    },
    press(photoId: string, event: GestureResponderEvent, open: () => void, like?: () => void) {
      const input = touch.current;
      touch.current = null;
      const detail = (event.nativeEvent as { detail?: number }).detail;
      const quick = like && input?.photoId === photoId && Date.now() - input.beganAt <= QUICK_TOUCH_MS &&
        (Platform.OS !== "web" || detail !== 0);
      if (!quick || !like) { clear(); open(); return; }
      if (pending.current?.photoId === photoId) { clear(); like(); return; }
      clear();
      pending.current = { photoId, timer: setTimeout(() => {
        pending.current = null;
        if (isAppForeground()) open();
      }, DOUBLE_TAP_MS) };
    },
  }), [clear]);
}

export type FeedPhotoTap = ReturnType<typeof useFeedPhotoTap>;
