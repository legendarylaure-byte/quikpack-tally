import { NextResponse } from "next/server";
import { requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import { voucherOptions } from "@/lib/voucher-options";

export async function GET(request: Request) {
  const member = await requireMember(request, "reports");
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
      parties: options.parties,
      items: items
        .map((item) => ({ id: String(item.id ?? ""), name: String(item.name ?? item.id ?? "") }))
        .filter((item) => item.id)
        .sort((a, b) => a.name.localeCompare(b.name)),
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
