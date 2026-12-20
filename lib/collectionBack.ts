type CollectionRoute = { name: string; params?: Readonly<object> };
type CollectionStack = { index: number; routes: readonly CollectionRoute[] };

type BackPlan = { action: "back" | "fallback" | "dismiss-to-hub" } | { action: "dismiss"; count: number };

const transient = new Set(["sign-in", "onboarding"]);

function param(params: Readonly<object> | undefined, key: string): unknown {
  return params && Object.hasOwn(params, key) ? (params as Record<string, unknown>)[key] : undefined;
}

function stableKey(value: unknown) {
  const entry = Array.isArray(value) && value.length === 1 ? value[0] : value;
  return typeof entry === "string" ? entry.trim() : "";
}

/** A keyboard or hardware-triggered view visit must not replay this collection
 * or its private auth flow when the viewer presses the in-app Back control. */
export function collectionBackPlan(
  stack: CollectionStack | undefined,
  canGoBack: boolean,
  collectionRouteKey: "category" | "brand" | "userId",
  collectionName: string,
  categoryBrand = "",
): BackPlan {
  const top = stack?.routes[stack.index];
  if (!stack || !top || !canGoBack) return { action: "fallback" };
  let prior = stack.index - 1;
  while (prior >= 0) {
    const route = stack.routes[prior];
    const sameCollection = route.name === top.name && stableKey(param(route.params, collectionRouteKey)) === collectionName &&
      (collectionRouteKey !== "category" || stableKey(param(route.params, "brand")) === categoryBrand);
    if (!transient.has(route.name) && !sameCollection) break;
    prior--;
  }
  if (prior < 0) return { action: "dismiss-to-hub" };
  const count = stack.index - prior;
  return count === 1 ? { action: "back" } : { action: "dismiss", count };
}
