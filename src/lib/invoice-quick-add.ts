import { isValidEmail } from "./admin-validation";
import { CURRENCIES } from "./constants";
import type { Currency } from "./domain";
import { parseMoney } from "./money";

export type InvoiceQuickAddKind = "customer" | "item";

export interface PreparedInvoiceQuickAdd {
  collection: "parties" | "items";
  name: string;
  data: Record<string, unknown>;
}

export function invoiceQuickAddRecord(
  prepared: PreparedInvoiceQuickAdd,
  id: string,
): Record<string, unknown> & { id: string } {
  return { id, ...prepared.data };
}

function optionalText(body: Record<string, unknown>, key: string, max: number): string {
  const value = String(body[key] ?? "").trim();
  if (value.length > max) {
    throw new Error(`${key} must be ${max} characters or fewer.`);
  }
  return value;
}

export function prepareInvoiceQuickAdd(
  body: Record<string, unknown>,
): PreparedInvoiceQuickAdd {
  const kind = body.kind;
  if (kind !== "customer" && kind !== "item") {
    throw new Error("Choose customer or item.");
  }

  const name = String(body.name ?? "").trim();
  if (!name || name.length > 120) {
    throw new Error("Enter a name of 120 characters or fewer.");
  }

  if (kind === "customer") {
    const address = optionalText(body, "address", 500);
    const billingAddress = optionalText(body, "billingAddress", 500) || address;
    const shippingAddress = optionalText(body, "shippingAddress", 500) || billingAddress;
    const tin = optionalText(body, "tin", 50);
    const email = optionalText(body, "email", 200);
    const phone = optionalText(body, "phone", 50);
    const currency = String(body.currency ?? "GHS").trim().toUpperCase();
    const paymentTermsRaw = String(body.paymentTermsDays ?? "0").trim();
    const paymentTermsDays = paymentTermsRaw ? Number(paymentTermsRaw) : 0;
    const partyType =
      String(body.type ?? "")
        .trim()
        .toLowerCase() || "customer";

    if (!["customer", "supplier", "both"].includes(partyType)) {
      throw new Error("Choose a valid party type.");
    }
    if (email && !isValidEmail(email)) {
      throw new Error("Enter a valid email address.");
    }
    if (!CURRENCIES.includes(currency as Currency)) {
      throw new Error("Choose a valid currency.");
    }
    if (
      !Number.isInteger(paymentTermsDays) ||
      paymentTermsDays < 0 ||
      paymentTermsDays > 365
    ) {
      throw new Error("Payment terms must be 0 to 365 days.");
    }

    return {
      collection: "parties",
      name,
      data: {
        name,
        nameKey: name.toLowerCase(),
        type: partyType,
        currency,
        creditLimitMinor: 0,
        paymentTermsDays,
        ...(billingAddress ? { address: billingAddress } : {}),
        ...(billingAddress ? { billingAddress } : {}),
        ...(shippingAddress ? { shippingAddress } : {}),
        ...(tin ? { tin } : {}),
        ...(email ? { email } : {}),
        ...(phone ? { phone } : {}),
      },
    };
  }

  const taxCategory = String(body.taxCategory ?? "standard");
  if (!["standard", "zeroRated", "exempt"].includes(taxCategory)) {
    throw new Error("Choose a valid tax category.");
  }

  const salePriceMinor = parseMoney(String(body.salePriceMinor ?? body.salePrice ?? 0));
  if (salePriceMinor < 0) {
    throw new Error("Sale price cannot be negative.");
  }

  const sku =
    String(body.sku ?? "").trim() ||
    name
      .slice(0, 24)
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "") ||
    "ITEM";

  const unit = String(body.unit ?? "").trim() || "piece";
  return {
    collection: "items",
    name,
    data: {
      sku,
      name,
      unit,
      taxCategory,
      salePriceMinor,
      purchasePriceMinor: 0,
      reorderLevel: 0,
      trackStock: false,
      resellable: true,
    },
  };
}
