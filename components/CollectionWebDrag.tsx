import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { beginCollectionDrag, finishCollectionDrag, moveCollectionDrag, type CollectionTouch } from "../lib/privateCollectionDrop";

// React Native Web normalizes Safari's larger native touch IDs at the
// responder boundary. Carry the same identity when observing document events.
const responderTouchId = (id: number) => id > 20 ? id % 20 : id;
const pointFrom = (touch: Touch): CollectionTouch => ({
  identifier: responderTouchId(touch.identifier), x: touch.clientX, y: touch.clientY,
});

function targetAt(panel: HTMLElement, point: CollectionTouch) {
  const target = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('[id^="collection-drop-"]');
  if (!target || !panel.contains(target)) return null;
  const listId = Number(target.id.slice("collection-drop-".length));
  const { left, top, right, bottom } = target.getBoundingClientRect();
  return { listId, left, top, right, bottom };
}

export function useCollectionWebDrag(
  start: CollectionTouch | undefined, panelRef: React.RefObject<React.ComponentRef<typeof View> | null>, onDrop: (id: number) => void,
) {
  const [display, setDisplay] = useState<{ current: CollectionTouch; overId: number | null } | null>(null);
  const drop = useRef(onDrop);
  useLayoutEffect(() => { drop.current = onDrop; }, [onDrop]);
  useEffect(() => {
    if (Platform.OS !== "web" || !start) return;
    let drag = beginCollectionDrag(start);
    const clear = () => { drag = null; setDisplay(null); };
    const element = () => {
      const view: unknown = panelRef.current;
      return view instanceof HTMLElement ? view : null;
    };
    const move = (event: TouchEvent) => {
      if (!drag) return;
      if (event.touches.length !== 1) { clear(); return; }
      const touch = event.touches[0];
      if (!touch || responderTouchId(touch.identifier) !== drag.start.identifier) { clear(); return; }
      drag = moveCollectionDrag(drag, pointFrom(touch));
      if (!drag.moved) return;
      if (!event.cancelable) { clear(); return; }
      event.preventDefault();
      const panel = element();
      setDisplay({ current: drag.current, overId: panel ? targetAt(panel, drag.current)?.listId ?? null : null });
    };
    const release = (event: TouchEvent) => {
      const panel = element();
      const touch = Array.from(event.changedTouches).find((item) => responderTouchId(item.identifier) === drag?.start.identifier);
      const point = touch && pointFrom(touch);
      const target = panel && point ? targetAt(panel, point) : null;
      const listId = point ? finishCollectionDrag(drag, point, target ? [target] : [], event.touches.length === 0) : null;
      clear();
      if (listId !== null) { if (event.cancelable) event.preventDefault(); drop.current(listId); }
    };
    const interrupt = (event: TouchEvent) => { if (event.touches.length !== 1) clear(); };
    const keyDown = (event: KeyboardEvent) => { if (event.key === "Escape") clear(); };
    document.addEventListener("touchmove", move, { passive: false, capture: true });
    document.addEventListener("touchend", release, { passive: false, capture: true });
    document.addEventListener("touchstart", interrupt, true);
    document.addEventListener("touchcancel", clear, true);
    document.addEventListener("visibilitychange", clear);
    document.addEventListener("keydown", keyDown, true);
    window.addEventListener("blur", clear);
    return () => {
      document.removeEventListener("touchmove", move, true);
      document.removeEventListener("touchend", release, true);
      document.removeEventListener("touchstart", interrupt, true);
      document.removeEventListener("touchcancel", clear, true);
      document.removeEventListener("visibilitychange", clear);
      document.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("blur", clear);
    };
  }, [panelRef, start]);
  return display;
}

export function CollectedPhotoDragGhost({ point, uri }: { point: CollectionTouch; uri: string }) {
  return <View testID="collection-drag-ghost" aria-hidden pointerEvents="none"
    style={[styles.ghost, { left: Math.max(0, point.x - 29), top: Math.max(0, point.y - 65) }]}>
    <Image style={styles.image} source={{ uri }} resizeMode="cover" />
  </View>;
}
const styles = StyleSheet.create({
  ghost: { position: "absolute", width: 58, height: 58, borderRadius: 12, overflow: "hidden",
    backgroundColor: "#fff", borderWidth: 2, borderColor: "#779184", zIndex: 3 },
  image: { width: "100%", height: "100%" },
});
