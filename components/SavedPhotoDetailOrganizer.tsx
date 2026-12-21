import React, { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Platform, Pressable, StyleSheet, Text } from "react-native";
import type { Product } from "../hooks/ProductsContext";
import { useSavedPhotoLists } from "../hooks/use-saved-photo-lists";
import { SavedPhotoListPicker } from "./SavedListControls";

// Parent renders this only for an independently confirmed saved photo, with
// the viewer and photo identity in its key. Organizing never writes a Save.
export function SavedPhotoDetailOrganizer({ accountId, product }: { accountId: string; product: Product }) {
  const state = useSavedPhotoLists(accountId);
  const [open, setOpen] = useState(false);
  const trigger = useRef<React.ComponentRef<typeof Pressable>>(null);
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; setOpen(false); };
  }, []));
  const close = () => {
    setOpen(false);
    if (Platform.OS !== "web") return;
    requestAnimationFrame(() => {
      const node: unknown = trigger.current;
      if (focused.current && node instanceof HTMLElement && node.isConnected &&
          !node.closest('[aria-hidden="true"], [inert]') &&
          (document.activeElement === document.body || !document.activeElement?.isConnected)) node.focus({ preventScroll: true });
    });
  };
  return <>
    <Pressable ref={trigger} accessibilityRole="button" style={styles.action}
      onPress={() => { setOpen(true); void state.load(); }}>
      <Text style={styles.caption}>Organize in private lists</Text>
    </Pressable>
    {open && <SavedPhotoListPicker product={product} state={state} onClose={close}
      emptyHint="Create a private list in Saved first. This photo will stay saved." />}
  </>;
}
const styles = StyleSheet.create({
  action: { alignSelf: "flex-start", justifyContent: "center", minHeight: 44, paddingHorizontal: 8 },
  caption: { color: "#244A39", fontWeight: "700" },
});
