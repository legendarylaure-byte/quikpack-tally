import assert from "node:assert/strict";
import test from "node:test";
import { partyBalances } from "./reports";
import type { Party, Voucher } from "./domain";

const parties: Party[] = [
  { id: "c1", name: "Alpha Ltd", type: "customer", currency: "GHS" },
  { id: "c2", name: "Zero Customer", type: "customer", currency: "GHS" },
  { id: "s1", name: "Beta Supplies", type: "supplier", currency: "GHS" },
  { id: "s2", name: "Zero Supplier", type: "supplier", currency: "GHS" },
];

const vouchers: Voucher[] = [
  {
    id: "v1",
    number: "PV-202601-0001",
    date: "2026-01-05",
    type: "purchase",
    partyId: "s1",
    status: "posted",
    lines: [],
    totalDebitMinor: 5000,
    totalCreditMinor: 5000,
    baseAmountGhsMinor: 5000,
    totalMinor: 5000,
    amountPaidMinor: 0,
  } as unknown as Voucher,
];

test("party balances list debtors and creditors with their balances", () => {
  const rows = partyBalances(parties, [], [], vouchers, "2026-12-31");
  assert.deepEqual(
    rows.map((row) => [row.partyName, row.type, row.balanceMinor]),
    [["Beta Supplies", "supplier", 5000]],
  );
});

test("party balances can include zero-balance parties on request", () => {
  const rows = partyBalances(parties, [], [], vouchers, "2026-12-31", true);
  const names = rows.map((row) => row.partyName).sort();
  assert.deepEqual(names, ["Alpha Ltd", "Beta Supplies", "Zero Customer", "Zero Supplier"]);
  assert.equal(rows.find((row) => row.partyName === "Zero Customer")?.balanceMinor, 0);
});
