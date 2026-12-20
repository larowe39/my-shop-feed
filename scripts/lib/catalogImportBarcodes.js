// Seed files may not know codes acquired separately. They can contribute a
// valid code to an empty field, but never clear or replace an existing code.
const columns = ["upc", "gtin"];

function readCatalogBarcodeFields(record, forms) {
  const fields = {};
  for (const name of columns) {
    const input = record[name];
    if (input === undefined || input === null || (typeof input === "string" && !input.trim())) continue;
    if (typeof input !== "string" || !/^\d+$/.test(input.trim()) || !forms(input.trim()).length) {
      throw new Error(`Invalid ${name.toUpperCase()} in checked-in catalog data. Use its verified digits, or leave the field out.`);
    }
    fields[name] = input.trim();
  }
  return fields;
}

function planCatalogBarcodeAdditions(current, candidate, forms) {
  const row = {};
  const conflicts = [];
  for (const name of columns) {
    if (candidate[name] === undefined) continue;
    const old = current[name];
    const incoming = candidate[name];
    if (old === null || old === undefined) row[name] = incoming;
    else if (old !== incoming && !forms(incoming).includes(old)) conflicts.push(name);
  }
  return { row, conflicts };
}

async function applyEmptyBarcodeAdditions(supabase, table, updates) {
  if (!["catalog_products", "catalog_product_variants"].includes(table)) throw new Error("Not a catalog barcode table.");
  let added = 0, changedSincePlan = 0;
  for (const { id, fields } of updates) {
    for (const field of columns) {
      if (fields[field] === undefined) continue;
      const { data, error } = await supabase.from(table).update({ [field]: fields[field] })
        .eq("id", id).is(field, null).select("id");
      if (error || !Array.isArray(data) || data.length > 1) throw new Error("Could not add a catalog barcode.");
      if (data.length === 1) added++;
      else changedSincePlan++;
    }
  }
  return { added, changedSincePlan };
}

module.exports = { readCatalogBarcodeFields, planCatalogBarcodeAdditions, applyEmptyBarcodeAdditions };
