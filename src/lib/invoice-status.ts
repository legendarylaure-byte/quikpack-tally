import type { Invoice } from "./domain";

export type InvoiceStatus = Invoice["status"];

const NEXT_STATUSES: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ["sent", "paid", "void"],
  sent: ["paid", "void"],
  paid: [],
  void: [],
};

export function canChangeInvoiceStatus(
  current: InvoiceStatus,
  next: InvoiceStatus,
): boolean {
  return current === next || NEXT_STATUSES[current].includes(next);
}

export function fullPaymentMinor(invoice: Pick<Invoice, "totalMinor">): number {
  const total = Number(invoice.totalMinor ?? 0);
  return Number.isInteger(total) && total >= 0 ? total : 0;
}

export function prepareInvoicePatch(
  invoice: Pick<Invoice, "status" | "totalMinor">,
  body: Record<string, unknown>,
): { patch?: Record<string, unknown>; error?: string } {
  const patch: Record<string, unknown> = {};
  if (typeof body.notes === "string") {
    patch.notes = body.notes.slice(0, 2000);
  }

  if (body.status !== undefined) {
    const status = String(body.status) as InvoiceStatus;
    if (!["draft", "sent", "paid", "void"].includes(status)) {
      return { error: "Invalid invoice status." };
    }
    if (status === "paid") {
      return { error: "Use Record full payment to post a payment." };
    }
    if (!canChangeInvoiceStatus(invoice.status, status)) {
      return { error: `Cannot change invoice from ${invoice.status} to ${status}.` };
    }
    patch.status = status;
  }

  if (Object.keys(patch).length === 0) {
    return { error: "Nothing to update." };
  }
  return { patch };
}
