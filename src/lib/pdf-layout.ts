export interface PdfColumn {
  key: "description" | "quantity" | "unitPrice" | "tax" | "amount";
  label: string;
  x: number;
  width: number;
  align: "left" | "right";
}

export function buildInvoicePdfColumns(
  pageWidth: number,
  currency: string,
  margin = 14,
  amountIncludesTax = false,
): PdfColumn[] {
  const usable = pageWidth - margin * 2;
  const amount = 34;
  const tax = 16;
  const quantity = 14;
  const unitPrice = 26;
  const description = usable - amount - tax - quantity - unitPrice;

  let x = margin;
  const columns: PdfColumn[] = [
    { key: "description", label: "Description", x, width: description, align: "left" },
  ];
  x += description;
  columns.push({ key: "quantity", label: "Qty", x, width: quantity, align: "left" });
  x += quantity;
  columns.push({ key: "unitPrice", label: `Unit (${currency})`, x, width: unitPrice, align: "left" });
  x += unitPrice;
  columns.push({ key: "tax", label: "Tax", x, width: tax, align: "left" });
  x += tax;
  columns.push({
    key: "amount",
    label: amountIncludesTax ? "Amount incl. tax" : `Amount (${currency})`,
    x,
    width: amount,
    align: "right",
  });
  return columns;
}
