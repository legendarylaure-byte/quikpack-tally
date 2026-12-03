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

test("tax-inclusive invoice backs tax out of subtotal without changing the total", () => {
  const totals = computeInvoice(
    [
      {
        description: "Inclusive line",
        quantity: 10,
        unitPriceMinor: 12000,
        taxCategory: "standard",
        priceIncludesTax: true,
      },
    ],
    DEFAULT_TAX_RATES,
  );

  assert.equal(totals.totalMinor, 120000);
  assert.ok(totals.subtotalMinor < totals.totalMinor);
  assert.equal(totals.subtotalMinor + totals.totalTaxMinor, totals.totalMinor);
  assert.equal(totals.lines[0].lineTotalMinor, totals.totalMinor);
});

test("tax-exclusive invoice adds tax on top of the subtotal", () => {
  const totals = computeInvoice(
    [
      {
        description: "Exclusive line",
        quantity: 2,
        unitPriceMinor: 5000,
        taxCategory: "standard",
      },
    ],
    DEFAULT_TAX_RATES,
  );

  assert.equal(totals.subtotalMinor, 10000);
  assert.equal(totals.totalMinor, totals.subtotalMinor + totals.totalTaxMinor);
  assert.ok(totals.totalMinor > totals.subtotalMinor);
  assert.equal(totals.lines[0].lineTotalMinor, 10000);
});
