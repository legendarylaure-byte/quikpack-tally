import assert from "node:assert/strict";
import test from "node:test";
import { prepareVoucherItemLines, voucherStockDirection } from "./voucher-items";

test("purchase adds stock and sales remove stock", () => {
  assert.equal(voucherStockDirection("purchase"), "in");
  assert.equal(voucherStockDirection("sales"), "out");
  assert.equal(voucherStockDirection("journal"), null);
});

test("voucher item lines use the voucher type for stock direction", () => {
  const lines = prepareVoucherItemLines(
    [{ itemId: "i1", quantity: 3, unitCostMinor: 1250, location: "Main" }],
    "purchase",
  );
  assert.deepEqual(lines, [
    {
      itemId: "i1",
      location: "Main",
      direction: "in",
      quantity: 3,
      unitCostMinor: 1250,
      description: "",
    },
  ]);
});

test("voucher item lines allow fractional return quantities", () => {
  const lines = prepareVoucherItemLines(
    [{ itemId: "i1", quantity: 1.5, unitCostMinor: 300, location: "Main" }],
    "purchase",
  );
  assert.equal(lines[0].quantity, 1.5);
});

test("voucher item lines reject bad values and unsupported types", () => {
  assert.throws(
    () => prepareVoucherItemLines([{ itemId: "i1" }], "journal"),
    /purchase and sales/,
  );
  assert.throws(
    () => prepareVoucherItemLines([{ quantity: 1 }], "sales"),
    /needs an item/,
  );
  assert.throws(
    () => prepareVoucherItemLines([{ itemId: "i1", quantity: 0 }], "sales"),
    /quantity/,
  );
  assert.throws(
    () => prepareVoucherItemLines([{ itemId: "i1", quantity: 1, unitCostMinor: -1 }], "sales"),
    /unit cost/,
  );
});
