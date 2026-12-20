import { useFocusEffect } from "expo-router";
import { useCallback, useLayoutEffect, useRef } from "react";
import { Platform } from "react-native";

type ReturnFocus = { targetId: string; source: HTMLElement; scope: string };

export function useListingReturnFocus(scope: string, waitForTargetMs = 0, fallbackTargetId?: string) {
  const currentScope = useRef(scope);
  const pending = useRef<ReturnFocus | null>(null);
  useLayoutEffect(() => { currentScope.current = scope; }, [scope]);

  useFocusEffect(useCallback(() => {
    const saved = pending.current;
    pending.current = null;
    if (Platform.OS !== "web" || !saved || saved.scope !== currentScope.current) return;

    let frame = 0;
    let attempts = 0;
    const deadline = performance.now() + waitForTargetMs;
    const cancel = () => cancelAnimationFrame(frame);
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
      } else if (++attempts < 8 || performance.now() < deadline) {
        frame = requestAnimationFrame(restore);
      } else if (fallbackTargetId) {
        const fallback = document.getElementById(fallbackTargetId);
        if (fallback?.getClientRects().length && !fallback.closest('[aria-hidden="true"], [inert]')) {
          // The original control disappeared. Bring the replacement control
          // into view so the shopper has a clear next keyboard action.
          fallback.focus();
        }
      }
    };
    frame = requestAnimationFrame(restore);
    // Do not move focus after the user starts navigating a slow return.
    document.addEventListener("keydown", cancel, true);
    document.addEventListener("pointerdown", cancel, true);
    return () => {
      cancel();
      document.removeEventListener("keydown", cancel, true);
      document.removeEventListener("pointerdown", cancel, true);
    };
  }, [fallbackTargetId, waitForTargetMs]));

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
