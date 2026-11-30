import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { logActivityAsync, writeActivity } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { collectionRef, getDoc, listDocs } from "@/lib/data";
import type { Invoice } from "@/lib/domain";
import {
  DEMO_FALLBACK,
  firestoreQuotaHit,
  isFirestoreQuotaError,
  patchFallbackRecord,
  requireFallbackRecord,
  skipFirestoreReads,
} from "@/lib/demo-fallback";
import { errorStatus, getErrorMessage } from "@/lib/errors";
import { getAdminDb } from "@/lib/firebase-admin";
import { postInvoiceSalesVoucher } from "@/lib/invoice-ledger";
import { canChangeInvoiceStatus } from "@/lib/invoice-status";
import {
  resolvePdfCompany,
  stampPdfFooter,
  stampPdfHeader,
  type PdfCompany,
} from "@/lib/pdf-branding";

type Context = { params: Promise<{ id: string }> };
const MARGIN = 14;

function createWaybillPdf(invoice: Invoice, company: PdfCompany): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const waybillNumber = invoice.waybillNumber ?? "WAYBILL";
  let y = stampPdfHeader(doc, company, "WAYBILL", waybillNumber, MARGIN);

  doc.setTextColor(47, 29, 88);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Invoice", MARGIN, y);
  doc.text("Invoice date", MARGIN + 62, y);
  doc.text("Status", MARGIN + 124, y);
  doc.setFont("helvetica", "normal");
  doc.text(invoice.number, MARGIN, y + 5);
  doc.text(invoice.date, MARGIN + 62, y + 5);
  doc.text(invoice.status, MARGIN + 124, y + 5);
  y += 14;

  doc.setFillColor(247, 247, 249);
  doc.roundedRect(MARGIN, y, width - MARGIN * 2, 22, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 100);
  doc.text("DELIVER TO", MARGIN + 4, y + 6);
  doc.text("ADDRESS", MARGIN + 96, y + 6);
  doc.setTextColor(47, 29, 88);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const billTo = invoice.billTo || invoice.clientBranding?.name || "-";
  const address = invoice.shipTo || invoice.clientBranding?.address || "-";
  doc.text(doc.splitTextToSize(billTo, 86) as string[], MARGIN + 4, y + 12);
  doc.text(doc.splitTextToSize(address, 88) as string[], MARGIN + 96, y + 12);
  y += 30;

  doc.setFillColor(245, 245, 245);
  doc.rect(MARGIN, y, width - MARGIN * 2, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("SKU", MARGIN, y + 5);
  doc.text("Item description", MARGIN + 32, y + 5);
  doc.text("Qty", width - MARGIN, y + 5, { align: "right" });
  y += 8;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  let totalQuantity = 0;
  for (const line of invoice.lines ?? []) {
    const descriptionLines = doc.splitTextToSize(line.description, 118) as string[];
    const rowHeight = Math.max(10, descriptionLines.length * 4 + 5);
    if (y + rowHeight > 235) {
      doc.addPage();
      y = 20;
    }
    doc.text(String(line.sku ?? "-"), MARGIN, y + 5);
    doc.text(descriptionLines, MARGIN + 32, y + 5);
    doc.text(String(line.quantity), width - MARGIN, y + 5, { align: "right" });
    doc.setDrawColor(230, 230, 230);
    doc.line(MARGIN, y + rowHeight - 2, width - MARGIN, y + rowHeight - 2);
    totalQuantity += Number(line.quantity ?? 0);
    y += rowHeight;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(`Total quantity: ${totalQuantity}`, width - MARGIN, y + 7, {
    align: "right",
  });
  y += 16;

  if (invoice.notes) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(
      doc.splitTextToSize(`Notes: ${invoice.notes}`, width - MARGIN * 2) as string[],
      MARGIN,
      y,
    );
    y += 12;
  }

  doc.setDrawColor(125, 189, 23);
  doc.line(MARGIN, y, width - MARGIN, y);
  y += 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("MANUAL SIGN-OFF", MARGIN, y);
  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  for (const [index, label] of ["Prepared by", "Approved by", "Received by"].entries()) {
    const x = MARGIN + index * 62;
    doc.text(label, x, y);
    doc.line(x, y + 12, x + 52, y + 12);
    doc.text("Name / signature / date", x, y + 17);
  }

  stampPdfFooter(doc, company, `${waybillNumber} · Invoice ${invoice.number}`, MARGIN);
  return doc;
}

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "invoicing");
  if (member instanceof NextResponse) {
    return member;
  }
  if (!member.admin && !["admin", "accountant"].includes(member.role)) {
    return NextResponse.json(
      { error: "An admin or accountant must approve the waybill." },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const stored = await getDoc("invoices", id);
    if (!stored) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }
    const invoice = stored as unknown as Invoice;
    if (invoice.status === "void") {
      return NextResponse.json({ error: "Void invoices cannot have a waybill." }, { status: 409 });
    }

    const generated = !invoice.waybillNumber;
    const actor = activityActor(member);
    if (!invoice.waybillNumber) {
      const now = new Date().toISOString();
      const waybillNumber = `WB-${String(invoice.date ?? now).slice(0, 4)}-${invoice.number}`;
      const patch: Record<string, unknown> = {
        waybillNumber,
        waybillApprovedBy: member.uid,
        waybillApprovedAt: now,
        waybillGeneratedAt: now,
        updatedAt: now,
        updatedBy: member.uid,
      };
      const statusPatch: Record<string, unknown> = {};
      if (invoice.status === "draft") {
        if (!canChangeInvoiceStatus(invoice.status, "sent")) {
          throw new Error("This invoice cannot be posted.");
        }
        statusPatch.status = "sent";
      }
      const activity = {
        action: "invoice.waybill",
        collection: "invoices",
        documentId: id,
        number: waybillNumber,
        summary: `Generated waybill ${waybillNumber} for ${invoice.number}`,
        meta: { invoice: invoice.number, generated: true },
      } as const;
      if (DEMO_FALLBACK && skipFirestoreReads()) {
        requireFallbackRecord("invoices", id);
        patchFallbackRecord("invoices", id, { ...patch, ...statusPatch });
        void logActivityAsync(actor, activity);
      } else {
        const ref = collectionRef("invoices").doc(id);
        try {
          await getAdminDb().runTransaction(async (transaction) => {
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists || snapshot.data()?.deleted === true) {
              throw new Error("Invoice not found.");
            }
            const current = snapshot.data() as unknown as Invoice;
            if (current.status === "void") {
              throw new Error("Void invoices cannot have a waybill.");
            }
            const currentStatusPatch: Record<string, unknown> = {};
            if (current.status === "draft") {
              if (!canChangeInvoiceStatus(current.status, "sent")) {
                throw new Error("This invoice cannot be posted.");
              }
              currentStatusPatch.status = "sent";
            }
            transaction.update(ref, { ...patch, ...currentStatusPatch });
            writeActivity(transaction, actor, activity);
          });
        } catch (error) {
          if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
            throw error;
          }
          firestoreQuotaHit(error);
          requireFallbackRecord("invoices", id);
          patchFallbackRecord("invoices", id, { ...patch, ...statusPatch });
          void logActivityAsync(actor, activity);
        }
      }
      Object.assign(invoice, patch, statusPatch);
    }

    if (!generated) {
      await logActivityAsync(actor, {
        action: "invoice.waybill",
        collection: "invoices",
        documentId: id,
        number: String(invoice.waybillNumber ?? ""),
        summary: `Downloaded waybill ${invoice.waybillNumber ?? ""} for ${invoice.number}`,
        meta: { invoice: invoice.number, generated: false },
      });
    }

    await postInvoiceSalesVoucher(
      id,
      actor,
      invoice as unknown as Record<string, unknown>,
    );

    const settings = await listDocs("settings");
    const company = resolvePdfCompany(
      settings.find((doc) => doc.key === "company") as Record<string, unknown> | undefined,
    );
    const arrayBuffer = createWaybillPdf(invoice, company).output("arraybuffer");
    return new NextResponse(new Uint8Array(arrayBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoice.waybillNumber}.pdf"`,
        "X-Waybill-Number": encodeURIComponent(invoice.waybillNumber ?? "waybill"),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: getErrorMessage(error) },
      { status: errorStatus(error) },
    );
  }
}
