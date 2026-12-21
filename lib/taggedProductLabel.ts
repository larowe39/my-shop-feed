export const validCatalogTagId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

const display = (value: unknown, max: number) => typeof value === "string"
  ? Array.from(value.replace(/[\p{Cc}\p{Cf}]/gu, " ").trim().replace(/\s+/g, " ")).slice(0, max).join("")
  : "";

export function exactTaggedProductLabel(expected: string, payload: unknown) {
  if (!validCatalogTagId(expected) || !payload || typeof payload !== "object") return null;
  const row = payload as { id?: unknown; name?: unknown; model_number?: unknown };
  if (row.id !== expected) return null;
  const name = display(row.name, 112);
  if (!name) return null;
  const model = display(row.model_number, 64);
  return { name, model: model.toLowerCase() === name.toLowerCase() ? "" : model };
}
