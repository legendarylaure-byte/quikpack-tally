import type { Invoice } from "./domain";

export interface WaybillCustomer {
  name: string;
  contactPerson?: string;
  billingAddress?: string;
  shippingAddress?: string;
  tin?: string;
  phone?: string;
  email?: string;
}

function text(value: unknown): string | undefined {
  const result = String(value ?? "").trim();
  return result || undefined;
}

export function waybillCustomerFromParty(
  party: Record<string, unknown> | null | undefined,
): WaybillCustomer | null {
  if (!party) {
    return null;
  }
  const name = text(party.name);
  if (!name) {
    return null;
  }
  return {
    name,
    contactPerson: text(party.contactPerson),
    billingAddress: text(party.billingAddress) ?? text(party.address),
    shippingAddress: text(party.shippingAddress) ?? text(party.billingAddress) ?? text(party.address),
    tin: text(party.tin),
    phone: text(party.phone),
    email: text(party.email),
  };
}

export function waybillCustomerLines(customer: WaybillCustomer): string[] {
  return [
    customer.name,
    customer.contactPerson ? `Contact: ${customer.contactPerson}` : "",
    customer.billingAddress ? `Billing address: ${customer.billingAddress}` : "",
    customer.shippingAddress ? `Shipping address: ${customer.shippingAddress}` : "",
    customer.tin ? `TIN: ${customer.tin}` : "",
    customer.phone ? `Phone: ${customer.phone}` : "",
    customer.email ? `Email: ${customer.email}` : "",
  ].filter(Boolean);
}

export function waybillPostedDate(invoice: Pick<Invoice, "waybillApprovedAt" | "waybillGeneratedAt">): string {
  const value = invoice.waybillApprovedAt || invoice.waybillGeneratedAt || "";
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function waybillSearchReference(invoice: Invoice): string {
  return String(invoice.waybillInvoiceRef ?? invoice.number ?? "");
}
