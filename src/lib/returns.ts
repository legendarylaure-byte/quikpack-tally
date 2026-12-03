import type {
  Account,
  Invoice,
  TaxCategory,
  Voucher,
  VoucherItemLine,
  VoucherLine,
  VoucherReturnLine,
} from "./domain";
import { HttpError } from "./errors";
import { convertToGhs } from "./money";

export class ReturnError extends HttpError {
  constructor(message: string, status: number = 400) {
    super(message, status);
  }
}

export interface ReturnableLine {
  sourceLineIndex: number;
  itemId: string;
  description: string;
  quantity: number;
  returnedQuantity: number;
  remainingQuantity: number;
  unitPriceMinor: number;
  taxCategory: TaxCategory;
  taxableMinor: number;
  vatMinor: number;
  nhilMinor: number;
  getfundMinor: number;
  totalMinor: number;
}

export interface ReturnSelection {
  sourceLineIndex: number;
  quantity: number;
}

function round(value: number): number {
  return Math.round(value);
}

function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((acc, weight) => acc + Math.max(0, weight), 0);
  if (sum <= 0) {
    return weights.map(() => 0);
  }
  let allocated = 0;
  return weights.map((weight, index) => {
    if (index === weights.length - 1) {
      return total - allocated;
    }
    const share = round((total * Math.max(0, weight)) / sum);
    allocated += share;
    return share;
  });
}

function isActive(voucher: Voucher): boolean {
  return voucher.status !== "reversed" && !voucher.reversedBy;
}

export function isPurchaseReturn(voucher: Voucher): boolean {
  return (
    voucher.type === "debitNote" && voucher.sourceDocumentType === "purchase"
  );
}

export function isSalesReturn(voucher: Voucher): boolean {
  return voucher.type === "creditNote" && voucher.sourceDocumentType === "invoice";
}

export function priorReturnLines(
  vouchers: Voucher[],
  sourceDocumentType: "purchase" | "invoice",
  sourceDocumentId: string,
): VoucherReturnLine[] {
  return vouchers
    .filter(isActive)
    .filter(
      (voucher) =>
        (isPurchaseReturn(voucher) || isSalesReturn(voucher)) &&
        voucher.sourceDocumentType === sourceDocumentType &&
        voucher.sourceDocumentId === sourceDocumentId,
    )
    .flatMap((voucher) => voucher.returnLines ?? []);
}

function returnedQuantity(
  prior: VoucherReturnLine[],
  sourceLineIndex: number,
): number {
  return prior
    .filter((line) => line.sourceLineIndex === sourceLineIndex)
    .reduce((sum, line) => sum + Number(line.quantity || 0), 0);
}

function proRated(value: number, quantity: number, sourceQuantity: number): number {
  if (!Number.isFinite(sourceQuantity) || sourceQuantity <= 0) {
    return 0;
  }
  return round((Number(value || 0) * quantity) / sourceQuantity);
}

export function purchaseReturnableLines(
  purchase: Voucher,
  vouchers: Voucher[],
): ReturnableLine[] {
  const sourceLines = purchase.itemLines ?? [];
  const prior = priorReturnLines(vouchers, "purchase", String(purchase.id ?? ""));
  const weights = sourceLines.map(
    (line) => line.quantity * Number(line.unitCostMinor || 0),
  );
  const gross = weights.reduce((sum, weight) => sum + weight, 0);
  const taxTotal =
    Number(purchase.vatMinor || 0) +
    Number(purchase.nhilMinor || 0) +
    Number(purchase.getfundMinor || 0);
  const subtotal =
    Number(purchase.purchaseSubtotalMinor ?? 0) ||
    (purchase.priceIncludesTax
      ? Math.max(0, gross - taxTotal)
      : Number(purchase.purchaseGrossMinor || gross));
  const hasStoredTax = sourceLines.some((line) => line.taxableMinor !== undefined);
  const taxable = hasStoredTax
    ? sourceLines.map((line) => Number(line.taxableMinor || 0))
    : allocate(subtotal, weights);
  const vat = hasStoredTax
    ? sourceLines.map((line) => Number(line.vatMinor || 0))
    : allocate(Number(purchase.vatMinor || 0), weights);
  const nhil = hasStoredTax
    ? sourceLines.map((line) => Number(line.nhilMinor || 0))
    : allocate(Number(purchase.nhilMinor || 0), weights);
  const getfund = hasStoredTax
    ? sourceLines.map((line) => Number(line.getfundMinor || 0))
    : allocate(Number(purchase.getfundMinor || 0), weights);

  return sourceLines.map((line, index) => {
    const quantity = Number(line.quantity || 0);
    const alreadyReturned = returnedQuantity(prior, index);
    return {
      sourceLineIndex: index,
      itemId: line.itemId,
      description: line.description || line.itemId,
      quantity,
      returnedQuantity: alreadyReturned,
      remainingQuantity: Math.max(0, round((quantity - alreadyReturned) * 1000) / 1000),
      unitPriceMinor: Number(line.unitCostMinor || 0),
      taxCategory: line.taxCategory ?? "standard",
      taxableMinor: taxable[index] ?? 0,
      vatMinor: vat[index] ?? 0,
      nhilMinor: nhil[index] ?? 0,
      getfundMinor: getfund[index] ?? 0,
      totalMinor:
        (taxable[index] ?? 0) +
        (vat[index] ?? 0) +
        (nhil[index] ?? 0) +
        (getfund[index] ?? 0),
    };
  });
}

export function invoiceReturnableLines(
  invoice: Invoice,
  vouchers: Voucher[],
): ReturnableLine[] {
  const prior = priorReturnLines(vouchers, "invoice", String(invoice.id ?? ""));
  return (invoice.lines ?? []).map((line, index) => {
    const quantity = Number(line.quantity || 0);
    const alreadyReturned = returnedQuantity(prior, index);
    return {
      sourceLineIndex: index,
      itemId: String(line.itemId ?? ""),
      description: line.description,
      quantity,
      returnedQuantity: alreadyReturned,
      remainingQuantity: Math.max(0, round((quantity - alreadyReturned) * 1000) / 1000),
      unitPriceMinor: Number(line.unitPriceMinor || 0),
      taxCategory: line.taxCategory,
      taxableMinor: Number(line.taxableMinor || 0),
      vatMinor: Number(line.vatMinor || 0),
      nhilMinor: Number(line.nhilMinor || 0),
      getfundMinor: Number(line.getfundMinor || 0),
      totalMinor:
        Number(line.taxableMinor || 0) +
        Number(line.vatMinor || 0) +
        Number(line.nhilMinor || 0) +
        Number(line.getfundMinor || 0),
    };
  });
}

export function validateReturnSelection(
  lines: ReturnableLine[],
  selected: unknown,
): ReturnSelection[] {
  if (!Array.isArray(selected) || selected.length === 0) {
    throw new ReturnError("Select at least one item to return.");
  }
  const seen = new Set<number>();
  return selected.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw new ReturnError("Invalid return line.");
    }
    const raw = entry as Record<string, unknown>;
    const sourceLineIndex = Number(raw.sourceLineIndex);
    const quantity = Number(raw.quantity);
    if (
      !Number.isInteger(sourceLineIndex) ||
      sourceLineIndex < 0 ||
      seen.has(sourceLineIndex)
    ) {
      throw new ReturnError("Select each original item only once.");
    }
    seen.add(sourceLineIndex);
    const line = lines[sourceLineIndex];
    if (!line || line.sourceLineIndex !== sourceLineIndex) {
      throw new ReturnError("Original item line was not found.");
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new ReturnError("Enter a return quantity above zero.");
    }
    if (quantity > line.remainingQuantity + 0.000001) {
      throw new ReturnError(
        `Only ${line.remainingQuantity} of ${line.description} can still be returned.`,
      );
    }
    return { sourceLineIndex, quantity };
  });
}

export function buildReturnLines(
  lines: ReturnableLine[],
  selected: ReturnSelection[],
): VoucherReturnLine[] {
  return selected.map((selection) => {
    const line = lines[selection.sourceLineIndex];
    return {
      sourceLineIndex: selection.sourceLineIndex,
      itemId: line.itemId,
      description: line.description,
      quantity: selection.quantity,
      unitPriceMinor: line.unitPriceMinor,
      taxCategory: line.taxCategory,
      taxableMinor: proRated(line.taxableMinor, selection.quantity, line.quantity),
      vatMinor: proRated(line.vatMinor, selection.quantity, line.quantity),
      nhilMinor: proRated(line.nhilMinor, selection.quantity, line.quantity),
      getfundMinor: proRated(line.getfundMinor, selection.quantity, line.quantity),
      totalMinor: proRated(line.totalMinor, selection.quantity, line.quantity),
    };
  });
}

export function returnLineTotalMinor(
  line: ReturnableLine,
  quantity: number,
): number {
  return proRated(line.totalMinor, quantity, line.quantity);
}

function findAccount(
  accounts: Account[],
  code: string,
  keyword: string,
): string {
  const found =
    accounts.find((account) => account.code === code || account.id === code) ??
    accounts.find((account) => account.name.toLowerCase().includes(keyword));
  if (!found?.id) {
    throw new ReturnError(`Missing ${keyword} account.`, 409);
  }
  return found.id;
}

function returnItemLines(
  returnLines: VoucherReturnLine[],
  direction: "in" | "out",
  costFor: (line: VoucherReturnLine) => number,
): VoucherItemLine[] {
  return returnLines.map((line) => ({
    itemId: line.itemId,
    location: "Main",
    direction,
    quantity: line.quantity,
    unitCostMinor: costFor(line),
    description: `Return of ${line.description}`,
    taxCategory: line.taxCategory,
    taxableMinor: line.taxableMinor,
    vatMinor: line.vatMinor,
    nhilMinor: line.nhilMinor,
    getfundMinor: line.getfundMinor,
    lineTotalMinor: line.totalMinor,
  }));
}

function voucherLine(
  accountId: string,
  debitMinor: number,
  creditMinor: number,
  description: string,
): VoucherLine {
  return { accountId, debitMinor, creditMinor, description };
}

function returnTotals(returnLines: VoucherReturnLine[]) {
  return returnLines.reduce(
    (sum, line) => ({
      totalMinor: sum.totalMinor + line.totalMinor,
      taxableMinor: sum.taxableMinor + line.taxableMinor,
      vatMinor: sum.vatMinor + line.vatMinor,
      nhilMinor: sum.nhilMinor + line.nhilMinor,
      getfundMinor: sum.getfundMinor + line.getfundMinor,
    }),
    {
      totalMinor: 0,
      taxableMinor: 0,
      vatMinor: 0,
      nhilMinor: 0,
      getfundMinor: 0,
    },
  );
}

export function buildPurchaseReturnVoucher(input: {
  purchase: Voucher;
  accounts: Account[];
  number: string;
  date: string;
  narration: string;
  returnLines: VoucherReturnLine[];
}): Voucher {
  const totals = returnTotals(input.returnLines);
  const payable = findAccount(input.accounts, "acc-2000", "payable");
  const purchaseAccount = findAccount(input.accounts, "acc-5000", "purchase");
  const inputVat = findAccount(input.accounts, "acc-1210", "vat input");
  const inputNhil = findAccount(input.accounts, "acc-1220", "nhil input");
  const inputGetfund = findAccount(input.accounts, "acc-1230", "getfund input");
  const lines: VoucherLine[] = [
    voucherLine(payable, totals.totalMinor, 0, `Debit note for ${input.purchase.number}`),
    voucherLine(purchaseAccount, 0, totals.taxableMinor, "Purchase returns"),
  ];
  if (totals.vatMinor) {
    lines.push(voucherLine(inputVat, 0, totals.vatMinor, "Input VAT reversed"));
  }
  if (totals.nhilMinor) {
    lines.push(voucherLine(inputNhil, 0, totals.nhilMinor, "Input NHIL reversed"));
  }
  if (totals.getfundMinor) {
    lines.push(voucherLine(inputGetfund, 0, totals.getfundMinor, "Input GETFund reversed"));
  }
  return {
    number: input.number,
    type: "debitNote",
    date: input.date,
    partyId: String(input.purchase.partyId ?? ""),
    narration: input.narration,
    currency: input.purchase.currency ?? "GHS",
    exchangeRate: Number(input.purchase.exchangeRate || 1),
    baseAmountGhsMinor: convertToGhs(
      totals.totalMinor,
      Number(input.purchase.exchangeRate || 1),
    ),
    lines,
    itemLines: returnItemLines(input.returnLines, "out", (line) => line.unitPriceMinor),
    returnLines: input.returnLines,
    totalDebitMinor: totals.totalMinor,
    totalCreditMinor: lines.reduce((sum, line) => sum + line.creditMinor, 0),
    status: "posted",
    branch: String(input.purchase.branch ?? "Main"),
    vatMinor: totals.vatMinor,
    nhilMinor: totals.nhilMinor,
    getfundMinor: totals.getfundMinor,
    sourceDocumentType: "purchase",
    sourceDocumentId: String(input.purchase.id ?? ""),
    sourceDocumentNumber: input.purchase.number,
  };
}

export function returnStockCost(
  itemId: string,
  stockCostByItem: Map<string, number>,
  itemCostByItem: Map<string, number>,
): number {
  // Never fall back to the sale price: on a tax-inclusive invoice it is gross.
  return stockCostByItem.get(itemId) ?? itemCostByItem.get(itemId) ?? 0;
}

export function buildSalesReturnVoucher(input: {
  invoice: Invoice;
  accounts: Account[];
  number: string;
  date: string;
  narration: string;
  returnLines: VoucherReturnLine[];
  stockCostFor: (line: VoucherReturnLine) => number;
}): Voucher {
  const totals = returnTotals(input.returnLines);
  const receivable = findAccount(input.accounts, "acc-1200", "receivable");
  const sales = findAccount(input.accounts, "acc-4000", "sales");
  const outputVat = findAccount(input.accounts, "acc-2100", "vat payable");
  const outputNhil = findAccount(input.accounts, "acc-2200", "nhil payable");
  const outputGetfund = findAccount(input.accounts, "acc-2300", "getfund payable");
  const lines: VoucherLine[] = [
    voucherLine(sales, totals.taxableMinor, 0, `Credit note for ${input.invoice.number}`),
  ];
  if (totals.vatMinor) {
    lines.push(voucherLine(outputVat, totals.vatMinor, 0, "Output VAT reversed"));
  }
  if (totals.nhilMinor) {
    lines.push(voucherLine(outputNhil, totals.nhilMinor, 0, "Output NHIL reversed"));
  }
  if (totals.getfundMinor) {
    lines.push(voucherLine(outputGetfund, totals.getfundMinor, 0, "Output GETFund reversed"));
  }
  lines.push(
    voucherLine(receivable, 0, totals.totalMinor, `Credit note for ${input.invoice.number}`),
  );
  return {
    number: input.number,
    type: "creditNote",
    date: input.date,
    partyId: String(input.invoice.partyId ?? ""),
    narration: input.narration,
    currency: input.invoice.currency ?? "GHS",
    exchangeRate: Number(input.invoice.exchangeRate || 1),
    baseAmountGhsMinor: convertToGhs(
      totals.totalMinor,
      Number(input.invoice.exchangeRate || 1),
    ),
    lines,
    itemLines: returnItemLines(input.returnLines, "in", input.stockCostFor),
    returnLines: input.returnLines,
    totalDebitMinor: lines.reduce((sum, line) => sum + line.debitMinor, 0),
    totalCreditMinor: totals.totalMinor,
    status: "posted",
    branch: String(input.invoice.branch ?? "Main"),
    vatMinor: totals.vatMinor,
    nhilMinor: totals.nhilMinor,
    getfundMinor: totals.getfundMinor,
    sourceDocumentType: "invoice",
    sourceDocumentId: String(input.invoice.id ?? ""),
    sourceDocumentNumber: input.invoice.number,
  };
}

export function creditedInvoiceMinor(invoices: Voucher[], invoiceId: string): number {
  return invoices
    .filter(isActive)
    .filter(isSalesReturn)
    .filter((voucher) => voucher.sourceDocumentId === invoiceId)
    .reduce(
      (sum, voucher) =>
        sum +
        (voucher.returnLines ?? []).reduce(
          (lineSum, line) => lineSum + Number(line.totalMinor || 0),
          0,
        ),
      0,
    );
}

export function invoiceOutstandingMinor(
  invoice: Pick<Invoice, "totalMinor">,
  vouchers: Voucher[],
  invoiceId: string,
  paidMinor: number,
): number {
  return Math.max(
    0,
    Number(invoice.totalMinor || 0) -
      Number(paidMinor || 0) -
      creditedInvoiceMinor(vouchers, invoiceId),
  );
}
