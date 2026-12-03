import assert from "node:assert/strict";
import test from "node:test";
import { buildInvoicePdfColumns } from "./pdf-layout";

test("invoice PDF amount column stays inside the page", () => {
  const pageWidth = 210;
  const margin = 14;
  const columns = buildInvoicePdfColumns(pageWidth, "GHS", margin);
  const amount = columns.find((column) => column.key === "amount");

  assert.ok(amount);
  assert.equal(amount.x + amount.width, pageWidth - margin);
  assert.ok((columns.find((column) => column.key === "description")?.width ?? 0) > 70);
});

test("invoice PDF marks the amount column when prices include tax", () => {
  const columns = buildInvoicePdfColumns(210, "GHS", 14, true);
  assert.equal(columns.find((column) => column.key === "amount")?.label, "Amount incl. tax");
});
