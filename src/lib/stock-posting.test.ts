import assert from "node:assert/strict";
import test from "node:test";
import { applyStockMovement, StockPostingError } from "./stock-posting";

const movement = {
  itemId: "i1",
  location: "Main",
  date: "2026-11-29",
};

test("manual stock movement applies weighted cost and blocks overselling", () => {
  assert.deepEqual(
    applyStockMovement(10, 100, { ...movement, direction: "in", quantity: 10, unitCostMinor: 300 }),
    { quantity: 20, unitCostMinor: 200 },
  );
  assert.deepEqual(
    applyStockMovement(10, 100, { ...movement, direction: "out", quantity: 4, unitCostMinor: 0 }),
    { quantity: 6, unitCostMinor: 100 },
  );
  assert.throws(
    () =>
      applyStockMovement(2, 100, {
        ...movement,
        direction: "out",
        quantity: 3,
        unitCostMinor: 0,
      }),
    StockPostingError,
  );
});
