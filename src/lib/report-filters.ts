import { isIsoDate } from "./date-range";

export interface ReportFilters {
  from?: string;
  to?: string;
  asOf?: string;
  partyId?: string;
  accountId?: string;
  itemId?: string;
  type?: string;
  query?: string;
  minMinor?: number;
  maxMinor?: number;
  includeZero?: boolean;
}

const MAX_FILTER_LENGTH = 120;

function cleanText(value: string | null): string | undefined {
  const text = String(value ?? "").trim();
  return text && text.length <= MAX_FILTER_LENGTH ? text : undefined;
}

function cleanAmount(value: string | null): number | undefined {
  const text = String(value ?? "").trim();
  if (!text || !/^\d+(\.\d{1,2})?$/.test(text)) {
    return undefined;
  }
  const amount = Number(text);
  return Number.isFinite(amount) ? Math.round(amount * 100) : undefined;
}

export function parseReportFilters(params: URLSearchParams): ReportFilters {
  const from = params.get("from");
  const to = params.get("to");
  const asOf = params.get("asOf");
  return {
    ...(isIsoDate(from) ? { from } : {}),
    ...(isIsoDate(to) ? { to } : {}),
    ...(isIsoDate(asOf) ? { asOf } : {}),
    ...(cleanText(params.get("partyId")) ? { partyId: cleanText(params.get("partyId")) } : {}),
    ...(cleanText(params.get("accountId")) ? { accountId: cleanText(params.get("accountId")) } : {}),
    ...(cleanText(params.get("itemId")) ? { itemId: cleanText(params.get("itemId")) } : {}),
    ...(cleanText(params.get("type")) ? { type: cleanText(params.get("type")) } : {}),
    ...(cleanText(params.get("q")) ? { query: cleanText(params.get("q")) } : {}),
    ...(cleanAmount(params.get("minAmount")) ? { minMinor: cleanAmount(params.get("minAmount")) } : {}),
    ...(cleanAmount(params.get("maxAmount")) ? { maxMinor: cleanAmount(params.get("maxAmount")) } : {}),
    ...(params.get("includeZero") === "1" ? { includeZero: true } : {}),
  };
}

export function reportDateRange(filters: ReportFilters): { from?: string; to?: string } {
  return {
    ...(filters.from ? { from: filters.from } : {}),
    ...(filters.asOf || filters.to ? { to: filters.asOf ?? filters.to } : {}),
  };
}

function inRange<T extends { date?: string }>(row: T, filters: ReportFilters): boolean {
  const date = String(row.date ?? "").slice(0, 10);
  const range = reportDateRange(filters);
  if (!range.from && !range.to) {
    return true;
  }
  if (!date) {
    return false;
  }
  if (range.from && date < range.from) {
    return false;
  }
  if (range.to && date > range.to) {
    return false;
  }
  return true;
}

export function filterReportRecords<T extends { date?: string; partyId?: string; type?: string; itemId?: string }>(
  rows: T[],
  filters: ReportFilters,
): T[] {
  return rows.filter((row) => {
    if (!inRange(row, filters)) {
      return false;
    }
    if (filters.partyId && row.partyId !== filters.partyId) {
      return false;
    }
    if (filters.itemId && row.itemId !== filters.itemId) {
      return false;
    }
    if (filters.type && String(row.type ?? "") !== filters.type) {
      return false;
    }
    return true;
  });
}
