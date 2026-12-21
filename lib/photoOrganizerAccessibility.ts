import type { ComponentProps } from "react";
import { Platform, type Pressable } from "react-native";

type PressHandlers = Pick<ComponentProps<typeof Pressable>,
  "onKeyDown" | "accessibilityActions" | "onAccessibilityAction">;

export function photoOrganizerAccessibility(
  open?: (activator: unknown) => void,
): PressHandlers & { "aria-keyshortcuts"?: string } {
  if (!open) return {};
  if (Platform.OS !== "web") return {
    accessibilityActions: [{ name: "organizePhoto", label: "Organize photo" }],
    onAccessibilityAction: (event) => {
      if (event.nativeEvent.actionName === "organizePhoto") open(event.currentTarget);
    },
  };
  return {
    "aria-keyshortcuts": "Shift+F10",
    onKeyDown: (event) => {
      // On web Pressable forwards the original DOM keyboard event.
      const key = event.nativeEvent as Partial<Pick<KeyboardEvent,
        "key" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey" | "repeat">>;
      if (event.defaultPrevented || key.repeat || key.ctrlKey || key.altKey || key.metaKey ||
          !((key.shiftKey && key.key === "F10") || key.key === "ContextMenu")) return;
      event.preventDefault();
      event.stopPropagation();
      open(event.currentTarget);
    },
  };
}
