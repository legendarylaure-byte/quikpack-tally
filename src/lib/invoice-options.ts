import type { TaxRate } from "./domain";

type OptionRow = Record<string, unknown> & { id: string };

export interface InvoicePartyOption {
  id: string;
  name: string;
  type?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  billingAddress?: string;
  shippingAddress?: string;
  tin?: string;
  currency?: string;
  paymentTermsDays?: number;
  customFields?: Record<string, string>;
}

export interface InvoiceItemOption {
  id: string;
  name: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  salePriceMinor: number;
  purchasePriceMinor?: number;
  taxCategory: string;
}

export interface InvoiceOptions {
  parties: InvoicePartyOption[];
  items: InvoiceItemOption[];
  taxRates: TaxRate[];
}

function finiteNumber(value: unknown): number {
  const result = Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function text(value: unknown): string | undefined {
  const result = String(value ?? "").trim();
  return result || undefined;
}

function customFields(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    const textValue = text(entry);
    if (textValue) {
      result[key] = textValue;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function invoiceOptions(
  parties: OptionRow[],
  items: OptionRow[],
  taxRates: OptionRow[],
): InvoiceOptions {
  return {
    parties: parties
      .filter((party) => {
        const type = text(party.type)?.toLowerCase();
        return !type || type === "customer" || type === "both";
      })
      .map((party) => {
        const option: InvoicePartyOption = {
          id: party.id,
          name: String(party.name ?? party.id),
        };
        const fields: Array<[keyof InvoicePartyOption, unknown]> = [
          ["type", party.type],
          ["contactPerson", party.contactPerson],
          ["email", party.email],
          ["phone", party.phone],
          ["address", party.address],
          ["billingAddress", party.billingAddress],
          ["shippingAddress", party.shippingAddress],
          ["tin", party.tin],
          ["currency", party.currency],
        ];
        for (const [key, value] of fields) {
          const result = text(value);
          if (result) {
            (option as unknown as Record<string, unknown>)[key] = result;
          }
        }
        const terms = finiteNumber(party.paymentTermsDays);
        if (terms > 0) {
          option.paymentTermsDays = terms;
        }
        const extra = customFields(party.customFields);
        if (extra) {
          option.customFields = extra;
        }
        return option;
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    items: items
      .map((item) => {
        const option: InvoiceItemOption = {
          id: item.id,
          name: String(item.name ?? item.id),
          salePriceMinor: finiteNumber(item.salePriceMinor),
          taxCategory: String(item.taxCategory ?? "standard"),
        };
        for (const key of ["sku", "barcode", "unit"] as const) {
          const value = text(item[key]);
          if (value) {
            option[key] = value;
          }
        }
        const purchasePrice = Number(item.purchasePriceMinor);
        if (Number.isFinite(purchasePrice) && purchasePrice > 0) {
          option.purchasePriceMinor = purchasePrice;
        }
        return option;
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    taxRates: taxRates
      .map((row) => {
        const rate: TaxRate = {
          name: row.name as TaxRate["name"],
          rate: finiteNumber(row.rate),
          effectiveFrom: String(row.effectiveFrom ?? ""),
        };
        if (row.effectiveTo) {
          rate.effectiveTo = String(row.effectiveTo);
        }
        if (row.note) {
          rate.note = String(row.note);
        }
        return rate;
      })
      .sort(
        (a, b) =>
          a.effectiveFrom.localeCompare(b.effectiveFrom) ||
          a.name.localeCompare(b.name),
      ),
  };
}
