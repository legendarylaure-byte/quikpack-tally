import assert from "node:assert/strict";
import test from "node:test";
import { InvoicePaymentError, planFullPayment } from "./invoice-payment";

test("full payment records only the remaining balance", () => {
  const plan = planFullPayment(
    { status: "sent", totalMinor: 100_000, exchangeRate: 1 },
    40_000,
  );
  assert.equal(plan.amountMinor, 60_000);
  assert.equal(plan.amountPaidMinor, 100_000);
  assert.equal(plan.baseAmountGhsMinor, 60_000);
});

test("full payment converts the remaining balance at the stored GHS-base rate", () => {
  const plan = planFullPayment(
    { status: "sent", totalMinor: 10_000, exchangeRate: 0.084 },
    0,
  );
  assert.equal(plan.amountMinor, 10_000);
  assert.equal(plan.baseAmountGhsMinor, 119_048);
});

test("credit notes reduce the amount that full payment can collect", () => {
  const plan = planFullPayment(
    { status: "sent", totalMinor: 100_000, exchangeRate: 1 },
    0,
    20_000,
  );
  assert.equal(plan.amountMinor, 80_000);
  assert.equal(plan.baseAmountGhsMinor, 80_000);
  assert.throws(
    () =>
      planFullPayment(
        { status: "sent", totalMinor: 100_000, exchangeRate: 1 },
        0,
        100_000,
      ),
    InvoicePaymentError,
  );
});

test("paid and void invoices cannot be paid again", () => {
  assert.throws(
    () => planFullPayment({ status: "paid", totalMinor: 100_000, exchangeRate: 1 }, 100_000),
    InvoicePaymentError,
  );
  assert.throws(
    () => planFullPayment({ status: "void", totalMinor: 100_000, exchangeRate: 1 }, 0),
    InvoicePaymentError,
  );
});
