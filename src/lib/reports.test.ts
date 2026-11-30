import assert from "node:assert/strict";
import test from "node:test";
import {
  arApAging,
  cashBook,
  partyLedger,
  stockMovementReport,
  vatSummary,
} from "./reports";

test("stock report falls back to the item reorder level", () => {
  const rows = stockMovementReport(
    [{ itemId: "i1", location: "Main", quantity: 2, unitCostMinor: 100, reorderLevel: 0 }],
    [{ itemId: "i1", location: "Main", direction: "in", quantity: 2, unitCostMinor: 100, date: "2026-11-25", reference: "GRN-1" }],
    [{ id: "i1", name: "Everpack Carton", reorderLevel: 5 }],
  );
  assert.equal(rows[0].name, "Everpack Carton");
  assert.equal(rows[0].reorderLevel, 5);
});

test("cash and bank running balance follows the displayed row order", () => {
  const rows = cashBook(
    [
      {
        id: "v1",
        number: "RV-1",
        type: "receipt",
        date: "2026-11-30",
        narration: "Cash received",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 5000,
        lines: [{ accountId: "cash", debitMinor: 5000, creditMinor: 0 }],
        totalDebitMinor: 5000,
        totalCreditMinor: 5000,
        status: "posted",
      },
      {
        id: "v2",
        number: "PMT-1",
        type: "payment",
        date: "2026-11-30",
        narration: "Cash paid",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 1000,
        lines: [{ accountId: "cash", debitMinor: 0, creditMinor: 1000 }],
        totalDebitMinor: 1000,
        totalCreditMinor: 1000,
        status: "posted",
      },
    ] as never,
    [{ id: "cash", code: "1000", name: "Cash", openingBalanceMinor: 1000 } as never],
  );
  assert.deepEqual(
    rows.map((row) => [row.voucherNumber, row.balanceMinor]),
    [
      ["PMT-1", 0],
      ["RV-1", 5000],
    ],
  );
});

test("cash and bank book keeps a running balance per account", () => {
  const rows = cashBook(
    [
      {
        id: "v1",
        number: "RV-1",
        type: "receipt",
        date: "2026-11-30",
        narration: "Cash received",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 5000,
        lines: [{ accountId: "cash", debitMinor: 5000, creditMinor: 0 }],
        totalDebitMinor: 5000,
        totalCreditMinor: 5000,
        status: "posted",
      },
      {
        id: "v2",
        number: "PMT-1",
        type: "payment",
        date: "2026-11-30",
        narration: "Bank paid",
        currency: "GHS",
        exchangeRate: 1,
        baseAmountGhsMinor: 2000,
        lines: [{ accountId: "bank", debitMinor: 0, creditMinor: 2000 }],
        totalDebitMinor: 2000,
        totalCreditMinor: 2000,
        status: "posted",
      },
    ] as never,
    [
      { id: "cash", code: "1000", name: "Cash", openingBalanceMinor: 1000 } as never,
      { id: "bank", code: "1100", name: "Bank", openingBalanceMinor: 8000 } as never,
    ],
  );
  const cash = rows.find((row) => row.account === "Cash");
  const bank = rows.find((row) => row.account === "Bank");
  assert.equal(cash?.cashInMinor, 5000);
  assert.equal(cash?.balanceMinor, 6000);
  assert.equal(bank?.cashOutMinor, 2000);
  assert.equal(bank?.balanceMinor, 6000);
});

test("source-linked credit notes reduce customer ledger and aging balances", () => {
  const party = {
    id: "c1",
    name: "Customer One",
    type: "customer",
    currency: "GHS",
  } as never;
  const creditNote = {
    id: "cn1",
    number: "CN-1",
    type: "creditNote",
    date: "2026-12-02",
    partyId: "c1",
    narration: "Return",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 4000,
    lines: [],
    returnLines: [{ totalMinor: 4000 }],
    totalDebitMinor: 4000,
    totalCreditMinor: 4000,
    status: "posted",
    sourceDocumentType: "invoice",
    sourceDocumentId: "inv1",
  } as never;
  const vouchers = [
    {
      id: "sv1",
      number: "SV-1",
      type: "sales",
      date: "2026-11-30",
      partyId: "c1",
      narration: "Sale",
      currency: "GHS",
      exchangeRate: 1,
      baseAmountGhsMinor: 10_000,
      lines: [],
      totalDebitMinor: 10_000,
      totalCreditMinor: 10_000,
      status: "posted",
    } as never,
    creditNote,
  ];
  assert.deepEqual(
    partyLedger(vouchers, [party], "c1").map((row) => [
      row.type,
      row.debitMinor,
      row.creditMinor,
      row.balanceMinor,
    ]),
    [
      ["sales", 0, 10_000, 10_000],
      ["creditNote", 4000, 0, 6000],
    ],
  );

  const invoice = {
    id: "inv1",
    number: "INV-1",
    date: "2026-11-30",
    dueDate: "2026-12-01",
    partyId: "c1",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 10_000,
    lines: [],
    subtotalMinor: 10_000,
    vatMinor: 0,
    nhilMinor: 0,
    getfundMinor: 0,
    totalTaxMinor: 0,
    totalMinor: 10_000,
    amountPaidMinor: 0,
    status: "sent",
  } as never;
  const aged = arApAging(
    [party],
    [invoice],
    [],
    [creditNote],
    "2026-12-15",
  );
  assert.equal(aged.customers[0].buckets.totalMinor, 6000);
});

test("tax summary reverses output and input tax for source-linked returns", () => {
  const invoice = {
    id: "inv1",
    number: "INV-1",
    date: "2026-11-30",
    dueDate: "2026-12-14",
    partyId: "c1",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 11_450,
    lines: [
      {
        description: "Carton",
        quantity: 10,
        unitPriceMinor: 1000,
        taxCategory: "standard",
        taxableMinor: 10_000,
        lineTotalMinor: 10_000,
        vatMinor: 1000,
        nhilMinor: 200,
        getfundMinor: 250,
      },
    ],
    subtotalMinor: 10_000,
    vatMinor: 1000,
    nhilMinor: 200,
    getfundMinor: 250,
    totalTaxMinor: 1450,
    totalMinor: 11_450,
    amountPaidMinor: 0,
    status: "sent",
  } as never;
  const salesReturn = {
    id: "cn1",
    number: "CN-1",
    type: "creditNote",
    date: "2026-12-01",
    partyId: "c1",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 4580,
    lines: [],
    totalDebitMinor: 4580,
    totalCreditMinor: 4580,
    status: "posted",
    vatMinor: 400,
    nhilMinor: 80,
    getfundMinor: 100,
    sourceDocumentType: "invoice",
    sourceDocumentId: "inv1",
  } as never;
  const purchase = {
    id: "pv1",
    number: "PV-1",
    type: "purchase",
    date: "2026-11-30",
    partyId: "s1",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 11_450,
    lines: [],
    totalDebitMinor: 11_450,
    totalCreditMinor: 11_450,
    status: "posted",
    vatMinor: 200,
    nhilMinor: 40,
    getfundMinor: 50,
  } as never;
  const purchaseReturn = {
    id: "dn1",
    number: "DN-1",
    type: "debitNote",
    date: "2026-12-01",
    partyId: "s1",
    narration: "",
    currency: "GHS",
    exchangeRate: 1,
    baseAmountGhsMinor: 2290,
    lines: [],
    totalDebitMinor: 2290,
    totalCreditMinor: 2290,
    status: "posted",
    vatMinor: 100,
    nhilMinor: 20,
    getfundMinor: 25,
    sourceDocumentType: "purchase",
    sourceDocumentId: "pv1",
  } as never;
  const summary = vatSummary([invoice], [salesReturn, purchase, purchaseReturn]);
  assert.equal(summary.outputVatMinor, 600);
  assert.equal(summary.inputVatMinor, 100);
  assert.equal(summary.netVatMinor, 500);
  assert.equal(summary.netNhilMinor, 100);
  assert.equal(summary.netGetfundMinor, 125);
});
