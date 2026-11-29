import assert from "node:assert/strict";
import test from "node:test";
import {
  invoiceQuickAddRecord,
  prepareInvoiceQuickAdd,
} from "./invoice-quick-add";

test("quick-add customer defaults to a customer party", () => {
  const result = prepareInvoiceQuickAdd({ kind: "customer", name: "  Ama Serwaa  " });
  assert.equal(result.collection, "parties");
  assert.equal(result.name, "Ama Serwaa");
  assert.deepEqual(result.data, {
    name: "Ama Serwaa",
    nameKey: "ama serwaa",
    type: "customer",
    currency: "GHS",
    creditLimitMinor: 0,
    paymentTermsDays: 0,
  });
});

test("created quick-add party is returned from the submitted details", () => {
  const prepared = prepareInvoiceQuickAdd({
    kind: "customer",
    name: "New Customer",
    billingAddress: "Accra",
    tin: "T-9",
  });
  assert.deepEqual(invoiceQuickAddRecord(prepared, "party-1"), {
    id: "party-1",
    name: "New Customer",
    nameKey: "new customer",
    type: "customer",
    currency: "GHS",
    creditLimitMinor: 0,
    paymentTermsDays: 0,
    address: "Accra",
    billingAddress: "Accra",
    shippingAddress: "Accra",
    tin: "T-9",
  });
});

test("quick-add item uses safe defaults and an explicit sale price", () => {
  const result = prepareInvoiceQuickAdd({
    kind: "item",
    name: "A4 tissues",
    salePriceMinor: "45.00",
    taxCategory: "standard",
  });
  assert.equal(result.collection, "items");
  assert.equal(result.data.sku, "A4-TISSUES");
  assert.equal(result.data.unit, "piece");
  assert.equal(result.data.salePriceMinor, 4500);
  assert.equal(result.data.taxCategory, "standard");
  assert.equal(result.data.trackStock, false);
});

test("quick-add customer saves full contact details with address fallbacks", () => {
  const result = prepareInvoiceQuickAdd({
    kind: "customer",
    name: "  Ama Serwaa  ",
    address: "12 Accra Road",
    shippingAddress: "Warehouse 4",
    tin: "T-123",
    email: "ama@example.com",
    phone: "0244 123 456",
    currency: "usd",
    type: "both",
    paymentTermsDays: "30",
  });
  assert.deepEqual(result.data, {
    name: "Ama Serwaa",
    nameKey: "ama serwaa",
    type: "both",
    currency: "USD",
    creditLimitMinor: 0,
    paymentTermsDays: 30,
    address: "12 Accra Road",
    billingAddress: "12 Accra Road",
    shippingAddress: "Warehouse 4",
    tin: "T-123",
    email: "ama@example.com",
    phone: "0244 123 456",
  });
});

test("quick-add records the selected party type", () => {
  const customer = prepareInvoiceQuickAdd({
    kind: "customer",
    name: "Customer One",
    type: "customer",
  });
  const supplier = prepareInvoiceQuickAdd({
    kind: "customer",
    name: "Supplier One",
    type: "supplier",
  });
  assert.equal(customer.data.type, "customer");
  assert.equal(supplier.data.type, "supplier");
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "customer", name: "Ama", type: "other" }),
    /party type/i,
  );
});

test("quick-add rejects bad customer details", () => {
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "customer", name: "Ama", email: "bad" }),
    /email/i,
  );
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "customer", name: "Ama", currency: "EUR" }),
    /currency/i,
  );
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "customer", name: "Ama", paymentTermsDays: 500 }),
    /payment terms/i,
  );
});

test("quick-add rejects missing names, bad prices and invalid categories", () => {
  assert.throws(() => prepareInvoiceQuickAdd({ kind: "customer", name: "   " }), /name/i);
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "item", name: "Tea", salePriceMinor: "oops" }),
    /amount/i,
  );
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "item", name: "Tea", taxCategory: "bad" }),
    /tax category/i,
  );
  assert.throws(() => prepareInvoiceQuickAdd({ kind: "other", name: "Tea" }), /choose/i);
});
