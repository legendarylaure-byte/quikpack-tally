import { matchesSmartSearch } from "./smart-search";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export interface BalanceSheetViewOptions {
  accountType?: string;
  query?: string;
  includeZero?: boolean;
}

function filterGroup(group: JsonRecord, options: BalanceSheetViewOptions): JsonRecord {
  const rows = Array.isArray(group.rows) ? (group.rows as JsonRecord[]) : [];
  const visible = rows.filter((row) => {
    if (!options.includeZero && Number(row.balanceMinor ?? 0) === 0) {
      return false;
    }
    const account = isRecord(row.account) ? row.account : {};
    if (options.accountType && String(account.type ?? "") !== options.accountType) {
      return false;
    }
    if (options.query && !matchesSmartSearch(row, options.query)) {
      return false;
    }
    return true;
  });
  return {
    ...group,
    rows: visible,
    totalMinor: visible.reduce((sum, row) => sum + Number(row.balanceMinor ?? 0), 0),
  };
}

export function filterBalanceSheet(value: unknown, options: BalanceSheetViewOptions): unknown {
  if (!isRecord(value)) {
    return value;
  }
  const next: JsonRecord = { ...value };
  for (const section of ["assets", "liabilities", "equity"]) {
    if (Array.isArray(next[section])) {
      next[section] = (next[section] as JsonRecord[])
        .map((group) => filterGroup(group, options))
        .filter((group) => (group.rows as JsonRecord[]).length > 0);
    }
  }
  const sectionTotal = (section: string) =>
    Array.isArray(next[section])
      ? (next[section] as JsonRecord[]).reduce(
          (sum, group) => sum + Number(group.totalMinor ?? 0),
          0,
        )
      : 0;
  if (Array.isArray(next.assets)) {
    next.totalAssetsMinor = sectionTotal("assets");
  }
  if (Array.isArray(next.liabilities) || Array.isArray(next.equity)) {
    next.totalLiabilitiesAndEquityMinor =
      sectionTotal("liabilities") +
      sectionTotal("equity") +
      Number(next.retainedEarningsMinor ?? 0);
  }
  return next;
}

export interface AgingViewOptions {
  partyType?: string;
  bucket?: string;
  onlyOverdue?: boolean;
}

const BUCKET_KEYS: Record<string, string> = {
  current: "currentMinor",
  days31To60: "days31To60Minor",
  days61To90: "days61To90Minor",
  over90: "over90Minor",
};

export function filterAgingRows(rows: JsonRecord[], options: AgingViewOptions): JsonRecord[] {
  return rows.filter((row) => {
    if (options.partyType && String(row.type ?? "") !== options.partyType) {
      return false;
    }
    const buckets = isRecord(row.buckets) ? row.buckets : {};
    if (options.bucket) {
      const key = BUCKET_KEYS[options.bucket];
      if (!key || Number(buckets[key] ?? 0) <= 0) {
        return false;
      }
    }
    if (options.onlyOverdue) {
      const current = Number(buckets.currentMinor ?? 0);
      const total = Number(buckets.totalMinor ?? 0);
      if (total - current <= 0) {
        return false;
      }
    }
    return true;
  });
}

export interface AgingReportOptions extends AgingViewOptions {
  query?: string;
  minMinor?: number;
  maxMinor?: number;
}

export function filterAgingReport(value: unknown, options: AgingReportOptions): unknown {
  if (!isRecord(value)) {
    return value;
  }
  const next: JsonRecord = { ...value };
  const query = options.query;
  for (const section of ["customers", "suppliers"]) {
    if (!Array.isArray(next[section])) {
      continue;
    }
    let rows = filterAgingRows(next[section] as JsonRecord[], options);
    if (query) {
      rows = rows.filter((row) => matchesSmartSearch(row, query));
    }
    if (options.minMinor !== undefined || options.maxMinor !== undefined) {
      rows = rows.filter((row) => {
        const buckets = isRecord(row.buckets) ? row.buckets : {};
        const amount = Number(buckets.totalMinor ?? row.balanceMinor ?? 0);
        return (
          (options.minMinor === undefined || amount >= options.minMinor) &&
          (options.maxMinor === undefined || amount <= options.maxMinor)
        );
      });
    }
    next[section] = rows;
  }
  return next;
}
