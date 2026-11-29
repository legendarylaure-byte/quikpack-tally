import type { InvoicePartyOption } from "./invoice-options";

function normalize(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function digits(value: unknown): string {
  return String(value ?? "").replace(/\D/g, "");
}

function searchText(party: InvoicePartyOption): string {
  const custom = party.customFields
    ? Object.entries(party.customFields)
        .flatMap(([key, value]) => [key, value])
        .map(normalize)
        .join(" ")
    : "";
  return normalize(
    [
      party.name,
      party.contactPerson,
      party.phone,
      party.email,
      party.address,
      party.billingAddress,
      party.shippingAddress,
      party.tin,
      party.currency,
      custom,
    ].join(" "),
  );
}

export function filterInvoiceParties(
  parties: InvoicePartyOption[],
  query: string,
): InvoicePartyOption[] {
  const normalized = normalize(query);
  if (!normalized) {
    return parties;
  }

  const terms = normalized.split(/\s+/).filter(Boolean);
  const phone = digits(query);
  return parties.filter((party) => {
    const text = searchText(party);
    if (terms.every((term) => text.includes(term))) {
      return true;
    }
    return phone.length >= 3 && digits(party.phone).includes(phone);
  });
}
