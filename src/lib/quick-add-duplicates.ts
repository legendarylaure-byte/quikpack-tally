import { listDocs } from "./data";
import type { PreparedInvoiceQuickAdd } from "./invoice-quick-add";
import { normalizeTin } from "./invoice-quick-add";

type Row = Record<string, unknown> & { id: string };

export interface QuickAddDuplicate {
  existing?: Row;
  matchedTin?: boolean;
  conflict?: string;
}

function matchQuickAddDuplicate(
  rows: Row[],
  prepared: PreparedInvoiceQuickAdd,
  body: Record<string, unknown>,
  kind: "supplier" | "customer" | "item",
): QuickAddDuplicate {
  // For items, just check name match (no type field on items)
  if (kind === "item") {
    const nameKey = prepared.name.trim().toLowerCase();
    const byName = rows.find(
      (row) =>
        String(row.nameKey ?? "").trim().toLowerCase() === nameKey ||
        String(row.name ?? "").trim().toLowerCase() === nameKey,
    );
    if (byName) {
      return { existing: byName };
    }
    return {};
  }

  const nameKey = prepared.name.trim().toLowerCase();
  const byName = rows.find(
    (row) =>
      String(row.nameKey ?? "").trim().toLowerCase() === nameKey ||
      String(row.name ?? "").trim().toLowerCase() === nameKey,
  );
  const tinKey = normalizeTin(body.tin);
  const byTin = prepared.collection === "parties" && tinKey
    ? rows.find((row) => normalizeTin(row.tinKey || row.tin) === tinKey)
    : undefined;

  const match = byTin ?? byName;
  if (!match) {
    return {};
  }
  const type = String(match.type ?? "").trim().toLowerCase();
  if (kind === "supplier" && type === "customer") {
    return {
      conflict: "This TIN or name belongs to an existing customer. Add the supplier in Masters instead.",
    };
  }
  if (kind === "customer" && type === "supplier") {
    return {
      conflict: "This TIN or name belongs to an existing supplier. Add the customer in Masters instead.",
    };
  }
  return { existing: match, matchedTin: Boolean(byTin) };
}

export async function findQuickAddDuplicate(
  prepared: PreparedInvoiceQuickAdd,
  body: Record<string, unknown>,
  kind: "supplier" | "customer" | "item",
  rows?: Row[],
): Promise<QuickAddDuplicate> {
  const resolvedRows = rows ?? ((await listDocs(prepared.collection)) as Row[]);
  return matchQuickAddDuplicate(resolvedRows, prepared, body, kind);
}
