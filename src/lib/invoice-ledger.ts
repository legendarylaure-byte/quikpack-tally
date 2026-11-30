import type { ActivityActor } from "./activity";
import { createDoc, getDoc, listDocs, updateDoc } from "./data";
import {
  fallbackRecords,
  rememberFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import type { Account, Invoice, Payment, Voucher, VoucherLine } from "./domain";
import { convertToGhs } from "./money";
import { nextNumber } from "./numbering";

function accountId(accounts: Account[], code: string, keyword: string): string {
  const found =
    accounts.find((account) => account.code === code) ??
    accounts.find((account) => account.name.toLowerCase().includes(keyword));
  if (!found?.id) {
    throw new Error(`Missing ${keyword} account.`);
  }
  return found.id;
}

function voucherLine(
  id: string,
  debitMinor: number,
  creditMinor: number,
  description: string,
): VoucherLine {
  return { accountId: id, debitMinor, creditMinor, description };
}

export function salesVoucherRecord(
  invoice: Invoice & { id: string },
  accounts: Account[],
  number: string,
  id: string,
): Voucher & { id: string } {
  const rate = Number(invoice.exchangeRate ?? 1);
  const totalMinor = Number(invoice.baseAmountGhsMinor) || convertToGhs(invoice.totalMinor, rate);
  const vatMinor = convertToGhs(Number(invoice.vatMinor ?? 0), rate);
  const nhilMinor = convertToGhs(Number(invoice.nhilMinor ?? 0), rate);
  const getfundMinor = convertToGhs(Number(invoice.getfundMinor ?? 0), rate);
  const salesMinor = totalMinor - vatMinor - nhilMinor - getfundMinor;
  const lines = [
    voucherLine(accountId(accounts, "1200", "receivable"), totalMinor, 0, `Invoice ${invoice.number}`),
    voucherLine(accountId(accounts, "4000", "sales"), 0, salesMinor, `Sales from ${invoice.number}`),
  ];
  if (vatMinor > 0) {
    lines.push(voucherLine(accountId(accounts, "2100", "vat"), 0, vatMinor, "VAT"));
  }
  if (nhilMinor > 0) {
    lines.push(voucherLine(accountId(accounts, "2200", "nhil"), 0, nhilMinor, "NHIL"));
  }
  if (getfundMinor > 0) {
    lines.push(voucherLine(accountId(accounts, "2300", "getfund"), 0, getfundMinor, "GETFund"));
  }
  return {
    id,
    number,
    type: "sales",
    date: invoice.date,
    partyId: invoice.partyId,
    narration: `Sales from invoice ${invoice.number}`,
    currency: invoice.currency,
    exchangeRate: rate,
    baseAmountGhsMinor: totalMinor,
    lines,
    totalDebitMinor: totalMinor,
    totalCreditMinor: lines.reduce((sum, line) => sum + line.creditMinor, 0),
    status: "posted",
  };
}

export function receiptVoucherRecord(
  payment: Payment & {
    id: string;
    exchangeRate?: number;
    baseAmountGhsMinor?: number;
  },
  invoice: Invoice,
  accounts: Account[],
  number: string,
): Voucher & { id: string } {
  const rate = Number(payment.exchangeRate ?? invoice.exchangeRate ?? 1);
  const amountMinor =
    Number(payment.baseAmountGhsMinor) || convertToGhs(payment.amountMinor, rate);
  const bank = payment.method === "bank";
  const receiptAccount = accountId(accounts, bank ? "1100" : "1000", bank ? "bank" : "cash");
  return {
    id: `receipt-${payment.id}`,
    number,
    type: "receipt",
    date: payment.date,
    partyId: payment.partyId ?? invoice.partyId,
    narration: `Receipt for ${invoice.number}`,
    currency: payment.currency,
    exchangeRate: rate,
    baseAmountGhsMinor: amountMinor,
    lines: [
      voucherLine(receiptAccount, amountMinor, 0, bank ? "Bank received" : "Cash received"),
      voucherLine(accountId(accounts, "1200", "receivable"), 0, amountMinor, `Invoice ${invoice.number}`),
    ],
    totalDebitMinor: amountMinor,
    totalCreditMinor: amountMinor,
    status: "posted",
  };
}

export async function postInvoiceSalesVoucher(
  id: string,
  actor: ActivityActor,
  cachedInvoice?: Record<string, unknown> | null,
): Promise<string | null> {
  const stored = cachedInvoice ?? (await getDoc("invoices", id));
  if (!stored) {
    throw new Error("Invoice not found.");
  }
  const invoice = { id, ...(stored as unknown as Invoice) };
  if (invoice.ledgerPosted || invoice.status === "void") {
    return null;
  }
  const accounts = await listDocs("accounts");
  const number = await nextNumber("vouchers", "SV", invoice.date);
  const voucher = salesVoucherRecord(
    invoice as Invoice & { id: string },
    accounts as unknown as Account[],
    number,
    `sales-${id}`,
  );
  const voucherId = await createDoc(
    "vouchers",
    voucher as unknown as Record<string, unknown>,
    actor,
    voucher.id,
    {
      activity: {
        action: "voucher.sales.post",
        number,
        summary: `Posted sales voucher ${number} for ${invoice.number}`,
        meta: { invoice: invoice.number, totalMinor: voucher.totalDebitMinor },
      },
    },
  );
  await updateDoc(
    "invoices",
    id,
    { ledgerPosted: true, salesVoucherId: voucherId },
    actor,
    { activity: false },
  );
  if (skipFirestoreReads()) {
    rememberFallbackRecord("vouchers", voucher as unknown as Record<string, unknown> & { id: string });
    const local = fallbackRecords("invoices").find((row) => row.id === id);
    if (local) {
      Object.assign(local, { ledgerPosted: true, salesVoucherId: voucherId });
    }
  }
  return voucherId;
}
