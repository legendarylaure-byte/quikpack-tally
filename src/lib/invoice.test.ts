import assert from "node:assert/strict";
import test from "node:test";
import { computeInvoice } from "./invoice";
import { DEFAULT_TAX_RATES } from "./tax";

test("invoice lines omit empty item references so Firestore accepts them", () => {
  const totals = computeInvoice(
    [
      {
        description: "Manual line",
        quantity: 1,
        unitPriceMinor: 100,
        taxCategory: "zeroRated",
      },
    ],
    DEFAULT_TAX_RATES,
  );

  assert.equal("itemId" in totals.lines[0], false);
  assert.equal("sku" in totals.lines[0], false);
  assert.equal(totals.lines[0].description, "Manual line");
});
