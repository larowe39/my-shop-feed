import assert from "node:assert/strict";
import test from "node:test";
import { catalogTradeItemForms } from "../lib/catalogTradeItemCode.ts";

test("retail code formats retain leading zeros and accept equivalent padded storage", () => {
  assert.deepEqual(catalogTradeItemForms("0 12345-67890 5"), ["012345678905", "00012345678905", "0012345678905"]);
  assert.deepEqual(catalogTradeItemForms("96385074"), ["96385074", "00000096385074", "000096385074", "0000096385074"]);
  assert.deepEqual(catalogTradeItemForms("4006381333931"), ["4006381333931", "04006381333931"]);
  assert.deepEqual(catalogTradeItemForms("10012345678902"), ["10012345678902"]);
});

test("invalid checks, punctuation, model text and placeholder zeros are not product identifiers", () => {
  for (const value of ["012345678904", "item 012345678905", "012345678905 extra", "012345678905\n", "00000000", "1234", "012345678905.0"]) {
    assert.deepEqual(catalogTradeItemForms(value), []);
  }
});
