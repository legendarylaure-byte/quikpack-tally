import { NextResponse } from "next/server";
import { requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import type { InvoicePartyOption } from "@/lib/invoice-options";
import { invoiceOptions } from "@/lib/invoice-options";
import { voucherOptions } from "@/lib/voucher-options";

function text(value: unknown): string | undefined {
  const result = String(value ?? "").trim();
  return result || undefined;
}

export async function GET(request: Request) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  try {
    const [accounts, parties, items, taxRates] = await Promise.all([
      listDocs("accounts"),
      listDocs("parties"),
      listDocs("items"),
      listDocs("taxRates"),
    ]);
    const supplierParties: InvoicePartyOption[] = parties
      .filter((party) => ["supplier", "both"].includes(String(party.type)))
      .map((party) => {
        const option: InvoicePartyOption = {
          id: party.id,
          name: String(party.name ?? party.id),
        };
        for (const key of [
          "type",
          "contactPerson",
          "email",
          "phone",
          "address",
          "billingAddress",
          "shippingAddress",
          "tin",
          "currency",
        ] as const) {
          const value = text(party[key]);
          if (value) {
            option[key] = value;
          }
        }
        return option;
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return NextResponse.json({
      accounts: voucherOptions(accounts, parties).accounts,
      parties: supplierParties,
      items: items
        .map((item) => ({
          id: item.id,
          name: String(item.name ?? item.id),
          sku: String(item.sku ?? ""),
          barcode: String(item.barcode ?? ""),
          unit: String(item.unit ?? ""),
          salePriceMinor: Number(item.salePriceMinor ?? 0),
          purchasePriceMinor: Number(item.purchasePriceMinor ?? 0),
          taxCategory: String(item.taxCategory ?? "standard"),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      taxRates: invoiceOptions([], items, taxRates).taxRates,
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
