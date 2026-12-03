import { NextResponse } from "next/server";
import { isIsoDate, readBody } from "@/lib/api-body";
import { activityActor, requireMember } from "@/lib/api-member";
import { collectionRef, invalidateDataCache, listDocs } from "@/lib/data";
import { DEMO_FALLBACK, patchFallbackRecord } from "@/lib/demo-fallback";
import type { Account, Invoice, StockDoc, Voucher } from "@/lib/domain";
import { ConflictError, errorStatus, getErrorMessage } from "@/lib/errors";
import { nextNumber } from "@/lib/numbering";
import {
  buildReturnLines,
  buildSalesReturnVoucher,
  creditedInvoiceMinor,
  invoiceReturnableLines,
  isSalesReturn,
  ReturnError,
  returnStockCost,
  validateReturnSelection,
} from "@/lib/returns";
import { writeVoucherWithStock } from "@/lib/voucher-posting";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  const { id } = await context.params;
  try {
    const [invoiceDocs, voucherDocs] = await Promise.all([
      listDocs("invoices"),
      listDocs("vouchers"),
    ]);
    const invoice = invoiceDocs.find((row) => String(row.id) === id);
    if (!invoice || invoice.status === "void" || invoice.status === "draft") {
      return NextResponse.json({ error: "Posted invoice not found." }, { status: 404 });
    }
    return NextResponse.json({
      id,
      number: String(invoice.number ?? ""),
      partyId: String(invoice.partyId ?? ""),
      date: String(invoice.date ?? ""),
      currency: String(invoice.currency ?? "GHS"),
      lines: invoiceReturnableLines(
        invoice as unknown as Invoice & { id: string },
        voucherDocs as unknown as Voucher[],
      ),
    });
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) },
      { status: errorStatus(error) },
    );
  }
}

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json(
      { error: "You cannot post sales returns." },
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
    const [invoiceDocs, voucherDocs, accountDocs, stockDocs, itemDocs] = await Promise.all([
      listDocs("invoices"),
      listDocs("vouchers"),
      listDocs("accounts"),
      listDocs("stock"),
      listDocs("items"),
    ]);
    const invoice = invoiceDocs.find((row) => String(row.id) === id) as unknown as
      | (Invoice & { id: string })
      | undefined;
    if (!invoice || invoice.status === "void" || invoice.status === "draft") {
      return NextResponse.json({ error: "Posted invoice not found." }, { status: 404 });
    }
    if (!invoice.ledgerPosted) {
      return NextResponse.json(
        { error: "Generate the waybill before returning items from this invoice." },
        { status: 409 },
      );
    }

    const vouchers = voucherDocs as unknown as Voucher[];
    const returnable = invoiceReturnableLines(invoice, vouchers);
    const selection = validateReturnSelection(returnable, body.lines);
    const returnLines = buildReturnLines(returnable, selection);
    if (returnLines.length === 0) {
      throw new ReturnError("Select at least one item to return.");
    }
    const stockByItem = new Map(
      (stockDocs as unknown as StockDoc[])
        .filter((doc) => String(doc.location ?? "Main") === "Main")
        .map((doc) => [String(doc.itemId), Number(doc.unitCostMinor ?? 0)]),
    );
    const itemCostByItem = new Map(
      (itemDocs as Array<{ id?: string; purchasePriceMinor?: number }>).map((item) => [
        String(item.id ?? ""),
        Number(item.purchasePriceMinor ?? 0),
      ]),
    );
    const number = await nextNumber("vouchers", "CN", date);
    const voucher = buildSalesReturnVoucher({
      invoice,
      accounts: accountDocs as unknown as Account[],
      number,
      date,
      narration:
        String(body.narration ?? "").trim() ||
        `Sales return against ${invoice.number}`,
      returnLines,
      stockCostFor: (line) => returnStockCost(line.itemId, stockByItem, itemCostByItem),
    });
    const returnedMinor = returnLines.reduce((sum, line) => sum + line.totalMinor, 0);
    const actor = activityActor(member);

    const creditedMinor = creditedInvoiceMinor([...vouchers, voucher], id);
    const { id: voucherId } = await writeVoucherWithStock(
      voucher,
      voucher.itemLines ?? [],
      actor,
      undefined,
      async (transaction) => {
        const [sourceSnapshot, noteSnapshot] = await Promise.all([
          transaction.get(collectionRef("invoices").doc(id)),
          transaction.get(
            collectionRef("vouchers").where("sourceDocumentId", "==", id),
          ),
        ]);
        const current = sourceSnapshot.data() as Invoice | undefined;
        if (
          !sourceSnapshot.exists ||
          !current ||
          current.status === "void" ||
          current.status === "draft" ||
          !current.ledgerPosted
        ) {
          throw new ConflictError("Posted invoice not found.");
        }
        const prior = noteSnapshot.docs
          .map((doc) => ({ ...(doc.data() as Voucher), id: doc.id }))
          .filter(isSalesReturn);
        validateReturnSelection(
          invoiceReturnableLines({ ...(current as Invoice), id }, prior),
          selection,
        );
        transaction.update(sourceSnapshot.ref, {
          creditedMinor: creditedInvoiceMinor(prior, id) + returnedMinor,
          updatedBy: actor.uid,
        });
      },
    );

    if (DEMO_FALLBACK) {
      // shortcut: quota-blocked demo returns need the invoice credit in the in-memory fallback.
      patchFallbackRecord("invoices", id, { creditedMinor, updatedBy: actor.uid });
      invalidateDataCache("invoices");
    }

    return NextResponse.json(
      {
        id: voucherId,
        number,
        returnedMinor,
        creditedMinor,
        lines: returnLines,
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
