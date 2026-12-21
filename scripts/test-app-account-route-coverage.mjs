import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const appDir = fileURLToPath(new URL("../app", import.meta.url));
const content = readFileSync(resolve(appDir, "_layout.tsx"), "utf8");
const protectedStack = content.match(/<Stack\.Protected guard=\{!!user\}>([\s\S]+?)<\/Stack\.Protected>/);
assert.ok(protectedStack, "Account-only navigation needs its authenticated route guard");
const hostStack = content.match(/<Stack screenOptions=\{\{ headerShown: false \}\}>[\s\S]*?<\/Stack>/)?.[0];
assert.ok(hostStack?.includes(protectedStack[0]), "The account guard must be inside the root Stack");

function screens(source) {
  return [...source.matchAll(/<Stack\.Screen name="([^"]+)"\s*\/>/g)].map((match) => match[1]);
}
function routeRoot(path) {
  const route = path.replace(/(?:\.(?:web|ios|android|native))?\.[jt]sx?$/, "");
  return route.startsWith("(tabs)/") ? "(tabs)" : route;
}
const protectedNames = screens(protectedStack[1]);
const publicNames = screens(hostStack.replace(protectedStack[0], ""));
const files = readdirSync(appDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.[jt]sx?$/.test(entry.name) && !entry.name.startsWith("_"))
  .map((entry) => relative(appDir, resolve(entry.parentPath, entry.name)).split(sep).join("/"));

function assertRoutes(paths) {
  const required = [...new Set(paths.map(routeRoot))].sort();
  assert.deepEqual([...publicNames, ...protectedNames].sort(), required,
    "Every app route must be classified exactly once under the public or protected root");
}

test("the account gate classifies every route and exposes only sign-in", () => {
  assert.deepEqual(publicNames, ["sign-in"]);
  assert.ok(protectedNames.includes("(tabs)"), "Tab children must inherit the protected parent");
  assertRoutes(files);
});
test("an unclassified new root page fails closed in validation", () => {
  assert.throws(() => assertRoutes([...files, "new-root-screen.tsx"]), { name: "AssertionError" });
  assert.throws(() => assertRoutes([...files, "+not-found.tsx"]), { name: "AssertionError" });
});
test("a tab addition and platform-specific tab aliases inherit the tab guard", () => {
  assertRoutes([...files, "(tabs)/new-tab.tsx", "(tabs)/new-tab.ios.tsx"]);
});
