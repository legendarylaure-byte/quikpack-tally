import assert from "node:assert/strict";
import test from "node:test";
import {
  waybillCustomerFromParty,
  waybillCustomerLines,
  waybillPostedDate,
  waybillSearchReference,
} from "./waybill";

test("waybill customer details come from party fields only", () => {
  const customer = waybillCustomerFromParty({
    name: "Kumasi Hotel Supply",
    contactPerson: "Ama Serwaa",
    billingAddress: "12 Accra Road",
    shippingAddress: "8 Kumasi Road",
    tin: "C0068105959",
    phone: "024 000 0000",
    email: "accounts@example.com",
  });
  assert.deepEqual(waybillCustomerLines(customer!), [
    "Kumasi Hotel Supply",
    "Contact: Ama Serwaa",
    "Billing address: 12 Accra Road",
    "Shipping address: 8 Kumasi Road",
    "TIN: C0068105959",
    "Phone: 024 000 0000",
    "Email: accounts@example.com",
  ]);
});

test("waybill customer falls back across party address fields but never invoice snapshots", () => {
  const customer = waybillCustomerFromParty({ name: "Ama", address: "Main Street" });
  assert.equal(customer?.billingAddress, "Main Street");
  assert.equal(customer?.shippingAddress, "Main Street");
  assert.equal(waybillCustomerFromParty(null), null);
});

test("posted date prefers approval time and never falls back to invoice date", () => {
  assert.notEqual(
    waybillPostedDate({ waybillApprovedAt: "2026-12-01T10:30:00.000Z" }),
    "—",
  );
  assert.equal(
    waybillPostedDate({ waybillGeneratedAt: "2026-12-01T10:30:00.000Z" }),
    waybillPostedDate({ waybillApprovedAt: "2026-12-01T10:30:00.000Z" }),
  );
  assert.equal(waybillPostedDate({}), "—");
});

test("search reference keeps invoice number hidden from the printed waybill", () => {
  assert.equal(waybillSearchReference({ waybillInvoiceRef: "INV-1", number: "OLD" } as never), "INV-1");
  assert.equal(waybillSearchReference({ number: "INV-2" } as never), "INV-2");
});
