import { useId, useLayoutEffect, useRef } from "react";
import { Platform } from "react-native";

export function useListingFieldErrors(errors: Readonly<Record<string, string>>) {
  const prefix = useId();
  const pendingFocus = useRef(false);
  const controlId = (field: string) => `${prefix}-listing-control-${field}`;
  useLayoutEffect(() => {
    if (!pendingFocus.current || Platform.OS !== "web") return;
    pendingFocus.current = false;
    for (const [field, message] of Object.entries(errors)) {
      if (!message) continue;
      const control = document.getElementById(`${prefix}-listing-control-${field}`);
      if (control && control.getClientRects().length &&
          !control.closest('[aria-hidden="true"], [inert]')) {
        control.focus();
        break;
      }
    }
  }, [errors, prefix]);
  const requestErrorFocus = () => {
    if (Platform.OS === "web") pendingFocus.current = true;
  };
  const errorId = (field: string) => `${prefix}-listing-error-${field}`;
  const describe = (field: string) => {
    if (!errors[field]) return {};
    return Platform.OS === "web"
      ? { "aria-describedby": errorId(field) }
      : { accessibilityHint: errors[field] };
  };

  const input = (field: string, label: string, required = false) => ({
    nativeID: controlId(field),
    accessibilityLabel: label,
    ...describe(field),
    ...(Platform.OS === "web" ? {
      "aria-invalid": !!errors[field],
      "aria-required": required || undefined,
    } : {}),
  });

  return { controlId, describe, errorId, input, requestErrorFocus };
}
