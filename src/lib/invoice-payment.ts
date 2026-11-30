import { FieldValue } from "firebase-admin/firestore";
import { logActivityAsync, writeActivity, type ActivityActor } from "./activity";
import { collectionRef, getDoc, createDoc, listDocs, updateDoc } from "./data";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  rememberFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import type { Account, Currency, Invoice, Payment, Voucher } from "./domain";
import { getAdminDb } from "./firebase-admin";
import { receiptVoucherRecord } from "./invoice-ledger";
import { fullPaymentMinor } from "./invoice-status";
import { nextNumber } from "./numbering";
import { MAIN_COMPANY_ID } from "./permissions";
import { convertToGhs } from "./money";
import { creditedInvoiceMinor } from "./returns";

export class InvoicePaymentError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

export interface FullPaymentPlan {
  amountMinor: number;
  amountPaidMinor: number;
  baseAmountGhsMinor: number;
}

export function planFullPayment(
  invoice: Pick<Invoice, "status" | "totalMinor" | "exchangeRate">,
  recordedPaidMinor: number,
  creditedMinor = 0,
): FullPaymentPlan {
  if (invoice.status === "void") {
    throw new InvoicePaymentError("Void invoices cannot be paid.", 409);
  }
  const credited =
    Number.isFinite(creditedMinor) && creditedMinor > 0 ? creditedMinor : 0;
  const total = Math.max(0, fullPaymentMinor(invoice) - credited);
  const paid = Number.isFinite(recordedPaidMinor) && recordedPaidMinor > 0 ? recordedPaidMinor : 0;
  if (paid >= total) {
    throw new InvoicePaymentError(
      "This invoice is already fully paid or fully returned.",
      409,
    );
  }
  const amountMinor = total - paid;
  const rate = Number(invoice.exchangeRate ?? 1);
  let baseAmountGhsMinor: number;
  try {
    baseAmountGhsMinor = convertToGhs(amountMinor, rate);
  } catch (error) {
    throw new InvoicePaymentError(
      error instanceof Error ? error.message : "Invalid exchange rate.",
    );
  }
  return { amountMinor, amountPaidMinor: total, baseAmountGhsMinor };
}

function paymentRecord(
  invoice: Invoice & { id: string },
  plan: FullPaymentPlan,
  uid: string,
  id: string,
  method: Payment["method"] = "other",
) {
  return {
    id,
    invoiceId: invoice.id,
    partyId: invoice.partyId,
    date: new Date().toISOString().slice(0, 10),
    amountMinor: plan.amountMinor,
    currency: (invoice.currency ?? "GHS") as Currency,
    exchangeRate: Number(invoice.exchangeRate ?? 1),
    baseAmountGhsMinor: plan.baseAmountGhsMinor,
    method,
    reference: `Full payment of ${invoice.number}`,
    companyId: MAIN_COMPANY_ID,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: uid,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: uid,
  };
}

export async function recordFullPayment(
  id: string,
  actor: ActivityActor,
  method: Payment["method"] = "other",
) {
  // shortcut: dev fallback is non-atomic; production always uses the transaction below.
  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return recordFullPaymentFallback(id, actor, method);
  }

  const uid = actor.uid;
  const db = getAdminDb();
  const invoiceRef = collectionRef("invoices").doc(id);
  const paymentRef = collectionRef("payments").doc();
  const paymentDate = new Date().toISOString().slice(0, 10);
  const [accounts, receiptNumber] = await Promise.all([
    listDocs("accounts"),
    nextNumber("vouchers", "RV", paymentDate),
  ]);

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(invoiceRef);
    if (!snapshot.exists) {
      throw new InvoicePaymentError("Invoice not found.", 404);
    }
    const [paymentSnapshot, creditSnapshot] = await Promise.all([
      transaction.get(collectionRef("payments").where("invoiceId", "==", id)),
      transaction.get(
        collectionRef("vouchers").where("sourceDocumentId", "==", id),
      ),
    ]);
    const invoice = { id, ...(snapshot.data() ?? {}) } as Invoice & { id: string };
    const paymentTotal = paymentSnapshot.docs.reduce(
      (sum, doc) => sum + Number(doc.data().amountMinor ?? 0),
      0,
    );
    const creditedMinor = creditedInvoiceMinor(
      creditSnapshot.docs.map(
        (doc) => ({ ...doc.data(), id: doc.id }) as unknown as Voucher,
      ),
      id,
    );
    const plan = planFullPayment(
      invoice,
      Math.max(Number(invoice.amountPaidMinor ?? 0), paymentTotal),
      creditedMinor,
    );
    const payment = paymentRecord(invoice, plan, uid, paymentRef.id, method);
    const voucher = receiptVoucherRecord(
      payment as Payment & { id: string; exchangeRate?: number; baseAmountGhsMinor?: number },
      invoice,
      accounts as unknown as Account[],
      receiptNumber,
    );

    transaction.update(invoiceRef, {
      status: "paid",
      amountPaidMinor: plan.amountPaidMinor,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: uid,
    });
    transaction.set(paymentRef, payment);
    transaction.set(collectionRef("vouchers").doc(voucher.id), {
      ...voucher,
      companyId: MAIN_COMPANY_ID,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: uid,
    });
    writeActivity(transaction, actor, {
      action: "invoice.pay_full",
      collection: "invoices",
      documentId: id,
      number: invoice.number,
      summary: `Recorded full payment for ${invoice.number}`,
      meta: {
        paymentId: paymentRef.id,
        voucherId: voucher.id,
        amountMinor: plan.amountMinor,
        currency: invoice.currency,
      },
    });
    writeActivity(transaction, actor, {
      action: "voucher.receipt.post",
      collection: "vouchers",
      documentId: voucher.id,
      number: voucher.number,
      summary: `Posted receipt voucher ${voucher.number} for ${invoice.number}`,
      meta: { invoice: invoice.number, totalMinor: voucher.totalDebitMinor },
    });

    return {
      paymentId: paymentRef.id,
      voucherId: voucher.id,
      amountPaidMinor: plan.amountPaidMinor,
    };
  });
}

async function recordFullPaymentFallback(
  id: string,
  actor: ActivityActor,
  method: Payment["method"],
) {
  const uid = actor.uid;
  const item = await getDoc("invoices", id);
  if (!item) {
    throw new InvoicePaymentError("Invoice not found.", 404);
  }
  const payments = fallbackRecords("payments").filter(
    (row) => row.invoiceId === id,
  );
  const paymentTotal = payments.reduce(
    (sum, row) => sum + Number(row.amountMinor ?? 0),
    0,
  );
  const creditedMinor = creditedInvoiceMinor(
    fallbackRecords("vouchers") as unknown as Voucher[],
    id,
  );
  const invoice = item as unknown as Invoice & { id: string };
  const plan = planFullPayment(
    invoice,
    Math.max(Number(invoice.amountPaidMinor ?? 0), paymentTotal),
    creditedMinor,
  );

  const payment = paymentRecord(invoice, plan, uid, "", method);
  const paymentId = await createDoc("payments", payment, actor, undefined, {
    activity: false,
  });
  const accounts = await listDocs("accounts");
  const voucher = receiptVoucherRecord(
    { ...payment, id: paymentId } as Payment & {
      id: string;
      exchangeRate?: number;
      baseAmountGhsMinor?: number;
    },
    invoice,
    accounts as unknown as Account[],
    await nextNumber("vouchers", "RV", String(payment.date)),
  );
  await createDoc(
    "vouchers",
    voucher as unknown as Record<string, unknown>,
    actor,
    voucher.id,
    {
      activity: {
        action: "voucher.receipt.post",
        number: voucher.number,
        summary: `Posted receipt voucher ${voucher.number} for ${invoice.number}`,
        meta: { invoice: invoice.number, totalMinor: voucher.totalDebitMinor },
      },
    },
  );
  await updateDoc(
    "invoices",
    id,
    { status: "paid", amountPaidMinor: plan.amountPaidMinor },
    actor,
    { activity: false },
  );
  await logActivityAsync(actor, {
    action: "invoice.pay_full",
    collection: "invoices",
    documentId: id,
    number: invoice.number,
    summary: `Recorded full payment for ${invoice.number}`,
    meta: { paymentId, amountMinor: plan.amountMinor, currency: invoice.currency },
  });

  const localInvoice = fallbackRecords("invoices").find((row) => row.id === id);
  if (localInvoice) {
    Object.assign(localInvoice, {
      status: "paid",
      amountPaidMinor: plan.amountPaidMinor,
    });
  }
  rememberFallbackRecord("payments", { ...payment, id: paymentId });
  rememberFallbackRecord("vouchers", voucher as unknown as Record<string, unknown> & { id: string });

  return {
    paymentId,
    voucherId: voucher.id,
    amountPaidMinor: plan.amountPaidMinor,
  };
}
