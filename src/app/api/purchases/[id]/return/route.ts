import { NextResponse } from "next/server";
import { isIsoDate, readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { collectionRef, listDocs } from "@/lib/data";
import type { Account, Voucher } from "@/lib/domain";
import { ConflictError, errorStatus, getErrorMessage } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import {
  buildPurchaseReturnVoucher,
  buildReturnLines,
  isPurchaseReturn,
  purchaseReturnableLines,
  ReturnError,
  validateReturnSelection,
} from "@/lib/returns";
import { writeVoucherWithStock } from "@/lib/voucher-posting";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  const { id } = await context.params;
  try {
    const vouchers = (await listDocs("vouchers")) as unknown as Voucher[];
    const purchase = vouchers.find((voucher) => String(voucher.id) === id);
    if (!purchase || purchase.type !== "purchase" || purchase.status === "reversed") {
      return NextResponse.json({ error: "Purchase not found." }, { status: 404 });
    }
    return NextResponse.json({
      id,
      number: purchase.number,
      partyId: purchase.partyId ?? "",
      date: purchase.date,
      currency: purchase.currency ?? "GHS",
      lines: purchaseReturnableLines({ ...purchase, id }, vouchers),
    });
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) },
      { status: errorStatus(error) },
    );
  }
}

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json(
      { error: "You cannot post purchase returns." },
      { status: 403 },
    );
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }
  const date = String(body.date ?? "");
  if (!isIsoDate(date)) {
    return NextResponse.json({ error: "Enter a valid return date." }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const [voucherDocs, accountDocs] = await Promise.all([
      listDocs("vouchers"),
      listDocs("accounts"),
    ]);
    const vouchers = voucherDocs as unknown as Voucher[];
    const purchase = vouchers.find((voucher) => String(voucher.id) === id);
    if (!purchase || purchase.type !== "purchase" || purchase.status === "reversed") {
      return NextResponse.json({ error: "Purchase not found." }, { status: 404 });
    }

    const returnable = purchaseReturnableLines({ ...purchase, id }, vouchers);
    const selection = validateReturnSelection(returnable, body.lines);
    const returnLines = buildReturnLines(returnable, selection);
    if (returnLines.length === 0) {
      throw new ReturnError("Select at least one item to return.");
    }
    const number = await nextNumber("vouchers", "DN", date);
    const voucher = buildPurchaseReturnVoucher({
      purchase: { ...purchase, id },
      accounts: accountDocs as unknown as Account[],
      number,
      date,
      narration:
        String(body.narration ?? "").trim() ||
        `Purchase return against ${purchase.number}`,
      returnLines,
    });
    const returnedMinor = returnLines.reduce((sum, line) => sum + line.totalMinor, 0);

    const { id: voucherId } = await writeVoucherWithStock(
      voucher,
      voucher.itemLines ?? [],
      activityActor(member),
      undefined,
      async (transaction) => {
        const [sourceSnapshot, noteSnapshot] = await Promise.all([
          transaction.get(collectionRef("vouchers").doc(id)),
          transaction.get(
            collectionRef("vouchers").where("sourceDocumentId", "==", id),
          ),
        ]);
        const current = sourceSnapshot.data() as Voucher | undefined;
        if (
          !sourceSnapshot.exists ||
          current?.type !== "purchase" ||
          current.status === "reversed"
        ) {
          throw new ConflictError("Purchase not found.");
        }
        const prior = noteSnapshot.docs
          .map((doc) => ({ ...(doc.data() as Voucher), id: doc.id }))
          .filter(isPurchaseReturn);
        const currentLines = purchaseReturnableLines({ ...current, id }, prior);
        validateReturnSelection(currentLines, selection);
      },
    );

    return NextResponse.json(
      { id: voucherId, number, returnedMinor, lines: returnLines },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) },
      { status: errorStatus(error) },
    );
  }
}
