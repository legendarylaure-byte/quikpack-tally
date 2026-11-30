import type { Currency, TaxCategory, TaxRate, Voucher } from "./domain";
import { calculateGhanaTaxWithRates, resolveTaxRates } from "./tax";

export interface PurchaseLineInput {
  itemId: string;
  sku?: string;
  description?: string;
  quantity: number;
  unitCostMinor: number;
  taxCategory: TaxCategory;
}

export interface PurchaseTotals {
  grossMinor: number;
  subtotalMinor: number;
  vatMinor: number;
  nhilMinor: number;
  getfundMinor: number;
  totalTaxMinor: number;
  totalMinor: number;
}

export interface VoucherPurchaseMeta {
  supplierInvoiceNumber?: string;
  purchaseSubtotalMinor?: number;
  purchaseGrossMinor?: number;
  priceIncludesTax?: boolean;
  purchaseVoucherId?: string;
}

export function prepareVoucherPurchaseMeta(
  body: Record<string, unknown>,
  type: string,
): VoucherPurchaseMeta {
  const meta: VoucherPurchaseMeta = {};
  if (String(body.purchaseVoucherId ?? "").trim()) {
    throw new Error("Use Pay supplier for purchase payments.");
  }
  const reference = String(body.supplierInvoiceNumber ?? "").trim().slice(0, 120);
  if (reference) {
    meta.supplierInvoiceNumber = reference;
  }
  if (type === "purchase") {
    for (const field of ["purchaseSubtotalMinor", "purchaseGrossMinor"] as const) {
      const value = Number(body[field] ?? 0);
      if (!Number.isInteger(value) || value < 0) {
        throw new Error(`Enter a valid ${field}.`);
      }
      meta[field] = value;
    }
    meta.priceIncludesTax = body.priceIncludesTax === true;
  }
  return meta;
}

const TAX_CATEGORIES: TaxCategory[] = ["standard", "zeroRated", "exempt"];

export function calculatePurchase(
  lines: PurchaseLineInput[],
  date: string,
  taxRates: TaxRate[],
  priceIncludesTax: boolean,
): PurchaseTotals {
  if (lines.length === 0) {
    throw new Error("Add at least one purchase item.");
  }
  let standardMinor = 0;
  let otherMinor = 0;
  let grossMinor = 0;
  for (const line of lines) {
    const quantity = Number(line.quantity);
    const unitCostMinor = Number(line.unitCostMinor);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error("Item quantity must be a whole number above zero.");
    }
    if (!Number.isInteger(unitCostMinor) || unitCostMinor < 0) {
      throw new Error("Enter a valid item unit cost.");
    }
    if (!TAX_CATEGORIES.includes(line.taxCategory)) {
      throw new Error("Choose a valid tax category.");
    }
    const lineTotal = quantity * unitCostMinor;
    grossMinor += lineTotal;
    if (line.taxCategory === "standard") {
      standardMinor += lineTotal;
    } else {
      otherMinor += lineTotal;
    }
  }
  if (grossMinor <= 0) {
    throw new Error("Add at least one item with a cost above zero.");
  }

  const tax = calculateGhanaTaxWithRates(
    {
      amountMinor: standardMinor,
      taxCategory: "standard",
      priceIncludesTax,
    },
    resolveTaxRates(taxRates, date),
  );
  return {
    grossMinor,
    subtotalMinor: tax.taxableMinor + otherMinor,
    vatMinor: tax.vatMinor,
    nhilMinor: tax.nhilMinor,
    getfundMinor: tax.getfundMinor,
    totalTaxMinor: tax.totalTaxMinor,
    totalMinor: tax.totalMinor + otherMinor,
  };
}

export function purchasePaymentTotal(vouchers: Voucher[], purchaseId: string): number {
  return vouchers
    .filter((voucher) => voucher.status !== "reversed")
    .filter(
      (voucher) =>
        voucher.type === "payment" && voucher.purchaseVoucherId === purchaseId,
    )
    .reduce(
      (sum, voucher) =>
        sum + Number(voucher.baseAmountGhsMinor || voucher.totalDebitMinor || 0),
      0,
    );
}

export function purchaseReturnTotal(vouchers: Voucher[], purchaseId: string): number {
  return vouchers
    .filter((voucher) => voucher.status !== "reversed")
    .filter(
      (voucher) =>
        voucher.type === "debitNote" &&
        voucher.sourceDocumentType === "purchase" &&
        voucher.sourceDocumentId === purchaseId,
    )
    .reduce(
      (sum, voucher) =>
        sum +
        Number(
          voucher.baseAmountGhsMinor ||
            (voucher.returnLines ?? []).reduce(
              (lineSum, line) => lineSum + Number(line.totalMinor || 0),
              0,
            ),
        ),
      0,
    );
}

export function purchaseStatus(
  totalMinor: number,
  paidMinor: number,
  returnedMinor = 0,
): string {
  const payableMinor = Math.max(0, totalMinor - returnedMinor);
  if (returnedMinor >= totalMinor && totalMinor > 0) {
    return "Fully returned";
  }
  if (paidMinor >= payableMinor && payableMinor > 0) {
    return "Paid";
  }
  if (returnedMinor > 0) {
    return "Partially returned";
  }
  if (paidMinor > 0) {
    return "Partially paid";
  }
  return "Unpaid";
}

export interface PurchaseRow {
  id: string;
  number: string;
  date: string;
  supplierId: string;
  supplier: string;
  reference: string;
  currency: Currency;
  totalMinor: number;
  returnedMinor: number;
  paidMinor: number;
  balanceMinor: number;
  status: string;
}

export function purchaseRows(
  vouchers: Voucher[],
  parties: Array<{ id: string; name: string }>,
): PurchaseRow[] {
  return vouchers
    .filter((voucher) => voucher.type === "purchase" && voucher.status !== "reversed")
    .map((voucher) => {
      const id = String(voucher.id ?? "");
      const totalMinor = Number(
        voucher.baseAmountGhsMinor || voucher.totalDebitMinor || 0,
      );
      const paidMinor = purchasePaymentTotal(vouchers, id);
      const returnedMinor = purchaseReturnTotal(vouchers, id);
      const payableMinor = Math.max(0, totalMinor - returnedMinor);
      return {
        id,
        number: voucher.number,
        date: voucher.date,
        supplierId: String(voucher.partyId ?? ""),
        supplier:
          parties.find((party) => party.id === voucher.partyId)?.name ??
          String(voucher.partyId ?? ""),
        reference: String(voucher.supplierInvoiceNumber ?? ""),
        currency: voucher.currency,
        totalMinor,
        returnedMinor,
        paidMinor,
        balanceMinor: Math.max(0, payableMinor - paidMinor),
        status: purchaseStatus(totalMinor, paidMinor, returnedMinor),
      };
    })
    .sort(
      (a, b) =>
        String(b.date).localeCompare(String(a.date)) ||
        String(b.number).localeCompare(String(a.number)),
    );
}

export interface PurchaseFilters {
  supplierId?: string;
  fromDate?: string;
  toDate?: string;
}

export function filterPurchaseRows(
  rows: PurchaseRow[],
  filters: PurchaseFilters,
): PurchaseRow[] {
  return rows.filter((row) => {
    if (filters.supplierId && row.supplierId !== filters.supplierId) {
      return false;
    }
    if (filters.fromDate && row.date < filters.fromDate) {
      return false;
    }
    if (filters.toDate && row.date > filters.toDate) {
      return false;
    }
    return true;
  });
}
