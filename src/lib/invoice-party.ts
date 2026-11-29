export interface InvoicePartyFallback {
  billTo: string;
  shipTo: string;
  clientBranding: {
    name: string;
    address: string;
    tin: string;
    email: string;
    phone: string;
  };
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

export function isInvoiceCustomerParty(party: Record<string, unknown>): boolean {
  const type = text(party.type).toLowerCase();
  return !type || type === "customer" || type === "both";
}

export function invoicePartyFallback(
  party: Record<string, unknown> | null,
): InvoicePartyFallback | null {
  if (!party) {
    return null;
  }
  const billing = text(party.billingAddress) || text(party.address);
  const shipping = text(party.shippingAddress) || billing;
  return {
    billTo: billing,
    shipTo: shipping,
    clientBranding: {
      name: text(party.name),
      address: billing,
      tin: text(party.tin),
      email: text(party.email),
      phone: text(party.phone),
    },
  };
}

export function resolveInvoiceBranding(
  provided: unknown,
  fallback: InvoicePartyFallback["clientBranding"] | null,
): { branding?: Record<string, string>; error?: string } {
  if (provided === null) {
    return {};
  }
  const raw =
    provided && typeof provided === "object" && !Array.isArray(provided)
      ? (provided as Record<string, unknown>)
      : undefined;
  if (!raw && !fallback) {
    return {};
  }
  const name = text(raw?.name ?? fallback?.name);
  if (!name) {
    return { error: "Client branding needs a name." };
  }
  return {
    branding: {
      name,
      address: raw ? text(raw.address) : fallback?.address || "",
      tin: raw ? text(raw.tin) : fallback?.tin || "",
      email: raw ? text(raw.email) : fallback?.email || "",
      phone: raw ? text(raw.phone) : fallback?.phone || "",
      logoUrl: raw ? text(raw.logoUrl) : "",
    },
  };
}
