import { CURRENCIES } from "./constants";
import type { Currency } from "./domain";
import type { InvoicePartyOption } from "./invoice-options";

export interface PartyAutofillValues {
  partyId: string;
  billTo: string;
  shipTo: string;
  brandName: string;
  brandAddress: string;
  brandTin: string;
  brandEmail: string;
  brandPhone: string;
  currency?: Currency;
  exchangeRate?: string;
  dueDate?: string;
}

export function addDaysToIso(dateIso: string, days: number): string {
  const date = new Date(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) {
    return dateIso;
  }
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function autofillFromParty(
  party: InvoicePartyOption,
  invoiceDate: string,
): PartyAutofillValues {
  const billing = party.billingAddress || party.address || "";
  const shipping = party.shippingAddress || billing;
  const values: PartyAutofillValues = {
    partyId: party.id,
    billTo: billing,
    shipTo: shipping,
    brandName: party.name,
    brandAddress: billing,
    brandTin: party.tin ?? "",
    brandEmail: party.email ?? "",
    brandPhone: party.phone ?? "",
  };

  if (CURRENCIES.includes(party.currency as Currency)) {
    values.currency = party.currency as Currency;
    values.exchangeRate = party.currency === "GHS" ? "1" : "";
  }

  const terms = Number(party.paymentTermsDays ?? 0);
  if (Number.isFinite(terms) && terms > 0) {
    values.dueDate = addDaysToIso(invoiceDate, Math.floor(terms));
  }

  return values;
}
