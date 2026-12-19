import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useRef } from "react";
import { Platform } from "react-native";

type ReturnFocus = { targetId: string; source: HTMLElement; scope: string };

export function useListingReturnFocus(scope: string) {
  const currentScope = useRef(scope);
  const pending = useRef<ReturnFocus | null>(null);
  useLayoutEffect(() => { currentScope.current = scope; }, [scope]);

  useFocusEffect(useCallback(() => {
    const saved = pending.current;
    pending.current = null;
    if (Platform.OS !== "web" || !saved || saved.scope !== currentScope.current) return;

    let frame = 0;
    let attempts = 0;
    const restore = () => {
      if (saved.scope !== currentScope.current) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== saved.source &&
          active.isConnected && !active.closest('[aria-hidden="true"], [inert]') &&
          active.getClientRects().length > 0) return;
      const target = document.getElementById(saved.targetId);
      if (target?.getClientRects().length && !target.closest('[aria-hidden="true"], [inert]')) {
        // The list owns its scroll position; keyboard focus must not move it.
        target.focus({ preventScroll: true });
      } else if (++attempts < 8) {
        frame = requestAnimationFrame(restore);
      }
    };
    frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, []));

  return useCallback((activator: unknown, targetId?: string) => {
    if (Platform.OS !== "web") return;
    pending.current = null;
    if (!targetId || !(activator instanceof HTMLElement)) return;
    const source = activator.closest<HTMLElement>('[role="button"]');
    if (source && document.activeElement === source) {
      pending.current = { targetId, source, scope: currentScope.current };
    }
  }, []);
}
