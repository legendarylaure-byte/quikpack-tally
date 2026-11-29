import assert from "node:assert/strict";
import test from "node:test";
import {
  invoicePartyFallback,
  isInvoiceCustomerParty,
  resolveInvoiceBranding,
} from "./invoice-party";

test("invoice party fallback uses separate addresses with legacy address as default", () => {
  const result = invoicePartyFallback({
    name: "Ama Serwaa",
    address: "12 Accra Road",
    shippingAddress: "Warehouse 4",
    tin: "T-123",
    email: "ama@example.com",
    phone: "0244123456",
  });
  assert.deepEqual(result, {
    billTo: "12 Accra Road",
    shipTo: "Warehouse 4",
    clientBranding: {
      name: "Ama Serwaa",
      address: "12 Accra Road",
      tin: "T-123",
      email: "ama@example.com",
      phone: "0244123456",
    },
  });
});

test("supplier-only parties cannot be used as invoice customers", () => {
  assert.equal(isInvoiceCustomerParty({ type: "customer" }), true);
  assert.equal(isInvoiceCustomerParty({ type: "both" }), true);
  assert.equal(isInvoiceCustomerParty({ type: "supplier" }), false);
});

test("no party means no fallback", () => {
  assert.equal(invoicePartyFallback(null), null);
});

test("explicitly cleared branding skips the party fallback", () => {
  const fallback = invoicePartyFallback({ name: "Ama Serwaa", tin: "T-123" });
  assert.deepEqual(resolveInvoiceBranding(null, fallback?.clientBranding ?? null), {});
});

test("blank branding uses party fallback and rejects a nameless result", () => {
  const fallback = invoicePartyFallback({ name: "Ama Serwaa", tin: "T-123" });
  assert.deepEqual(resolveInvoiceBranding(undefined, fallback?.clientBranding ?? null), {
    branding: {
      name: "Ama Serwaa",
      address: "",
      tin: "T-123",
      email: "",
      phone: "",
      logoUrl: "",
    },
  });
  assert.deepEqual(resolveInvoiceBranding({ name: "" }, null), {
    error: "Client branding needs a name.",
  });
});

test("edited branding keeps intentionally blank fields", () => {
  const fallback = invoicePartyFallback({ name: "Ama Serwaa", tin: "T-123" });
  assert.deepEqual(
    resolveInvoiceBranding({ name: "Ama Ltd", address: "" }, fallback?.clientBranding ?? null),
    {
      branding: {
        name: "Ama Ltd",
        address: "",
        tin: "",
        email: "",
        phone: "",
        logoUrl: "",
      },
    },
  );
});
