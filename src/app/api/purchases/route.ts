import { NextResponse } from "next/server";
import { requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import type { Party, Voucher } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { purchaseRows } from "@/lib/purchase";

export async function GET(request: Request) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  try {
    const [voucherDocs, partyDocs] = await Promise.all([
      listDocs("vouchers"),
      listDocs("parties"),
    ]);
    const parties = (partyDocs as unknown as Party[]).map((party) => ({
      id: String(party.id ?? ""),
      name: String(party.name ?? party.id ?? ""),
    }));
    return NextResponse.json({
      items: purchaseRows(voucherDocs as unknown as Voucher[], parties),
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
