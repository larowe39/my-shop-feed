import { resolveListingDepartment } from "../constants/categories.ts";

type DepartmentLabels = { slug?: unknown; name?: unknown };

function inferDepartment(labels?: DepartmentLabels) {
  const slug = typeof labels?.slug === "string" ? resolveListingDepartment(labels.slug)?.id : undefined;
  const name = typeof labels?.name === "string" ? resolveListingDepartment(labels.name)?.id : undefined;
  if (slug && name && slug !== name) return null;
  return slug ?? name;
}

// A direct category can be incomplete, but explicit disagreement should not
// be hidden by a fallback. Leave the creator's manual category alone instead.
export function resolveUploadCatalogDepartment(direct?: DepartmentLabels, family?: DepartmentLabels): string | null {
  const directDepartment = inferDepartment(direct);
  if (directDepartment !== undefined) return directDepartment;
  return inferDepartment(family) ?? null;
}
