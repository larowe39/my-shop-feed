import { useId } from "react";
import { Platform } from "react-native";

export function useListingFieldErrors(errors: Readonly<Record<string, string>>) {
  const prefix = useId();
  const errorId = (field: string) => `${prefix}-listing-error-${field}`;
  const describe = (field: string) => {
    if (!errors[field]) return {};
    return Platform.OS === "web"
      ? { "aria-describedby": errorId(field) }
      : { accessibilityHint: errors[field] };
  };

  const input = (field: string, label: string, required = false) => ({
    accessibilityLabel: label,
    ...describe(field),
    ...(Platform.OS === "web" ? {
      "aria-invalid": !!errors[field],
      "aria-required": required || undefined,
    } : {}),
  });

  return { describe, errorId, input };
}
