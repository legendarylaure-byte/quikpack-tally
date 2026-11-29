import { FieldValue } from "firebase-admin/firestore";
import { logActivityAsync, writeActivity, type ActivityActor } from "./activity";
import { collectionRef, getDoc, createDoc, updateDoc } from "./data";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  rememberFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import type { Currency, Invoice } from "./domain";
import { getAdminDb } from "./firebase-admin";
import { fullPaymentMinor } from "./invoice-status";
import { MAIN_COMPANY_ID } from "./permissions";
import { convertToGhs } from "./money";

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
): FullPaymentPlan {
  if (invoice.status === "void") {
    throw new InvoicePaymentError("Void invoices cannot be paid.", 409);
  }
  const total = fullPaymentMinor(invoice);
  const paid = Number.isFinite(recordedPaidMinor) && recordedPaidMinor > 0 ? recordedPaidMinor : 0;
  if (paid >= total) {
    throw new InvoicePaymentError("This invoice is already fully paid.", 409);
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
    method: "other" as const,
    reference: `Full payment of ${invoice.number}`,
    companyId: MAIN_COMPANY_ID,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: uid,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: uid,
  };
}

export async function recordFullPayment(id: string, actor: ActivityActor) {
  // shortcut: dev fallback is non-atomic; production always uses the transaction below.
  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return recordFullPaymentFallback(id, actor);
  }

  const uid = actor.uid;
  const db = getAdminDb();
  const invoiceRef = collectionRef("invoices").doc(id);
  const paymentRef = collectionRef("payments").doc();

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(invoiceRef);
    if (!snapshot.exists) {
      throw new InvoicePaymentError("Invoice not found.", 404);
    }
    const paymentSnapshot = await transaction.get(
      collectionRef("payments").where("invoiceId", "==", id),
    );
    const invoice = { id, ...(snapshot.data() ?? {}) } as Invoice & { id: string };
    const paymentTotal = paymentSnapshot.docs.reduce(
      (sum, doc) => sum + Number(doc.data().amountMinor ?? 0),
      0,
    );
    const plan = planFullPayment(
      invoice,
      Math.max(Number(invoice.amountPaidMinor ?? 0), paymentTotal),
    );

    transaction.update(invoiceRef, {
      status: "paid",
      amountPaidMinor: plan.amountPaidMinor,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: uid,
    });
    transaction.set(paymentRef, paymentRecord(invoice, plan, uid, paymentRef.id));
    writeActivity(transaction, actor, {
      action: "invoice.pay_full",
      collection: "invoices",
      documentId: id,
      number: invoice.number,
      summary: `Recorded full payment for ${invoice.number}`,
      meta: {
        paymentId: paymentRef.id,
        amountMinor: plan.amountMinor,
        currency: invoice.currency,
      },
    });

    return { paymentId: paymentRef.id, amountPaidMinor: plan.amountPaidMinor };
  });
}

async function recordFullPaymentFallback(id: string, actor: ActivityActor) {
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
  const invoice = item as unknown as Invoice & { id: string };
  const plan = planFullPayment(
    invoice,
    Math.max(Number(invoice.amountPaidMinor ?? 0), paymentTotal),
  );

  const paymentId = await createDoc(
    "payments",
    paymentRecord(invoice, plan, uid, ""),
    actor,
    undefined,
    { activity: false },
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
  rememberFallbackRecord("payments", {
    ...paymentRecord(invoice, plan, uid, paymentId),
    id: paymentId,
  });

  return { paymentId, amountPaidMinor: plan.amountPaidMinor };
}
