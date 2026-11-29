import assert from "node:assert/strict";
import test from "node:test";
import { prepareMasterImportRows } from "./master-import";

test("prepares item rows with aliases and safe defaults", () => {
  const [row] = prepareMasterImportRows("items", [
    {
      sku: "EP-1",
      name: "Tissues",
      unit: "pack",
      taxcategory: "Zero-Rated",
      saleprice: "GH₵ 45.00",
      costprice: "30",
      reorderlevel: "12",
      trackstock: "false",
    },
  ]);

  assert.deepEqual(row, {
    sku: "EP-1",
    name: "Tissues",
    barcode: "",
    unit: "pack",
    taxCategory: "zeroRated",
    salePriceMinor: 4500,
    purchasePriceMinor: 3000,
    reorderLevel: 12,
    location: "",
    trackStock: false,
    resellable: true,
    description: "",
    customFields: "",
  });
});

test("prepares party rows with defaults", () => {
  const [row] = prepareMasterImportRows("parties", [
    {
      name: "Ama Serwaa",
      type: "supplier",
      contact: "Kofi",
      mobile: "0240000000",
      tin: "C001",
      currency: "usd",
      creditlimit: "1,000.00",
      paymentterms: "30",
    },
  ]);

  assert.deepEqual(row, {
    name: "Ama Serwaa",
    nameKey: "ama serwaa",
    type: "supplier",
    contactPerson: "Kofi",
    email: "",
    phone: "0240000000",
    address: "",
    billingAddress: "",
    shippingAddress: "",
    tin: "C001",
    currency: "USD",
    creditLimitMinor: 100000,
    paymentTermsDays: 30,
    customFields: "",
  });
});

test("prepares party addresses with billing and shipping fallbacks", () => {
  const [first, second] = prepareMasterImportRows("parties", [
    {
      name: "Kofi Mensah",
      address: "12 Accra Road",
      shippingaddress: "Warehouse 4",
    },
    {
      name: "Ama Serwaa",
      billingaddress: "8 Kumasi Road",
    },
  ]);

  assert.equal(first.billingAddress, "12 Accra Road");
  assert.equal(first.shippingAddress, "Warehouse 4");
  assert.equal(second.billingAddress, "8 Kumasi Road");
  assert.equal(second.shippingAddress, "8 Kumasi Road");
});

test("rejects invalid master rows", () => {
  assert.throws(
    () => prepareMasterImportRows("items", [{ sku: "", name: "Tissues" }]),
    /Row 2 needs a SKU and name/,
  );
  assert.throws(
    () => prepareMasterImportRows("parties", [{ name: "Ama", type: "agent" }]),
    /Row 2 has an invalid party type/,
  );
});
