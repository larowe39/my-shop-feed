/** The same decision for the in-app button, hardware Back, and a native swipe. */
export function draftExitDecision(hasUnsavedChanges: boolean, writing: boolean): "wait" | "confirm" | "leave" {
  if (writing) return "wait";
  return hasUnsavedChanges ? "confirm" : "leave";
}
