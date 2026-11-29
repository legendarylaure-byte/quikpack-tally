import type { jsPDF } from "jspdf";
import { COMPANY, SUPPORT } from "./constants";
import { PDF_LOGO_DATA_URI } from "./pdf-logo";

export interface PdfCompany {
  legalName: string;
  registrationNumber: string;
  tin: string;
  country?: string;
  address?: string;
  phone?: string;
  email?: string;
}

export function resolvePdfCompany(settings?: Record<string, unknown>): PdfCompany {
  const text = (key: keyof PdfCompany) =>
    typeof settings?.[key] === "string" ? String(settings[key]).trim() : "";

  return {
    legalName: text("legalName") || COMPANY.legalName,
    registrationNumber: text("registrationNumber") || COMPANY.registrationNumber,
    tin: text("tin") || COMPANY.tin,
    country: text("country") || COMPANY.country,
    address: text("address"),
    phone: text("phone"),
    email: text("email"),
  };
}

function companyMeta(company: PdfCompany): string {
  return [
    `Reg ${company.registrationNumber}`,
    `TIN ${company.tin}`,
    company.country,
    company.address,
    company.phone,
    company.email,
  ]
    .filter(Boolean)
    .join(" | ");
}

export function stampPdfHeader(
  doc: jsPDF,
  company: PdfCompany,
  title: string,
  subtitle?: string,
  margin = 14,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.addImage(PDF_LOGO_DATA_URI, "PNG", margin, 9, 16, 15);

  doc.setTextColor(47, 29, 88);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  const nameLines = doc.splitTextToSize(company.legalName, 110) as string[];
  doc.text(nameLines, margin + 20, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const metaLines = doc.splitTextToSize(companyMeta(company), 120) as string[];
  doc.text(metaLines, margin + 20, 13 + nameLines.length * 4);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(title, pageWidth - margin, 14, { align: "right" });
  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(subtitle, pageWidth - margin, 20, { align: "right" });
  }

  doc.setDrawColor(125, 189, 23);
  doc.line(margin, 31, pageWidth - margin, 31);
  return 39;
}

export function stampPdfFooter(
  doc: jsPDF,
  company: PdfCompany,
  reference?: string,
  margin = 14,
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(125, 189, 23);
  doc.line(margin, pageHeight - 18, pageWidth - margin, pageHeight - 18);
  doc.setTextColor(90, 90, 100);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);

  const footer = [company.legalName, companyMeta(company)]
    .filter(Boolean)
    .join(" | ");
  doc.text(doc.splitTextToSize(footer, pageWidth - margin * 2 - 50) as string[], margin, pageHeight - 11);
  doc.text(`Support: ${SUPPORT.whatsappNumber}`, pageWidth - margin, pageHeight - 11, {
    align: "right",
  });
  if (reference) {
    doc.text(reference, margin, pageHeight - 5);
  }
  doc.text("Powered by quikpack", pageWidth - margin, pageHeight - 5, { align: "right" });
}
