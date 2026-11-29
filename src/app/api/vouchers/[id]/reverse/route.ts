import { NextResponse } from "next/server";
import { activityActor, requireMember } from "@/lib/api-member";
import { getDoc } from "@/lib/data";
import type { Voucher, VoucherLine } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import { StockPostingError } from "@/lib/stock-posting";
import { writeVoucherWithStock } from "@/lib/voucher-posting";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot reverse vouchers." }, { status: 403 });
  }

  const { id } = await context.params;
  try {
    const item = await getDoc("vouchers", id);
    if (!item) {
      return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
    }
    if (item.status === "reversed") {
      return NextResponse.json({ error: "This voucher is already reversed." }, { status: 409 });
    }

    const original = item as unknown as Voucher;
    const lines: VoucherLine[] = (original.lines ?? []).map((line) => ({
      accountId: line.accountId,
      debitMinor: Number(line.creditMinor ?? 0),
      creditMinor: Number(line.debitMinor ?? 0),
      description: `Reversal: ${line.description ?? ""}`.trim(),
    }));
    const number = await nextNumber("vouchers", "RV", String(original.date));
    const itemLines = (original.itemLines ?? []).map((line) => ({
      ...line,
      direction: line.direction === "in" ? ("out" as const) : ("in" as const),
    }));
    const reversalDate = new Date().toISOString().slice(0, 10);
    const { id: reversalId } = await writeVoucherWithStock(
      {
        number,
        type: "journal",
        date: reversalDate,
        partyId: original.partyId ?? "",
        narration: `Reversal of ${original.number}`,
        currency: original.currency,
        exchangeRate: original.exchangeRate,
        baseAmountGhsMinor: original.baseAmountGhsMinor,
        lines,
        ...(itemLines.length ? { itemLines } : {}),
        totalDebitMinor: original.totalCreditMinor,
        totalCreditMinor: original.totalDebitMinor,
        status: "posted",
        reversalOf: original.id ?? id,
      },
      itemLines,
      activityActor(member),
      id,
    );

    return NextResponse.json({ id: reversalId, number }, { status: 201 });
  } catch (error) {
    const status = error instanceof StockPostingError ? error.status : 500;
    return NextResponse.json({ error: getErrorMessage(error) }, { status });
  }
}
