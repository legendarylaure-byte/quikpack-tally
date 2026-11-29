import assert from "node:assert/strict";
import test from "node:test";
import {
  allocateNumber,
  formatNumber,
  numberKey,
  numberPeriod,
  safePrefix,
} from "./numbering";

test("document numbers use a safe prefix and monthly period", () => {
  assert.equal(numberPeriod("2026-11-29"), "202611");
  assert.equal(safePrefix(" inv-01 "), "INV01");
  assert.equal(formatNumber("INV", "202611", 7), "INV-202611-0007");
  assert.equal(numberKey("invoices", "INV", "202611"), "invoices:INV:202611");
});

test("allocator skips numbers that already exist and stores the final value", async () => {
  const used = new Set(["INV-202611-0002"]);
  let stored = 1;
  let writes = 0;

  const number = await allocateNumber("INV", "202611", {
    read: async () => stored,
    exists: async (candidate) => used.has(candidate),
    write: async (value) => {
      stored = value;
      writes += 1;
    },
  });

  assert.equal(number, "INV-202611-0003");
  assert.equal(stored, 3);
  assert.equal(writes, 1);
});
