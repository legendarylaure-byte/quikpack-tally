import assert from "node:assert/strict";
import test from "node:test";
import { movementSource, stockCardSummary } from "./inventory-history";
import type { StockMovement } from "./domain";

function move(
  id: string,
  date: string,
  direction: "in" | "out",
  quantity: number,
  unitCostMinor: number,
  reference: string,
  itemId = "ra90",
): StockMovement {
  return {
    id,
    itemId,
    location: "Main",
    direction,
    quantity,
    unitCostMinor,
    date,
    reference,
  };
}

const movements: StockMovement[] = [
  move("1", "2026-01-01", "in", 2, 1000, "Stock received"),
  move("2", "2026-01-05", "in", 4, 1500, "Voucher PV-202601-0001"),
  move("3", "2026-01-10", "out", 1, 1500, "Voucher SV-202601-0001"),
  move("4", "2026-01-12", "in", 1, 1500, "Voucher CN-202601-0001"),
  move("5", "2026-01-15", "out", 1, 1500, "Voucher DN-202601-0001"),
];

test("movement source is read from the voucher reference prefix", () => {
  assert.equal(movementSource("Voucher PV-202601-0001"), "Purchase");
  assert.equal(movementSource("Voucher SV-202601-0001"), "Sale");
  assert.equal(movementSource("Voucher CN-202601-0001"), "Credit note");
  assert.equal(movementSource("Voucher DN-202601-0001"), "Debit note");
  assert.equal(movementSource("Stock received"), "Adjustment");
});

test("stock card separates opening, purchases, sales and returns", () => {
  const summary = stockCardSummary(movements, "ra90", "Main", "2026-01-05", "2026-01-15");
  assert.deepEqual(summary.opening, { quantity: 2, valueMinor: 2000 });
  assert.deepEqual(summary.purchase, { quantity: 4, valueMinor: 6000 });
  assert.deepEqual(summary.sale, { quantity: -1, valueMinor: -1500 });
  assert.deepEqual(summary.creditNote, { quantity: 1, valueMinor: 1500 });
  assert.deepEqual(summary.debitNote, { quantity: -1, valueMinor: -1500 });
  assert.deepEqual(summary.closing, { quantity: 5, valueMinor: 6500 });
});

test("stock card closing includes opening when a date range is used", () => {
  const all = stockCardSummary(movements, "ra90", "Main");
  const range = stockCardSummary(movements, "ra90", "Main", "2026-01-05");
  assert.deepEqual(all.closing, range.closing);
  assert.deepEqual(all.opening, { quantity: 0, valueMinor: 0 });
});
