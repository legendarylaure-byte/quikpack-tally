import assert from "node:assert/strict";
import test from "node:test";
import {
  invoiceQuickAddRecord,
  normalizeTin,
  prepareInvoiceQuickAdd,
  prepareSupplierQuickAdd,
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
    tinKey: "T9",
  });
});

test("quick-add item requires identity fields and uses safe price defaults", () => {
  const result = prepareInvoiceQuickAdd({
    kind: "item",
    name: "A4 tissues",
    sku: "A4-01",
    unit: "pack",
    purchasePriceMinor: "30.00",
    salePriceMinor: "45.00",
    taxCategory: "standard",
  });
  assert.equal(result.collection, "items");
  assert.deepEqual(result.data, {
    sku: "A4-01",
    name: "A4 tissues",
    unit: "pack",
    taxCategory: "standard",
    salePriceMinor: 4500,
    purchasePriceMinor: 3000,
    reorderLevel: 0,
    trackStock: true,
    resellable: true,
  });
  const defaults = prepareInvoiceQuickAdd({
    kind: "item",
    name: "Tea",
    sku: "TEA",
    unit: "piece",
  });
  assert.equal(defaults.data.salePriceMinor, 0);
  assert.equal(defaults.data.purchasePriceMinor, 0);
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
    tinKey: "T123",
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

test("quick-add item rejects missing SKU, unit or negative purchase price", () => {
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "item", name: "Tea", unit: "piece" }),
    /SKU/i,
  );
  assert.throws(
    () => prepareInvoiceQuickAdd({ kind: "item", name: "Tea", sku: "TEA" }),
    /unit/i,
  );
  assert.throws(
    () =>
      prepareInvoiceQuickAdd({
        kind: "item",
        name: "Tea",
        sku: "TEA",
        unit: "piece",
        purchasePriceMinor: "-1",
      }),
    /purchase price/i,
  );
});

test("supplier quick-add requires TIN, phone and address and stores a normalized TIN key", () => {
  const result = prepareSupplierQuickAdd({
    kind: "customer",
    name: "Everpack",
    tin: "C-006/8105959",
    phone: "024 000 0000",
    address: "12 Accra Road",
    email: "accounts@example.com",
  });
  assert.equal(result.data.type, "supplier");
  assert.equal(result.data.tinKey, "C0068105959");
  assert.equal(normalizeTin("c-006/8105959"), "C0068105959");

  for (const missing of ["tin", "phone", "address"]) {
    const body: Record<string, unknown> = {
      name: "Everpack",
      tin: "C1",
      phone: "024",
      address: "Accra",
    };
    delete body[missing];
    assert.throws(() => prepareSupplierQuickAdd(body), new RegExp(missing, "i"));
  }
});
