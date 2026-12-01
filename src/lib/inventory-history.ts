import { listDocs } from "./data";
import type { StockMovement } from "./domain";
import { toCsv } from "./csv";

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

export function historyCSV(
  movements: Movement[],
  itemId: string,
  location?: string,
): string {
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
  if (sorted.length === 0) {
    return "date,itemId,location,direction,quantity,unitCostMinor,reference\n";
  }
  const header = "date,itemId,location,direction,quantity,unitCostMinor,reference";
  const rows = sorted.map((m) => [
    String(m.date ?? ""),
    String(m.itemId ?? ""),
    String(m.location ?? ""),
    String(m.direction ?? ""),
    String(m.quantity ?? ""),
    String(m.unitCostMinor ?? ""),
    String(m.reference ?? ""),
  ]);
  // Build CSV manually to avoid type inference issues
  const lines = [header, ...rows.map((r) => r.join(","))];
  return lines.join("\r\n");
}
