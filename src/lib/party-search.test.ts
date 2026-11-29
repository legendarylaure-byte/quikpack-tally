import assert from "node:assert/strict";
import test from "node:test";
import type { InvoicePartyOption } from "./invoice-options";
import { filterInvoiceParties } from "./party-search";

const parties: InvoicePartyOption[] = [
  {
    id: "p1",
    name: "Ama Serwaa",
    phone: "0244123456",
    email: "ama@example.com",
    address: "12 Accra Road",
    tin: "T-123",
    customFields: { region: "Greater Accra" },
  },
  {
    id: "p2",
    name: "Kofi Mensah",
    phone: "0201112233",
    email: "kofi@example.com",
    billingAddress: "8 Kumasi Road",
    tin: "T-999",
  },
];

test("smart search matches all stored customer fields", () => {
  assert.deepEqual(filterInvoiceParties(parties, "ama").map((party) => party.id), ["p1"]);
  assert.deepEqual(filterInvoiceParties(parties, "accra").map((party) => party.id), ["p1"]);
  assert.deepEqual(filterInvoiceParties(parties, "T-999").map((party) => party.id), ["p2"]);
  assert.deepEqual(filterInvoiceParties(parties, "kofi@example").map((party) => party.id), ["p2"]);
  assert.deepEqual(filterInvoiceParties(parties, "greater accra").map((party) => party.id), ["p1"]);
  assert.deepEqual(filterInvoiceParties(parties, "region").map((party) => party.id), ["p1"]);
});

test("smart search ignores phone formatting", () => {
  assert.deepEqual(
    filterInvoiceParties(parties, "0244 123 456").map((party) => party.id),
    ["p1"],
  );
  assert.deepEqual(filterInvoiceParties(parties, "020-111-2233").map((party) => party.id), ["p2"]);
});

test("empty query returns the full list", () => {
  assert.equal(filterInvoiceParties(parties, "  ").length, parties.length);
});
