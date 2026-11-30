import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { logActivityAsync } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { getDoc, listDocs } from "@/lib/data";
import type { Account, Party, Voucher } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { fromMinor } from "@/lib/money";
import {
  resolvePdfCompany,
  stampPdfFooter,
  stampPdfHeader,
} from "@/lib/pdf-branding";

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
      return NextResponse.json({ error: "Voucher not found." }, { status: 404 });
    }
    const voucher = stored as unknown as Voucher;
    const [parties, accounts, settings] = await Promise.all([
      listDocs("parties"),
      listDocs("accounts"),
      listDocs("settings"),
    ]);
    const company = resolvePdfCompany(
      settings.find((doc) => doc.key === "company") as Record<string, unknown> | undefined,
    );
    const party = parties.find((entry) => entry.id === voucher.partyId) as
      | Party
      | undefined;
    const accountName = (accountId: string) =>
      (accounts.find((entry) => entry.id === accountId) as Account | undefined)?.name ??
      accountId;

    const documentTitle =
      voucher.type === "debitNote"
        ? "DEBIT NOTE"
        : voucher.type === "creditNote"
          ? "CREDIT NOTE"
          : "VOUCHER";
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const width = doc.internal.pageSize.getWidth();
    let y = stampPdfHeader(doc, company, documentTitle, voucher.number, MARGIN);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(47, 29, 88);
    doc.text(`Type: ${voucher.type}`, MARGIN, y);
    doc.text(`Date: ${voucher.date}`, MARGIN + 60, y);
    doc.text(`Status: ${voucher.status}`, MARGIN + 124, y);
    doc.text(`Party: ${party?.name ?? "-"}`, MARGIN, y + 5);
    doc.text(`Currency: ${voucher.currency}`, MARGIN + 60, y + 5);
    if (voucher.sourceDocumentNumber) {
      doc.text(`Against: ${voucher.sourceDocumentNumber}`, MARGIN + 124, y + 5);
    }
    if (voucher.narration) {
      doc.text(
        doc.splitTextToSize(`Narration: ${voucher.narration}`, width - MARGIN * 2) as string[],
        MARGIN,
        y + 11,
      );
    }
    y += voucher.narration ? 22 : 14;

    doc.setFillColor(245, 245, 245);
    doc.rect(MARGIN, y, width - MARGIN * 2, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("Account", MARGIN, y + 5);
    doc.text("Description", MARGIN + 62, y + 5);
    doc.text("Debit", width - MARGIN - 32, y + 5, { align: "right" });
    doc.text("Credit", width - MARGIN, y + 5, { align: "right" });
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    for (const line of voucher.lines ?? []) {
      const descriptionLines = doc.splitTextToSize(line.description ?? "-", 62) as string[];
      const rowHeight = Math.max(10, descriptionLines.length * 4 + 5);
      if (y + rowHeight > 230) {
        doc.addPage();
        y = 20;
      }
      doc.text(doc.splitTextToSize(accountName(line.accountId), 54) as string[], MARGIN, y + 5);
      doc.text(descriptionLines, MARGIN + 62, y + 5);
      doc.text(money(line.debitMinor), width - MARGIN - 32, y + 5, { align: "right" });
      doc.text(money(line.creditMinor), width - MARGIN, y + 5, { align: "right" });
      doc.setDrawColor(230, 230, 230);
      doc.line(MARGIN, y + rowHeight - 2, width - MARGIN, y + rowHeight - 2);
      y += rowHeight;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("TOTAL", MARGIN, y + 7);
    doc.text(money(voucher.totalDebitMinor), width - MARGIN - 32, y + 7, {
      align: "right",
    });
    doc.text(money(voucher.totalCreditMinor), width - MARGIN, y + 7, {
      align: "right",
    });
    y += 16;

    if (voucher.returnLines?.length) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("RETURN LINES (SOURCE PRICES)", MARGIN, y);
      y += 6;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      for (const line of voucher.returnLines) {
        doc.text(
          `${line.description} · Qty ${line.quantity} × ${money(line.unitPriceMinor)} = ${money(line.totalMinor)}`,
          MARGIN,
          y,
          { maxWidth: width - MARGIN * 2 },
        );
        y += 5;
      }
      y += 4;
    }

    if (voucher.itemLines?.length) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("ITEM MOVEMENTS", MARGIN, y);
      y += 6;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      for (const line of voucher.itemLines) {
        doc.text(
          `${line.direction === "in" ? "IN" : "OUT"} · ${line.itemId} · ${line.location} · Qty ${line.quantity} · ${money(line.unitCostMinor)} each`,
          MARGIN,
          y,
          { maxWidth: width - MARGIN * 2 },
        );
        y += 5;
      }
      y += 4;
    }

    stampPdfFooter(doc, company, `${voucher.number} · Prepared by ${member.uid}`, MARGIN);
    await logActivityAsync(activityActor(member), {
      action: "voucher.pdf",
      collection: "vouchers",
      documentId: id,
      number: voucher.number,
      summary: `Downloaded voucher PDF ${voucher.number}`,
      meta: { type: voucher.type, status: voucher.status, currency: voucher.currency },
    });
    const arrayBuffer = doc.output("arraybuffer");
    return new NextResponse(new Uint8Array(arrayBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${voucher.number}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
