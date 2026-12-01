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

export function normalizeTin(value: unknown): string {
  return String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function text(body: Record<string, unknown>, key: string, max: number): string {
  const value = String(body[key] ?? "").trim();
  if (value.length > max) {
    throw new Error(`${key} must be ${max} characters or fewer.`);
  }
  return value;
}

function requiredText(body: Record<string, unknown>, key: string, max: number, label = key): string {
  const value = text(body, key, max);
  if (!value) {
    throw new Error(`Enter ${label}.`);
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
    const address = text(body, "address", 500);
    const billingAddress = text(body, "billingAddress", 500) || address;
    const shippingAddress = text(body, "shippingAddress", 500) || billingAddress;
    const tin = text(body, "tin", 50);
    const email = text(body, "email", 200);
    const phone = text(body, "phone", 50);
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
        ...(tin ? { tin, tinKey: normalizeTin(tin) } : {}),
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
  const purchasePriceMinor = parseMoney(
    String(body.purchasePriceMinor ?? body.purchasePrice ?? 0),
  );
  if (purchasePriceMinor < 0) {
    throw new Error("Purchase price cannot be negative.");
  }

  const sku = requiredText(body, "sku", 50, "an item SKU").toUpperCase();
  const unit = requiredText(body, "unit", 30, "a unit");
  const reorderLevel = Number(body.reorderLevel ?? 0);
  if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
    throw new Error("Reorder level must be zero or more.");
  }
  const trackStock = !["false", "0", "no"].includes(
    String(body.trackStock ?? "true").trim().toLowerCase(),
  );

  return {
    collection: "items",
    name,
    data: {
      sku,
      name,
      unit,
      taxCategory,
      salePriceMinor,
      purchasePriceMinor,
      reorderLevel,
      trackStock,
      resellable: true,
    },
  };
}

export function prepareSupplierQuickAdd(
  body: Record<string, unknown>,
): PreparedInvoiceQuickAdd {
  const prepared = prepareInvoiceQuickAdd({ ...body, kind: "customer", type: "supplier" });
  for (const [field, label] of [
    ["tin", "a TIN"],
    ["phone", "a phone number"],
    ["address", "an address"],
  ] as const) {
    if (!String(body[field] ?? "").trim()) {
      throw new Error(`Enter ${label}.`);
    }
  }
  return prepared;
}
