import assert from "node:assert/strict";
import test from "node:test";
import { cashBook, stockMovementReport } from "./reports";

test("stock report falls back to the item reorder level", () => {
  const rows = stockMovementReport(
    [{ itemId: "i1", location: "Main", quantity: 2, unitCostMinor: 100, reorderLevel: 0 }],
    [{ itemId: "i1", location: "Main", direction: "in", quantity: 2, unitCostMinor: 100, date: "2026-11-25", reference: "GRN-1" }],
    [{ id: "i1", name: "Everpack Carton", reorderLevel: 5 }],
  );
  assert.equal(rows[0].name, "Everpack Carton");
  assert.equal(rows[0].reorderLevel, 5);
});

test("cash and bank running balance follows the displayed row order", () => {
  const rows = cashBook(
    [
      {
        id: "v1",
        number: "RV-1",
        type: "receipt",
        date: "2026-11-30",
        narration: "Cash received",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 5000,
        lines: [{ accountId: "cash", debitMinor: 5000, creditMinor: 0 }],
        totalDebitMinor: 5000,
        totalCreditMinor: 5000,
        status: "posted",
      },
      {
        id: "v2",
        number: "PMT-1",
        type: "payment",
        date: "2026-11-30",
        narration: "Cash paid",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 1000,
        lines: [{ accountId: "cash", debitMinor: 0, creditMinor: 1000 }],
        totalDebitMinor: 1000,
        totalCreditMinor: 1000,
        status: "posted",
      },
    ] as never,
    [{ id: "cash", code: "1000", name: "Cash", openingBalanceMinor: 1000 } as never],
  );
  assert.deepEqual(
    rows.map((row) => [row.voucherNumber, row.balanceMinor]),
    [
      ["PMT-1", 0],
      ["RV-1", 5000],
    ],
  );
});

test("cash and bank book keeps a running balance per account", () => {
  const rows = cashBook(
    [
      {
        id: "v1",
        number: "RV-1",
        type: "receipt",
        date: "2026-11-30",
        narration: "Cash received",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 5000,
        lines: [{ accountId: "cash", debitMinor: 5000, creditMinor: 0 }],
        totalDebitMinor: 5000,
        totalCreditMinor: 5000,
        status: "posted",
      },
      {
        id: "v2",
        number: "PMT-1",
        type: "payment",
        date: "2026-11-30",
        narration: "Bank paid",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 2000,
        lines: [{ accountId: "bank", debitMinor: 0, creditMinor: 2000 }],
        totalDebitMinor: 2000,
        totalCreditMinor: 2000,
        status: "posted",
      },
    ] as never,
    [
      { id: "cash", code: "1000", name: "Cash", openingBalanceMinor: 1000 } as never,
      { id: "bank", code: "1100", name: "Bank", openingBalanceMinor: 8000 } as never,
    ],
  );
  const cash = rows.find((row) => row.account === "Cash");
  const bank = rows.find((row) => row.account === "Bank");
  assert.equal(cash?.cashInMinor, 5000);
  assert.equal(cash?.balanceMinor, 6000);
  assert.equal(bank?.cashOutMinor, 2000);
  assert.equal(bank?.balanceMinor, 6000);
});
