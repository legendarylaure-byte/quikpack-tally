import assert from "node:assert/strict";
import test from "node:test";
import { autofillFromParty, addDaysToIso } from "./party-autofill";

test("party selection fills invoice, branding, currency and terms", () => {
  const result = autofillFromParty(
    {
      id: "p1",
      name: "Ama Serwaa",
      phone: "0244123456",
      email: "ama@example.com",
      address: "12 Accra Road",
      billingAddress: "12 Accra Road",
      shippingAddress: "Warehouse 4",
      tin: "T-123",
      currency: "USD",
      paymentTermsDays: 30,
    },
    "2026-11-29",
  );

  assert.deepEqual(result, {
    partyId: "p1",
    billTo: "12 Accra Road",
    shipTo: "Warehouse 4",
    brandName: "Ama Serwaa",
    brandAddress: "12 Accra Road",
    brandTin: "T-123",
    brandEmail: "ama@example.com",
    brandPhone: "0244123456",
    currency: "USD",
    exchangeRate: "",
    dueDate: "2026-12-29",
  });
});

test("base currency keeps the default exchange rate", () => {
  const result = autofillFromParty({ id: "p3", name: "Ama", currency: "GHS" }, "2026-11-29");
  assert.equal(result.currency, "GHS");
  assert.equal(result.exchangeRate, "1");
});

test("legacy address is reused when separate addresses are missing", () => {
  const result = autofillFromParty(
    { id: "p2", name: "Kofi", address: "8 Kumasi Road" },
    "2026-11-29",
  );
  assert.equal(result.billTo, "8 Kumasi Road");
  assert.equal(result.shipTo, "8 Kumasi Road");
  assert.equal(result.brandAddress, "8 Kumasi Road");
  assert.equal(result.currency, undefined);
  assert.equal(result.dueDate, undefined);
});

test("date helper adds days across month boundaries", () => {
  assert.equal(addDaysToIso("2026-01-30", 3), "2026-02-02");
  assert.equal(addDaysToIso("not-a-date", 3), "not-a-date");
});
