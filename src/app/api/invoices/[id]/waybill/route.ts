import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { logActivityAsync, writeActivity } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { collectionRef, getDoc, listDocs } from "@/lib/data";
import type { Invoice } from "@/lib/domain";
import {
  DEMO_FALLBACK,
  fallbackRecords,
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
import {
  waybillCustomerFromParty,
  waybillCustomerLines,
  waybillPostedDate,
  type WaybillCustomer,
} from "@/lib/waybill";

type Context = { params: Promise<{ id: string }> };
const MARGIN = 14;

function pdfLines(doc: jsPDF, text: string, width: number): string[] {
  return doc.splitTextToSize(text, width) as string[];
}

function createWaybillPdf(
  invoice: Invoice,
  company: PdfCompany,
  customer: WaybillCustomer,
  approver: string,
): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const width = doc.internal.pageSize.getWidth();
  const waybillNumber = invoice.waybillNumber ?? "WAYBILL";
  let y = stampPdfHeader(doc, company, "WAYBILL", waybillNumber, MARGIN);

  doc.setTextColor(47, 29, 88);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Waybill no", MARGIN, y);
  doc.text("Posted date", MARGIN + 62, y);
  doc.text("Status", MARGIN + 124, y);
  doc.setFont("helvetica", "normal");
  doc.text(waybillNumber, MARGIN, y + 5);
  doc.text(waybillPostedDate(invoice), MARGIN + 62, y + 5);
  doc.text(invoice.status, MARGIN + 124, y + 5);
  y += 14;

  const customerLines = waybillCustomerLines(customer);
  const customerColumns = [
    customerLines.slice(0, 3).flatMap((line) => pdfLines(doc, line, 82)),
    customerLines.slice(3).flatMap((line) => pdfLines(doc, line, 88)),
  ];
  const customerHeight = Math.max(28, Math.max(...customerColumns.map((lines) => lines.length)) * 4 + 10);
  doc.setFillColor(247, 247, 249);
  doc.roundedRect(MARGIN, y, width - MARGIN * 2, customerHeight, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 100);
  doc.text("DELIVER TO / CUSTOMER", MARGIN + 4, y + 6);
  doc.setTextColor(47, 29, 88);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(customerColumns[0], MARGIN + 4, y + 13);
  doc.text(customerColumns[1], MARGIN + 96, y + 13);
  y += customerHeight + 4;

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
    const descriptionLines = pdfLines(doc, line.description, 118);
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
    doc.text(pdfLines(doc, `Notes: ${invoice.notes}`, width - MARGIN * 2), MARGIN, y);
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
    doc.text(index === 1 && approver ? `${label}: ${approver}` : label, x, y);
    doc.line(x, y + 12, x + 52, y + 12);
    doc.text("Name / signature / date", x, y + 17);
  }

  stampPdfFooter(doc, company, waybillNumber, MARGIN);
  return doc;
}

async function loadWaybillCustomer(invoice: Invoice): Promise<WaybillCustomer> {
  if (!invoice.partyId) {
    throw new Error("Customer master missing. Restore the customer record before printing this waybill.");
  }
  let party: Record<string, unknown> | undefined;
  try {
    if (skipFirestoreReads()) {
      party = fallbackRecords("parties").find((row) => row.id === invoice.partyId);
    } else {
      party = (await getDoc("parties", invoice.partyId)) as Record<string, unknown> | undefined;
    }
  } catch (error) {
    if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
      throw error;
    }
    firestoreQuotaHit(error);
    party = fallbackRecords("parties").find((row) => row.id === invoice.partyId);
  }
  const customer = waybillCustomerFromParty(party);
  if (!customer) {
    throw new Error("Customer master missing. Restore the customer record before printing this waybill.");
  }
  return customer;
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

    let generated = !invoice.waybillNumber;
    const actor = activityActor(member);
    const approver = member.fullName || member.email || member.uid;
    if (!invoice.waybillNumber) {
      const now = new Date().toISOString();
      const waybillNumber = `WB-${String(invoice.date ?? now).slice(0, 4)}-${invoice.number}`;
      const patch: Record<string, unknown> = {
        waybillNumber,
        waybillInvoiceRef: invoice.number,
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
        summary: `Generated waybill ${waybillNumber}`,
        meta: { waybill: waybillNumber, generated: true },
      } as const;
      if (DEMO_FALLBACK && skipFirestoreReads()) {
        requireFallbackRecord("invoices", id);
        patchFallbackRecord("invoices", id, { ...patch, ...statusPatch });
        void logActivityAsync(actor, activity);
        Object.assign(invoice, patch, statusPatch);
      } else {
        try {
          await getAdminDb().runTransaction(async (transaction) => {
            const ref = collectionRef("invoices").doc(id);
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists || snapshot.data()?.deleted === true) {
              throw new Error("Invoice not found.");
            }
            const current = snapshot.data() as unknown as Invoice;
            if (current.status === "void") {
              throw new Error("Void invoices cannot have a waybill.");
            }
            if (current.waybillNumber) {
              Object.assign(invoice, current);
              generated = false;
              return;
            }
            const currentStatusPatch: Record<string, unknown> = {};
            if (current.status === "draft") {
              if (!canChangeInvoiceStatus(current.status, "sent")) {
                throw new Error("This invoice cannot be posted.");
              }
              currentStatusPatch.status = "sent";
            }
            const currentPatch = {
              ...patch,
              waybillNumber: `WB-${String(current.date ?? now).slice(0, 4)}-${current.number}`,
              waybillInvoiceRef: current.number,
            };
            transaction.update(ref, { ...currentPatch, ...currentStatusPatch });
            writeActivity(transaction, actor, {
              ...activity,
              number: String(currentPatch.waybillNumber),
              summary: `Generated waybill ${String(currentPatch.waybillNumber)}`,
              meta: { waybill: String(currentPatch.waybillNumber), generated: true },
            });
            Object.assign(invoice, currentPatch, currentStatusPatch);
          });
        } catch (error) {
          if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
            throw error;
          }
          firestoreQuotaHit(error);
          requireFallbackRecord("invoices", id);
          patchFallbackRecord("invoices", id, { ...patch, ...statusPatch });
          void logActivityAsync(actor, activity);
          Object.assign(invoice, patch, statusPatch);
        }
      }
    }

    if (!generated) {
      await logActivityAsync(actor, {
        action: "invoice.waybill",
        collection: "invoices",
        documentId: id,
        number: String(invoice.waybillNumber ?? ""),
        summary: `Downloaded waybill ${invoice.waybillNumber ?? ""}`,
        meta: { waybill: invoice.waybillNumber ?? "", generated: false },
      });
    }

    await postInvoiceSalesVoucher(
      id,
      actor,
      invoice as unknown as Record<string, unknown>,
    );

    const customer = await loadWaybillCustomer(invoice);
    const settings = await listDocs("settings");
    const company = resolvePdfCompany(
      settings.find((doc) => doc.key === "company") as Record<string, unknown> | undefined,
    );
    const arrayBuffer = createWaybillPdf(invoice, company, customer, approver).output("arraybuffer");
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
