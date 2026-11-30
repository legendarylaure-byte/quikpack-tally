import { NextResponse } from "next/server";
import { requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import { voucherOptions } from "@/lib/voucher-options";

export async function GET(request: Request) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  try {
    const [accounts, parties, items] = await Promise.all([
      listDocs("accounts"),
      listDocs("parties"),
      listDocs("items"),
    ]);
    const options = voucherOptions(accounts, parties);
    return NextResponse.json({
      accounts: options.accounts,
      parties: parties
        .filter((party) => ["supplier", "both"].includes(String(party.type)))
        .map((party) => ({ id: party.id, name: String(party.name ?? party.id) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      items: items
        .map((item) => ({
          id: item.id,
          name: String(item.name ?? item.id),
          sku: String(item.sku ?? ""),
          purchasePriceMinor: Number(item.purchasePriceMinor ?? 0),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
