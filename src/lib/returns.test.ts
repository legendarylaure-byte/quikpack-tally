import assert from "node:assert/strict";
import test from "node:test";
import type { Account, Invoice, Voucher } from "./domain";
import {
  buildPurchaseReturnVoucher,
  buildReturnLines,
  buildSalesReturnVoucher,
  creditedInvoiceMinor,
  invoiceOutstandingMinor,
  invoiceReturnableLines,
  purchaseReturnableLines,
  returnStockCost,
  validateReturnSelection,
} from "./returns";

const accounts = [
  { id: "payable", code: "acc-2000", name: "Accounts payable", type: "liability", group: "", openingBalanceMinor: 0 },
  { id: "purchase", code: "acc-5000", name: "Purchases", type: "expense", group: "", openingBalanceMinor: 0 },
  { id: "input-vat", code: "acc-1210", name: "VAT input", type: "asset", group: "", openingBalanceMinor: 0 },
  { id: "input-nhil", code: "acc-1220", name: "NHIL input", type: "asset", group: "", openingBalanceMinor: 0 },
  { id: "input-getfund", code: "acc-1230", name: "GETFund input", type: "asset", group: "", openingBalanceMinor: 0 },
  { id: "receivable", code: "acc-1200", name: "Accounts receivable", type: "asset", group: "", openingBalanceMinor: 0 },
  { id: "sales", code: "acc-4000", name: "Sales", type: "income", group: "", openingBalanceMinor: 0 },
  { id: "output-vat", code: "acc-2100", name: "VAT payable", type: "liability", group: "", openingBalanceMinor: 0 },
  { id: "output-nhil", code: "acc-2200", name: "NHIL payable", type: "liability", group: "", openingBalanceMinor: 0 },
  { id: "output-getfund", code: "acc-2300", name: "GETFund payable", type: "liability", group: "", openingBalanceMinor: 0 },
] as Account[];

const purchase = {
  id: "pv1",
  number: "PV-1",
  type: "purchase",
  date: "2026-11-30",
  partyId: "supplier",
  narration: "",
  currency: "GHS",
  exchangeRate: 1,
  baseAmountGhsMinor: 11_450,
  lines: [],
  itemLines: [
    {
      itemId: "i1",
      location: "Main",
      direction: "in",
      quantity: 10,
      unitCostMinor: 1000,
      description: "Carton",
      taxCategory: "standard",
      taxableMinor: 10_000,
      vatMinor: 1000,
      nhilMinor: 200,
      getfundMinor: 250,
      lineTotalMinor: 11_450,
    },
  ],
  totalDebitMinor: 11_450,
  totalCreditMinor: 11_450,
  status: "posted",
  vatMinor: 1000,
  nhilMinor: 200,
  getfundMinor: 250,
  purchaseSubtotalMinor: 10_000,
  purchaseGrossMinor: 10_000,
} as Voucher;

const invoice = {
  id: "inv1",
  number: "INV-1",
  date: "2026-11-30",
  dueDate: "2026-12-14",
  partyId: "customer",
  currency: "GHS",
  exchangeRate: 1,
  baseAmountGhsMinor: 11_450,
  lines: [
    {
      itemId: "i1",
      description: "Carton",
      quantity: 10,
      unitPriceMinor: 1000,
      taxCategory: "standard",
      lineTotalMinor: 10_000,
      taxableMinor: 10_000,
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
  ledgerPosted: true,
} as Invoice;

test("purchase returns copy source prices and prorate tax for partial quantities", () => {
  const lines = purchaseReturnableLines(purchase, []);
  assert.equal(lines[0].remainingQuantity, 10);
  assert.equal(lines[0].unitPriceMinor, 1000);

  const selection = validateReturnSelection(lines, [
    { sourceLineIndex: 0, quantity: 4 },
  ]);
  const returnLines = buildReturnLines(lines, selection);
  assert.equal(returnLines[0].unitPriceMinor, 1000);
  assert.equal(returnLines[0].vatMinor, 400);
  assert.equal(returnLines[0].totalMinor, 4580);

  const voucher = buildPurchaseReturnVoucher({
    purchase,
    accounts,
    number: "DN-1",
    date: "2026-12-01",
    narration: "Damaged cartons",
    returnLines,
  });
  assert.equal(voucher.type, "debitNote");
  assert.equal(voucher.sourceDocumentId, "pv1");
  assert.equal(voucher.lines[0].debitMinor, 4580);
  assert.equal(voucher.lines[1].creditMinor, 4000);
  assert.equal(voucher.itemLines?.[0].direction, "out");
  assert.equal(voucher.itemLines?.[0].unitCostMinor, 1000);
});

test("a second return cannot exceed the quantity left on the source purchase", () => {
  const first = buildPurchaseReturnVoucher({
    purchase,
    accounts,
    number: "DN-1",
    date: "2026-12-01",
    narration: "",
    returnLines: buildReturnLines(
      purchaseReturnableLines(purchase, []),
      [{ sourceLineIndex: 0, quantity: 4 }],
    ),
  });
  const lines = purchaseReturnableLines(purchase, [first]);
  assert.equal(lines[0].returnedQuantity, 4);
  assert.equal(lines[0].remainingQuantity, 6);
  assert.throws(
    () =>
      validateReturnSelection(lines, [{ sourceLineIndex: 0, quantity: 7 }]),
    /Only 6 of Carton can still be returned/,
  );
});

test("sales returns credit the customer at invoice prices and restock at cost", () => {
  const lines = invoiceReturnableLines(invoice, []);
  const returnLines = buildReturnLines(
    lines,
    validateReturnSelection(lines, [{ sourceLineIndex: 0, quantity: 2 }]),
  );
  assert.equal(returnLines[0].unitPriceMinor, 1000);
  assert.equal(returnLines[0].totalMinor, 2290);

  const voucher = buildSalesReturnVoucher({
    invoice,
    accounts,
    number: "CN-1",
    date: "2026-12-01",
    narration: "Customer return",
    returnLines,
    stockCostFor: () => 800,
  });
  assert.equal(voucher.type, "creditNote");
  assert.equal(voucher.sourceDocumentId, "inv1");
  assert.equal(voucher.lines.at(-1)?.creditMinor, 2290);
  assert.equal(voucher.itemLines?.[0].direction, "in");
  assert.equal(voucher.itemLines?.[0].unitCostMinor, 800);
  assert.equal(voucher.returnLines?.[0].unitPriceMinor, 1000);

  assert.equal(creditedInvoiceMinor([voucher], "inv1"), 2290);
  assert.equal(invoiceOutstandingMinor(invoice, [voucher], "inv1", 1000), 8160);
});

test("credit notes offset the invoice in its own currency", () => {
  const usdInvoice = {
    ...invoice,
    id: "inv-usd",
    currency: "USD" as const,
    exchangeRate: 0.084,
  };
  const lines = invoiceReturnableLines(usdInvoice, []);
  const voucher = buildSalesReturnVoucher({
    invoice: usdInvoice,
    accounts,
    number: "CN-USD-1",
    date: "2026-12-01",
    narration: "",
    returnLines: buildReturnLines(
      lines,
      validateReturnSelection(lines, [{ sourceLineIndex: 0, quantity: 2 }]),
    ),
    stockCostFor: () => 800,
  });
  assert.notEqual(voucher.baseAmountGhsMinor, voucher.returnLines?.[0].totalMinor);
  assert.equal(creditedInvoiceMinor([voucher], "inv-usd"), 2290);
  assert.equal(
    invoiceOutstandingMinor({ totalMinor: 11_450 }, [voucher], "inv-usd", 0),
    9160,
  );
});

test("return stock cost prefers stock, then item master, and never the sale price", () => {
  const stock = new Map([["i-stock", 700]]);
  const items = new Map([["i-item", 650]]);
  assert.equal(returnStockCost("i-stock", stock, items), 700);
  assert.equal(returnStockCost("i-item", stock, items), 650);
  assert.equal(returnStockCost("i-missing", stock, items), 0);
});
