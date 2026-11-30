import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { logActivityAsync } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { getDoc, listDocs } from "@/lib/data";
import type { Party, Voucher } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { fromMinor } from "@/lib/money";
import {
  resolvePdfCompany,
  stampPdfFooter,
  stampPdfHeader,
} from "@/lib/pdf-branding";
import { purchasePaymentTotal } from "@/lib/purchase";

type Context = { params: Promise<{ id: string }> };
const MARGIN = 14;

function money(minor: number): string {
  return fromMinor(minor).toFixed(2);
}

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "vouchers");
  if (member instanceof NextResponse) {
    return member;
  }

  const { id } = await context.params;
  try {
    const stored = await getDoc("vouchers", id);
    if (!stored) {
      return NextResponse.json({ error: "Purchase not found." }, { status: 404 });
    }
    const voucher = stored as unknown as Voucher;
    if (voucher.type !== "purchase") {
      return NextResponse.json({ error: "Not a purchase voucher." }, { status: 404 });
    }

    const [partyDocs, itemDocs, settingDocs, voucherDocs] = await Promise.all([
      listDocs("parties"),
      listDocs("items"),
      listDocs("settings"),
      listDocs("vouchers"),
    ]);
    const party = partyDocs.find((row) => row.id === voucher.partyId) as
      | Party
      | undefined;
    const company = resolvePdfCompany(
      settingDocs.find((doc) => doc.key === "company") as
        | Record<string, unknown>
        | undefined,
    );
    const itemName = (itemId: string) =>
      String(
        itemDocs.find((item) => item.id === itemId)?.name ??
          itemDocs.find((item) => item.id === itemId)?.sku ??
          itemId,
      );
    const itemSku = (itemId: string) =>
      String(itemDocs.find((item) => item.id === itemId)?.sku ?? "-");
    const paidMinor = purchasePaymentTotal(
      voucherDocs as unknown as Voucher[],
      id,
    );
    const totalMinor = Number(
      voucher.baseAmountGhsMinor || voucher.totalDebitMinor || 0,
    );
    const taxMinor =
      Number(voucher.vatMinor ?? 0) +
      Number(voucher.nhilMinor ?? 0) +
      Number(voucher.getfundMinor ?? 0);
    const subtotalMinor = Number(
      voucher.purchaseSubtotalMinor ?? Math.max(0, totalMinor - taxMinor),
    );

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const width = doc.internal.pageSize.getWidth();
    let y = stampPdfHeader(doc, company, "PURCHASE INVOICE", voucher.number, MARGIN);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(47, 29, 88);
    doc.text(`Date: ${voucher.date}`, MARGIN, y);
    doc.text(`Currency: ${voucher.currency}`, MARGIN + 60, y);
    doc.text(`Status: ${voucher.status}`, MARGIN + 124, y);
    if (voucher.supplierInvoiceNumber) {
      doc.text(`Supplier ref: ${voucher.supplierInvoiceNumber}`, MARGIN, y + 5);
    }
    y += 14;

    doc.setFillColor(247, 247, 249);
    doc.roundedRect(MARGIN, y, width - MARGIN * 2, 24, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 100);
    doc.text("SUPPLIER", MARGIN + 4, y + 6);
    doc.text("DETAILS", MARGIN + 96, y + 6);
    doc.setTextColor(47, 29, 88);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(
      doc.splitTextToSize(party?.name ?? voucher.partyId ?? "-", 86) as string[],
      MARGIN + 4,
      y + 12,
    );
    const details = [
      party?.address ?? "",
      party?.tin ? `TIN ${party.tin}` : "",
      party?.phone ?? "",
      party?.email ?? "",
    ]
      .filter(Boolean)
      .join(" · ");
    doc.text(
      doc.splitTextToSize(details || "-", 88) as string[],
      MARGIN + 96,
      y + 12,
    );
    y += 32;

    doc.setFillColor(245, 245, 245);
    doc.rect(MARGIN, y, width - MARGIN * 2, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("SKU", MARGIN, y + 5);
    doc.text("Item", MARGIN + 28, y + 5);
    doc.text("Qty", MARGIN + 108, y + 5, { align: "right" });
    doc.text("Unit cost", MARGIN + 138, y + 5, { align: "right" });
    doc.text("Line total", width - MARGIN, y + 5, { align: "right" });
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    for (const line of voucher.itemLines ?? []) {
      const nameLines = doc.splitTextToSize(itemName(line.itemId), 76) as string[];
      const rowHeight = Math.max(10, nameLines.length * 4 + 5);
      if (y + rowHeight > 210) {
        doc.addPage();
        y = 20;
      }
      const lineTotal = Math.round(line.quantity * line.unitCostMinor);
      doc.text(doc.splitTextToSize(itemSku(line.itemId), 26) as string[], MARGIN, y + 5);
      doc.text(nameLines, MARGIN + 28, y + 5);
      doc.text(String(line.quantity), MARGIN + 108, y + 5, { align: "right" });
      doc.text(money(line.unitCostMinor), MARGIN + 138, y + 5, { align: "right" });
      doc.text(money(lineTotal), width - MARGIN, y + 5, { align: "right" });
      doc.setDrawColor(230, 230, 230);
      doc.line(MARGIN, y + rowHeight - 2, width - MARGIN, y + rowHeight - 2);
      y += rowHeight;
    }

    y += 6;
    doc.setFontSize(9);
    const summary: Array<[string, number]> = [
      ["Subtotal", subtotalMinor],
      ["VAT", Number(voucher.vatMinor ?? 0)],
      ["NHIL", Number(voucher.nhilMinor ?? 0)],
      ["GETFund", Number(voucher.getfundMinor ?? 0)],
      ["Total", totalMinor],
      ["Paid", paidMinor],
      ["Balance", Math.max(0, totalMinor - paidMinor)],
    ];
    for (const [label, value] of summary) {
      doc.setFont("helvetica", label === "Total" || label === "Balance" ? "bold" : "normal");
      doc.text(label, width - MARGIN - 60, y);
      doc.text(money(value), width - MARGIN, y, { align: "right" });
      y += 5;
    }
    if (voucher.priceIncludesTax) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text("Item prices include VAT, NHIL and GETFund.", MARGIN, y + 2);
    }
    if (taxMinor <= 0) {
      doc.text("Tax category: zero-rated or exempt.", MARGIN, y + 7);
    }
    if (voucher.narration) {
      doc.text(
        doc.splitTextToSize(`Narration: ${voucher.narration}`, 100) as string[],
        MARGIN,
        y + 14,
      );
    }

    stampPdfFooter(doc, company, `${voucher.number} · Purchase invoice`, MARGIN);
    await logActivityAsync(activityActor(member), {
      action: "purchase.pdf",
      collection: "vouchers",
      documentId: id,
      number: voucher.number,
      summary: `Downloaded purchase invoice ${voucher.number}`,
      meta: { type: voucher.type, totalMinor, paidMinor },
    });
    const arrayBuffer = doc.output("arraybuffer");
    return new NextResponse(new Uint8Array(arrayBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${voucher.number}-purchase-invoice.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
