import assert from "node:assert/strict";
import test from "node:test";
import { partyBalances } from "./reports";
import type { Invoice, Party, Voucher } from "./domain";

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

const bothParty: Party = {
  id: "b1",
  name: "Both Trading",
  type: "both",
  currency: "GHS",
};

const bothPurchase = {
  id: "pv1",
  number: "PV-1",
  type: "purchase",
  date: "2026-01-05",
  partyId: "b1",
  status: "posted",
  lines: [],
  totalDebitMinor: 8000,
  totalCreditMinor: 8000,
  baseAmountGhsMinor: 8000,
} as unknown as Voucher;

test("a customer receipt does not reduce what is owed to a both party as supplier", () => {
  const rows = partyBalances(
    [bothParty],
    [],
    [
      {
        id: "pay1",
        partyId: "b1",
        date: "2026-01-10",
        amountMinor: 3000,
        currency: "GHS",
        method: "cash",
      },
    ],
    [bothPurchase],
    "2026-12-31",
  );
  assert.deepEqual(
    rows.map((row) => [row.type, row.balanceMinor]),
    [["supplier", 8000]],
  );
});

test("a customer credit note does not reduce a supplier payable for a both party", () => {
  const creditNote = {
    id: "cn1",
    number: "CN-1",
    type: "creditNote",
    date: "2026-01-10",
    partyId: "b1",
    status: "posted",
    lines: [],
    returnLines: [{ totalMinor: 2500 }],
    totalDebitMinor: 2500,
    totalCreditMinor: 2500,
    baseAmountGhsMinor: 2500,
    sourceDocumentType: "invoice",
    sourceDocumentId: "inv-x",
  } as unknown as Voucher;
  const rows = partyBalances([bothParty], [], [], [bothPurchase, creditNote], "2026-12-31");
  assert.deepEqual(
    rows.map((row) => [row.type, row.balanceMinor]),
    [["supplier", 8000]],
  );
});

test("a supplier payment voucher still reduces a both party payable", () => {
  const payment = {
    id: "pmt1",
    number: "PMT-1",
    type: "payment",
    date: "2026-01-10",
    partyId: "b1",
    status: "posted",
    lines: [],
    totalDebitMinor: 3000,
    totalCreditMinor: 3000,
    baseAmountGhsMinor: 3000,
  } as unknown as Voucher;
  const rows = partyBalances([bothParty], [], [], [bothPurchase, payment], "2026-12-31");
  assert.deepEqual(
    rows.map((row) => [row.type, row.balanceMinor]),
    [["supplier", 5000]],
  );
});

test("a zero both party appears once when include-zero is on", () => {
  const rows = partyBalances([bothParty], [], [], [], "2026-12-31", true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].balanceMinor, 0);
});

test("a both party owing and owed keeps a customer and supplier row", () => {
  const invoice = {
    id: "inv1",
    number: "INV-1",
    date: "2026-11-30",
    dueDate: "2026-12-14",
    partyId: "b1",
    status: "sent",
    lines: [],
    subtotalMinor: 4000,
    vatMinor: 0,
    nhilMinor: 0,
    getfundMinor: 0,
    totalTaxMinor: 0,
    totalMinor: 4000,
    amountPaidMinor: 0,
  } as unknown as Invoice;
  const rows = partyBalances([bothParty], [invoice], [], [bothPurchase], "2026-12-31");
  assert.deepEqual(
    rows.map((row) => [row.type, row.balanceMinor]),
    [
      ["customer", 4000],
      ["supplier", 8000],
    ],
  );
});

test("a settled customer invoice adds no zero row to a supplier balance", () => {
  const invoice = {
    id: "inv1",
    number: "INV-1",
    date: "2026-11-30",
    dueDate: "2026-12-14",
    partyId: "b1",
    status: "sent",
    lines: [],
    subtotalMinor: 4000,
    vatMinor: 0,
    nhilMinor: 0,
    getfundMinor: 0,
    totalTaxMinor: 0,
    totalMinor: 4000,
    amountPaidMinor: 4000,
  } as unknown as Invoice;
  const rows = partyBalances(
    [bothParty],
    [invoice],
    [],
    [bothPurchase],
    "2026-12-31",
    true,
  );
  assert.deepEqual(
    rows.map((row) => [row.type, row.balanceMinor]),
    [["supplier", 8000]],
  );
});

