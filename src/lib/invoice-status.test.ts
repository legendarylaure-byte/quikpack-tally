import assert from "node:assert/strict";
import test from "node:test";
import { canChangeInvoiceStatus, prepareInvoicePatch } from "./invoice-status";

test("invoice status moves forward only", () => {
  assert.equal(canChangeInvoiceStatus("draft", "sent"), true);
  assert.equal(canChangeInvoiceStatus("sent", "paid"), true);
  assert.equal(canChangeInvoiceStatus("paid", "void"), false);
  assert.equal(canChangeInvoiceStatus("void", "paid"), false);
  assert.equal(canChangeInvoiceStatus("sent", "draft"), false);
});

test("payments must go through the full-payment route", () => {
  const result = prepareInvoicePatch(
    { status: "sent", totalMinor: 12345 },
    { status: "paid", amountPaidMinor: 1 },
  );

  assert.match(result.error ?? "", /Record full payment/);
  assert.equal(result.patch, undefined);
});

test("status transitions cannot be bypassed", () => {
  const result = prepareInvoicePatch(
    { status: "void", totalMinor: 12345 },
    { status: "sent" },
  );

  assert.match(result.error ?? "", /Cannot change invoice/);
});
