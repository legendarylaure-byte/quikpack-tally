import assert from "node:assert/strict";
import type { DocumentReference } from "firebase-admin/firestore";
import test from "node:test";
import type { VoucherItemLine } from "./domain";
import { applyStockLine, type StockState } from "./voucher-posting";

function state(quantity: number, unitCostMinor = 100): StockState {
  return {
    ref: {} as DocumentReference,
    data: {},
    quantity,
    unitCostMinor,
    reorderLevel: 0,
    exists: true,
  };
}

const line = (overrides: Partial<VoucherItemLine> = {}): VoucherItemLine => ({
  itemId: "item-1",
  location: "Main",
  direction: "in",
  quantity: 2,
  unitCostMinor: 200,
  ...overrides,
});

test("purchase lines increase stock and weight the average cost", () => {
  const stock = state(2, 100);
  applyStockLine(stock, line());
  assert.equal(stock.quantity, 4);
  assert.equal(stock.unitCostMinor, 150);
});

test("sales lines cannot oversell stock", () => {
  const stock = state(1);
  assert.throws(
    () => applyStockLine(stock, line({ direction: "out", quantity: 2 })),
    /Only 1 units are available/,
  );
});
