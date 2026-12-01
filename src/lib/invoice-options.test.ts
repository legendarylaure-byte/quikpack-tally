import assert from "node:assert/strict";
import test from "node:test";
import { invoiceOptions } from "./invoice-options";

test("invoice options expose searchable customer fields and exclude suppliers", () => {
  const result = invoiceOptions(
    [
      {
        id: "p2",
        name: "Ama",
        type: "customer",
        phone: "0240000000",
        address: "12 Accra Road",
        billingAddress: "12 Accra Road",
        tin: "T-1",
        paymentTermsDays: 14,
        customFields: { region: "Greater Accra" },
      },
      { id: "p1", name: "Kofi", type: "both" },
      { id: "p3", name: "Supplier Only", type: "supplier" },
    ],
    [
      {
        id: "i2",
        name: "Zoom",
        sku: "ZM-1",
        unit: "pack",
        salePriceMinor: 5000,
        taxCategory: "standard",
        purchasePriceMinor: 100,
      },
      { id: "i1", name: "Ama", salePriceMinor: "bad" },
    ],
    [
      { id: "t2", name: "vat", rate: 0.125, effectiveFrom: "2026-01-01", createdBy: "x" },
      { id: "t1", name: "vat", rate: 0.15, effectiveFrom: "2025-01-01", note: "old" },
    ],
  );

  assert.deepEqual(result.parties, [
    {
      id: "p2",
      name: "Ama",
      type: "customer",
      phone: "0240000000",
      address: "12 Accra Road",
      billingAddress: "12 Accra Road",
      tin: "T-1",
      paymentTermsDays: 14,
      customFields: { region: "Greater Accra" },
    },
    { id: "p1", name: "Kofi", type: "both" },
  ]);
  assert.deepEqual(result.items, [
    { id: "i1", name: "Ama", salePriceMinor: 0, taxCategory: "standard" },
    {
      id: "i2",
      name: "Zoom",
      sku: "ZM-1",
      unit: "pack",
      salePriceMinor: 5000,
      purchasePriceMinor: 100,
      taxCategory: "standard",
    },
  ]);
  assert.deepEqual(result.taxRates, [
    { name: "vat", rate: 0.15, effectiveFrom: "2025-01-01", note: "old" },
    { name: "vat", rate: 0.125, effectiveFrom: "2026-01-01" },
  ]);
  assert.ok(!JSON.stringify(result.taxRates).includes("createdBy"));
});
