import type { StockMovement } from "./domain";
import { csvCell } from "./csv";

type Row = Record<string, unknown> & { id: string };
type Movement = StockMovement & { date: string; reference: string };

export function matchesItemHistory(itemId: string, query: string): boolean {
  if (!query) return true;
  const terms = query.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  return terms.every((term) =>
    matchesTerm(itemId ?? "", term) ||
    matchesTerm("", term),
  );
}

function matchesTerm(text: string, term: string): boolean {
  const t = compact(term);
  return t.length >= 2 ? compact(text).includes(t) : text.toLowerCase().includes(t);
}

function compact(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/[^a-z0-9]/g, "")
    .toLowerCase();
}

export function runningBalancePerRow(
  movements: Movement[],
  itemId: string,
  location?: string,
): Map<string, { quantity: number; valueMinor: number }> {
  const filtered = movements.filter(
    (m) =>
      (!itemId || m.itemId === itemId) &&
      (!location || m.location === location),
  );
  const sorted = filtered.sort((a, b) => {
    const ad = String(a.date ?? "").localeCompare(String(b.date ?? ""));
    if (ad !== 0) return ad;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
  const result = new Map<string, { quantity: number; valueMinor: number }>();
  let qty = 0;
  let val = 0;
  for (const m of sorted) {
    const dir = m.direction ?? "in";
    const q = Number(m.quantity ?? 0);
    const uc = Number(m.unitCostMinor ?? 0);
    if (dir === "in") {
      qty += q;
      val += q * uc;
    } else {
      qty -= q;
      val -= q * uc;
    }
    result.set(String(m.id ?? ""), { quantity: Math.max(qty, 0), valueMinor: Math.max(val, 0) });
  }
  return result;
}

export function runningBalance(
  movements: Movement[],
  itemId: string,
  location?: string,
): { quantity: number; valueMinor: number } {
  const filtered = movements.filter(
    (m) =>
      (!itemId || m.itemId === itemId) &&
      (!location || m.location === location),
  );
  const sorted = filtered.sort((a, b) => {
    const ad = String(a.date ?? "").localeCompare(String(b.date ?? ""));
    if (ad !== 0) return ad;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
  let qty = 0;
  let val = 0;
  for (const m of sorted) {
    const dir = m.direction ?? "in";
    const q = Number(m.quantity ?? 0);
    const uc = Number(m.unitCostMinor ?? 0);
    if (dir === "in") {
      qty += q;
      val += q * uc;
    } else {
      qty -= q;
      val -= q * uc;
    }
  }
  return { quantity: Math.max(qty, 0), valueMinor: Math.max(val, 0) };
}

export function movementSource(reference: unknown): string {
  const ref = String(reference ?? "").trim().toUpperCase();
  if (/(^|\s)PV[- ]/.test(ref)) return "Purchase";
  if (/(^|\s)SV[- ]/.test(ref)) return "Sale";
  if (/(^|\s)CN[- ]/.test(ref)) return "Credit note";
  if (/(^|\s)DN[- ]/.test(ref)) return "Debit note";
  return "Adjustment";
}

function signed(movement: Movement): { quantity: number; valueMinor: number } {
  const quantity = Number(movement.quantity ?? 0);
  const valueMinor = quantity * Number(movement.unitCostMinor ?? 0);
  return (movement.direction ?? "in") === "in"
    ? { quantity, valueMinor }
    : { quantity: -quantity, valueMinor: -valueMinor };
}

export interface StockCardSummary {
  opening: { quantity: number; valueMinor: number };
  purchase: { quantity: number; valueMinor: number };
  sale: { quantity: number; valueMinor: number };
  creditNote: { quantity: number; valueMinor: number };
  debitNote: { quantity: number; valueMinor: number };
  adjustment: { quantity: number; valueMinor: number };
  closing: { quantity: number; valueMinor: number };
}

export function stockCardSummary(
  movements: Movement[],
  itemId: string,
  location?: string,
  from?: string,
  to?: string,
): StockCardSummary {
  const sorted = movements
    .filter(
      (m) =>
        (!itemId || m.itemId === itemId) &&
        (!location || m.location === location),
    )
    .sort((a, b) => {
      const ad = String(a.date ?? "").localeCompare(String(b.date ?? ""));
      if (ad !== 0) return ad;
      return String(a.id ?? "").localeCompare(String(b.id ?? ""));
    });
  const inRange = sorted.filter(
    (m) =>
      (!from || String(m.date ?? "") >= from) &&
      (!to || String(m.date ?? "") <= to),
  );
  const sum = (rows: Movement[]) =>
    rows.reduce(
      (total, row) => {
        const value = signed(row);
        return {
          quantity: total.quantity + value.quantity,
          valueMinor: total.valueMinor + value.valueMinor,
        };
      },
      { quantity: 0, valueMinor: 0 },
    );
  const opening = sum(sorted.filter((m) => from && String(m.date ?? "") < from));
  const inRangeTotal = sum(inRange);
  const bySource = (source: string) =>
    sum(inRange.filter((m) => movementSource(m.reference) === source));
  return {
    opening,
    purchase: bySource("Purchase"),
    sale: bySource("Sale"),
    creditNote: bySource("Credit note"),
    debitNote: bySource("Debit note"),
    adjustment: bySource("Adjustment"),
    closing: {
      quantity: opening.quantity + inRangeTotal.quantity,
      valueMinor: opening.valueMinor + inRangeTotal.valueMinor,
    },
  };
}

export function historyCSV(
  movements: Movement[],
  itemId: string,
  location?: string,
  from?: string,
  to?: string,
): string {
  const filtered = movements.filter(
    (m) =>
      (!itemId || m.itemId === itemId) &&
      (!location || m.location === location) &&
      (!from || String(m.date ?? "") >= from) &&
      (!to || String(m.date ?? "") <= to),
  );
  const sorted = [...filtered].sort((a, b) => {
    const ad = String(a.date ?? "").localeCompare(String(b.date ?? ""));
    if (ad !== 0) return ad;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
  const balances = runningBalancePerRow(movements, itemId, location);
  const header = [
    "date",
    "itemId",
    "location",
    "type",
    "direction",
    "quantity",
    "unitCostMinor",
    "valueMinor",
    "balanceQuantity",
    "balanceValueMinor",
    "reference",
  ];
  if (sorted.length === 0) {
    return `${header.join(",")}\r\n`;
  }
  const rows = sorted.map((m) => {
    const balance = balances.get(String(m.id ?? "")) ?? { quantity: 0, valueMinor: 0 };
    const quantity = Number(m.quantity ?? 0);
    return [
      String(m.date ?? ""),
      String(m.itemId ?? ""),
      String(m.location ?? ""),
      movementSource(m.reference),
      String(m.direction ?? ""),
      String(quantity),
      String(m.unitCostMinor ?? 0),
      String(quantity * Number(m.unitCostMinor ?? 0)),
      String(balance.quantity),
      String(balance.valueMinor),
      String(m.reference ?? ""),
    ];
  });
  return `${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
