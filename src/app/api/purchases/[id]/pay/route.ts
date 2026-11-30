import { NextResponse } from "next/server";
import { isIsoDate, readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { collectionRef, listDocs } from "@/lib/data";
import type { Account, Voucher } from "@/lib/domain";
import { ConflictError, errorStatus, getErrorMessage } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import { purchasePaymentTotal, purchaseReturnTotal } from "@/lib/purchase";
import { writeVoucherWithStock } from "@/lib/voucher-posting";

type Context = { params: Promise<{ id: string }> };

function isCashOrBank(account: Account): boolean {
  return (
    account.code === "1000" ||
    account.code === "1100" ||
    /cash|bank/i.test(account.name)
  );
}

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant", "cashier"].includes(member.role)) {
    return NextResponse.json({ error: "You cannot record payments." }, { status: 403 });
  }

  const body = await readBody(request);
  if (body instanceof NextResponse) {
    return body;
  }
  const date = String(body.date ?? "");
  const amountMinor = Number(body.amountMinor ?? 0);
  const accountId = String(body.accountId ?? "");
  if (!isIsoDate(date)) {
    return NextResponse.json({ error: "Enter a valid payment date." }, { status: 400 });
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return NextResponse.json(
      { error: "Enter a payment amount above zero." },
      { status: 400 },
    );
  }

  const { id } = await context.params;
  try {
    const [voucherDocs, accountDocs] = await Promise.all([
      listDocs("vouchers"),
      listDocs("accounts"),
    ]);
    const purchase = voucherDocs.find(
      (voucher) => String(voucher.id) === id,
    ) as unknown as Voucher | undefined;
    if (!purchase || purchase.type !== "purchase" || purchase.status === "reversed") {
      return NextResponse.json({ error: "Purchase not found." }, { status: 404 });
    }

    const accounts = accountDocs as unknown as Account[];
    const paymentAccount = accounts.find((account) => account.id === accountId);
    if (!paymentAccount || !isCashOrBank(paymentAccount)) {
      return NextResponse.json(
        { error: "Choose a Cash or Bank account." },
        { status: 400 },
      );
    }
    const payableLine = (purchase.lines ?? []).find(
      (line) => Number(line.creditMinor ?? 0) > 0,
    );
    const payableAccount = accounts.find(
      (account) => account.id === payableLine?.accountId,
    );
    if (!payableAccount) {
      return NextResponse.json(
        { error: "The purchase payable account is missing." },
        { status: 409 },
      );
    }

    const totalMinor = Number(
      purchase.baseAmountGhsMinor || purchase.totalDebitMinor || 0,
    );
    const paidMinor = purchasePaymentTotal(
      voucherDocs as unknown as Voucher[],
      id,
    );
    const returnedMinor = purchaseReturnTotal(
      voucherDocs as unknown as Voucher[],
      id,
    );
    const payableMinor = Math.max(0, totalMinor - returnedMinor);
    if (amountMinor > payableMinor - paidMinor) {
      return NextResponse.json(
        { error: "Payment is greater than the outstanding balance." },
        { status: 400 },
      );
    }

    const supplierName = purchase.partyId || "supplier";
    const number = await nextNumber("vouchers", "PMT", date);
    const voucher: Omit<Voucher, "id"> = {
      number,
      type: "payment",
      date,
      partyId: String(purchase.partyId ?? ""),
      narration:
        String(body.narration ?? "").trim() ||
        `Payment to ${supplierName} for ${purchase.number}`,
      currency: "GHS",
      exchangeRate: 1,
      baseAmountGhsMinor: amountMinor,
      lines: [
        {
          accountId: payableAccount.id ?? "",
          debitMinor: amountMinor,
          creditMinor: 0,
          description: `Settlement of ${purchase.number}`,
        },
        {
          accountId: paymentAccount.id ?? "",
          debitMinor: 0,
          creditMinor: amountMinor,
          description: paymentAccount.code === "1100" ? "Bank paid" : "Cash paid",
        },
      ],
      totalDebitMinor: amountMinor,
      totalCreditMinor: amountMinor,
      status: "posted",
      branch: String(purchase.branch ?? "Main"),
      vatMinor: 0,
      nhilMinor: 0,
      getfundMinor: 0,
      purchaseVoucherId: id,
    };
    const { id: paymentId } = await writeVoucherWithStock(
      voucher,
      [],
      activityActor(member),
      undefined,
      async (transaction) => {
        const purchaseRef = collectionRef("vouchers").doc(id);
        const [currentSnapshot, paymentSnapshot, returnSnapshot] = await Promise.all([
          transaction.get(purchaseRef),
          transaction.get(
            collectionRef("vouchers").where("purchaseVoucherId", "==", id),
          ),
          transaction.get(
            collectionRef("vouchers").where("sourceDocumentId", "==", id),
          ),
        ]);
        const current = currentSnapshot.data() as Voucher | undefined;
        if (
          !currentSnapshot.exists ||
          current?.type !== "purchase" ||
          current.status === "reversed"
        ) {
          throw new ConflictError("Purchase not found.");
        }
        const currentTotal = Number(
          current.baseAmountGhsMinor || current.totalDebitMinor || 0,
        );
        const linkedVouchers = [
          ...paymentSnapshot.docs,
          ...returnSnapshot.docs,
        ].map((doc) => ({ ...doc.data(), id: doc.id }) as unknown as Voucher);
        const currentPaid = purchasePaymentTotal(linkedVouchers, id);
        const currentReturned = purchaseReturnTotal(linkedVouchers, id);
        const currentPayable = Math.max(0, currentTotal - currentReturned);
        if (amountMinor > currentPayable - currentPaid) {
          throw new ConflictError(
            "Payment is greater than the outstanding balance.",
          );
        }
      },
    );
    return NextResponse.json(
      {
        id: paymentId,
        number,
        paidMinor: paidMinor + amountMinor,
        balanceMinor: payableMinor - paidMinor - amountMinor,
      },
      { status: 201 },
    );
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) },
      { status: errorStatus(error) },
    );
  }
}
