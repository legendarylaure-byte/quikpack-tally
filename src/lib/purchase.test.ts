import assert from "node:assert/strict";
import test from "node:test";
import type { Voucher } from "./domain";
import {
  calculatePurchase,
  filterPurchaseRows,
  prepareVoucherPurchaseMeta,
  purchasePaymentTotal,
  purchaseReturnTotal,
  purchaseRows,
  purchaseStatus,
} from "./purchase";

const lines = [
  { itemId: "i1", quantity: 10, unitCostMinor: 1000, taxCategory: "standard" as const },
];

test("purchase tax is calculated from effective tax rates", () => {
  const totals = calculatePurchase(
    lines,
    "2026-11-30",
    [
      { name: "vat", rate: 0.1, effectiveFrom: "2026-01-01" },
      { name: "nhil", rate: 0.02, effectiveFrom: "2026-01-01" },
      { name: "getfund", rate: 0.025, effectiveFrom: "2026-01-01" },
    ],
    false,
  );
  assert.equal(totals.grossMinor, 10000);
  assert.equal(totals.subtotalMinor, 10000);
  assert.equal(totals.totalTaxMinor, 1450);
  assert.equal(totals.totalMinor, 11450);
});

test("tax-inclusive purchase keeps the entered total and backs out tax", () => {
  const totals = calculatePurchase(lines, "2026-11-30", [], true);
  assert.equal(totals.totalMinor, 10000);
  assert.ok(totals.subtotalMinor < totals.grossMinor);
  assert.equal(totals.subtotalMinor + totals.totalTaxMinor, totals.totalMinor);
});

test("generic voucher metadata rejects purchase links", () => {
  assert.throws(
    () => prepareVoucherPurchaseMeta({ purchaseVoucherId: "pv1" }, "payment"),
    /Use Pay supplier/,
  );
});

test("purchase list derives paid and status from linked payment vouchers", () => {
  const purchase = {
    id: "pv1",
    number: "PV-202611-0001",
    type: "purchase",
    date: "2026-11-30",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 10000,
    lines: [],
    totalDebitMinor: 10000,
    totalCreditMinor: 10000,
    status: "posted",
    partyId: "p1",
    supplierInvoiceNumber: "SUP-9",
  } as Voucher;
  const payment = {
    id: "pmt1",
    number: "PMT-202611-0001",
    type: "payment",
    date: "2026-11-30",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 4000,
    lines: [],
    totalDebitMinor: 4000,
    totalCreditMinor: 4000,
    status: "posted",
    partyId: "p1",
    purchaseVoucherId: "pv1",
  } as Voucher;
  const rows = purchaseRows([purchase, payment], [{ id: "p1", name: "Everpack Limited" }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].supplier, "Everpack Limited");
  assert.equal(rows[0].reference, "SUP-9");
  assert.equal(rows[0].paidMinor, 4000);
  assert.equal(rows[0].balanceMinor, 6000);
  assert.equal(rows[0].status, "Partially paid");
  assert.equal(purchasePaymentTotal([payment], "other"), 0);

  const [filtered] = filterPurchaseRows(rows, {
    supplierId: "p1",
    fromDate: "2026-11-30",
    toDate: "2026-11-30",
  });
  assert.equal(filtered.number, "PV-202611-0001");
  assert.equal(
    filterPurchaseRows(rows, { fromDate: "2026-12-01" }).length,
    0,
  );
});

test("purchase returns reduce the payable balance and change the status", () => {
  const purchase = {
    id: "pv2",
    number: "PV-2",
    type: "purchase",
    date: "2026-11-30",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 10_000,
    lines: [],
    totalDebitMinor: 10_000,
    totalCreditMinor: 10_000,
    status: "posted",
  } as Voucher;
  const debitNote = {
    id: "dn1",
    number: "DN-1",
    type: "debitNote",
    date: "2026-12-01",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 4000,
    lines: [],
    totalDebitMinor: 4000,
    totalCreditMinor: 4000,
    status: "posted",
    sourceDocumentType: "purchase",
    sourceDocumentId: "pv2",
    returnLines: [
      {
        sourceLineIndex: 0,
        itemId: "i1",
        description: "Carton",
        quantity: 1,
        unitPriceMinor: 4000,
        taxCategory: "standard",
        taxableMinor: 4000,
        vatMinor: 0,
        nhilMinor: 0,
        getfundMinor: 0,
        totalMinor: 4000,
      },
    ],
  } as Voucher;
  const [row] = purchaseRows([purchase, debitNote], []);
  assert.equal(row.returnedMinor, 4000);
  assert.equal(row.balanceMinor, 6000);
  assert.equal(row.status, "Partially returned");
  assert.equal(purchaseStatus(10_000, 0, 10_000), "Fully returned");
  assert.equal(purchaseReturnTotal([debitNote], "pv2"), 4000);
});
