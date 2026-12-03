import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { logActivityAsync } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { getDoc, listDocs } from "@/lib/data";
import type { Invoice } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { fromMinor } from "@/lib/money";
import {
  resolvePdfCompany,
  stampPdfFooter,
  stampPdfHeader,
} from "@/lib/pdf-branding";
import { buildInvoicePdfColumns } from "@/lib/pdf-layout";
import { resolveTaxRates, type TaxRate } from "@/lib/tax";

type Context = { params: Promise<{ id: string }> };
const MARGIN = 14;

function money(minor: number): string {
  return fromMinor(minor).toFixed(2);
}

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }

  const { id } = await context.params;
  try {
    const stored = await getDoc("invoices", id);
    if (!stored) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    const invoice = stored as unknown as Invoice;
    const [taxRateDocs, settings] = await Promise.all([
      listDocs("taxRates"),
      listDocs("settings"),
    ]);
    const rates = resolveTaxRates(
      taxRateDocs as unknown as TaxRate[],
      invoice.date,
    );
    const company = resolvePdfCompany(
      settings.find((doc) => doc.key === "company") as Record<string, unknown> | undefined,
    );
    const pct = (rate: number) => `${Math.round(rate * 1000) / 10}%`;
    const brand = invoice.clientBranding;

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const width = doc.internal.pageSize.getWidth();
    let y = stampPdfHeader(doc, company, "INVOICE", invoice.number, MARGIN);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(47, 29, 88);
    doc.text(`Date: ${invoice.date}`, MARGIN, y);
    doc.text(`Due: ${invoice.dueDate}`, MARGIN + 60, y);
    doc.text(`Status: ${invoice.status}`, MARGIN + 124, y);
    if (invoice.waybillNumber) {
      doc.text(`Waybill: ${invoice.waybillNumber}`, MARGIN, y + 5);
    }
    y += invoice.waybillNumber ? 13 : 8;

    const billLines = [
      invoice.billTo,
      brand?.name,
      brand?.address,
      brand?.tin ? `TIN: ${brand.tin}` : "",
      brand?.email,
      brand?.phone,
    ].filter(Boolean) as string[];
    const shipLines = [invoice.shipTo].filter(Boolean) as string[];

    doc.setFontSize(8);
    doc.setTextColor(90, 90, 100);
    doc.text("BILL TO", MARGIN, y);
    doc.text("SHIP TO", width / 2, y);
    doc.setTextColor(47, 29, 88);
    doc.setFontSize(10);
    doc.text(
      doc.splitTextToSize(billLines.join("\n") || "-", 82) as string[],
      MARGIN,
      y + 6,
    );
    doc.text(
      doc.splitTextToSize(shipLines.join("\n") || "-", 82) as string[],
      width / 2,
      y + 6,
    );
    y += Math.max(18, billLines.length * 4 + 10);

    const columns = buildInvoicePdfColumns(
      width,
      invoice.currency,
      MARGIN,
      invoice.priceIncludesTax === true,
    );
    const descriptionColumn = columns[0];
    doc.setFillColor(245, 245, 245);
    doc.rect(MARGIN, y, width - MARGIN * 2, 8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    for (const column of columns) {
      const align = column.key === "amount" ? "right" : "left";
      doc.text(
        column.label,
        align === "right" ? column.x + column.width : column.x,
        y + 5,
        { align, maxWidth: column.width - 1 },
      );
    }
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    for (const line of invoice.lines ?? []) {
      const description = line.sku
        ? `[${line.sku}] ${line.description}`
        : line.description;
      const descriptionLines = doc.splitTextToSize(
        description,
        descriptionColumn.width - 3,
      ) as string[];
      const rowHeight = Math.max(10, descriptionLines.length * 4 + 5);
      if (y + rowHeight > 235) {
        doc.addPage();
        y = 20;
      }
      doc.text(descriptionLines, descriptionColumn.x, y + 5);
      for (const column of columns.slice(1)) {
        const value =
          column.key === "quantity"
            ? String(line.quantity)
            : column.key === "unitPrice"
              ? money(line.unitPriceMinor)
              : column.key === "tax"
                ? line.taxCategory === "standard"
                  ? "STD"
                  : line.taxCategory === "zeroRated"
                    ? "0%"
                    : "EXEMPT"
                : money(line.lineTotalMinor);
        doc.text(
          value,
          column.key === "amount" ? column.x + column.width : column.x,
          y + 5,
          { align: column.key === "amount" ? "right" : "left", maxWidth: column.width - 1 },
        );
      }
      doc.setDrawColor(230, 230, 230);
      doc.line(MARGIN, y + rowHeight - 2, width - MARGIN, y + rowHeight - 2);
      y += rowHeight;
    }

    y += 4;
    const totals: Array<[string, number, boolean]> = [
      ["Subtotal", invoice.subtotalMinor, false],
      [`VAT (${pct(rates.vatRate)})`, invoice.vatMinor, false],
      [`NHIL (${pct(rates.nhilRate)})`, invoice.nhilMinor, false],
      [`GETFund (${pct(rates.getfundRate)})`, invoice.getfundMinor, false],
      ["Total tax", invoice.totalTaxMinor, false],
      ["TOTAL", invoice.totalMinor, true],
      ["Paid", invoice.amountPaidMinor, false],
      ["Balance due", Math.max(0, invoice.totalMinor - invoice.amountPaidMinor), false],
    ];
    const amountColumn = columns[columns.length - 1];
    for (const [label, value, bold] of totals) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(bold ? 12 : 9);
      doc.text(label, amountColumn.x, y + 5, {
        align: "right",
        maxWidth: amountColumn.width + 32,
      });
      doc.text(money(value), amountColumn.x + amountColumn.width, y + 5, {
        align: "right",
        maxWidth: amountColumn.width,
      });
      y += bold ? 9 : 6;
    }

    if (invoice.priceIncludesTax) {
      y += 3;
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.text("Unit prices include VAT, NHIL and GETFund.", MARGIN, y);
    }

    if (invoice.notes) {
      y += 4;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text(
        doc.splitTextToSize(`Notes: ${invoice.notes}`, width - MARGIN * 2) as string[],
        MARGIN,
        y,
      );
    }

    stampPdfFooter(doc, company, `${invoice.number}${invoice.waybillNumber ? ` · ${invoice.waybillNumber}` : ""}`, MARGIN);
    await logActivityAsync(activityActor(member), {
      action: "invoice.pdf",
      collection: "invoices",
      documentId: id,
      number: invoice.number,
      summary: `Downloaded invoice PDF ${invoice.number}`,
      meta: { status: invoice.status, currency: invoice.currency },
    });
    const arrayBuffer = doc.output("arraybuffer");
    return new NextResponse(new Uint8Array(arrayBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoice.number}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
