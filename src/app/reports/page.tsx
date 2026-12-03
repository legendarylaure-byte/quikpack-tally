"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { HighlightedText } from "@/components/highlighted-text";
import { InfoTooltip } from "@/components/info-tooltip";
import { SignOutButton } from "@/components/sign-out-button";
import { apiFetch, todayIso } from "@/lib/api-client";
import {
  DATE_PRESETS,
  resolveDatePreset,
  type DatePreset,
} from "@/lib/date-range";
import { toCsv } from "@/lib/csv";
import { getErrorMessage } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { filterAgingReport, filterBalanceSheet } from "@/lib/report-view";
import { matchesSmartSearch } from "@/lib/smart-search";

const REPORTS = [
  { key: "pnl", label: "Profit & Loss" },
  { key: "trial-balance", label: "Trial Balance" },
  { key: "balance-sheet", label: "Balance Sheet" },
  { key: "vat", label: "VAT / NHIL / GETFund" },
  { key: "ar-ap", label: "AR / AP Aging" },
  { key: "party-balances", label: "Party balances" },
  { key: "stock", label: "Stock Movement" },
  { key: "cashflow", label: "Cashflow (lite)" },
  { key: "cash-book", label: "Cash & Bank book" },
  { key: "ledger", label: "Ledger" },
  { key: "day-book", label: "Day book — all transactions" },
] as const;

const SNAPSHOT_REPORTS = new Set(["pnl", "trial-balance", "balance-sheet", "ar-ap", "party-balances"]);
const TRANSACTION_TYPE_OPTIONS = [
  "invoice",
  "purchase",
  "sales",
  "payment",
  "receipt",
  "contra",
  "expense",
  "debitNote",
  "creditNote",
];

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

interface Option {
  id: string;
  name: string;
}

function renderCell(value: Json): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (Array.isArray(value) || typeof value === "object") {
    return "";
  }
  if (typeof value === "number") {
    return String(value);
  }
  return String(value);
}

function isMoneyKey(key: string, value: Json): boolean {
  return key.endsWith("Minor") && typeof value === "number";
}

function cellText(key: string, value: Json): string {
  return isMoneyKey(key, value) ? formatMoney(Number(value)) : renderCell(value);
}

function DataView({ value, query }: { value: Json; query: string }) {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <p className="text-sm text-navy/55">No matching rows.</p>;
    }
    if (value.every((entry) => typeof entry !== "object" || entry === null)) {
      return (
        <ul className="list-disc space-y-1 pl-5 text-sm text-navy/75">
          {value.map((entry, index) => (
            <li key={index}>
              <HighlightedText value={renderCell(entry)} query={query} />
            </li>
          ))}
        </ul>
      );
    }
    const rows = value as Array<Record<string, Json>>;
    const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
              {keys.map((key) => (
                <th key={key} className="px-3 py-2 font-bold">
                  {key.replace(/Minor$/, "").replace(/([A-Z])/g, " $1")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-b border-navy/5 last:border-0">
                {keys.map((key) => {
                  const cell = row[key] ?? null;
                  return (
                    <td key={key} className="px-3 py-2.5 text-navy/75">
                      <HighlightedText value={cellText(key, cell)} query={query} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, child]) => child !== null);
    if (entries.every(([, child]) => typeof child !== "object" || child === null)) {
      return (
        <dl className="grid gap-2 sm:grid-cols-2">
          {entries.map(([key, child]) => (
            <div key={key} className="flex justify-between gap-4 rounded-lg bg-navy/5 px-4 py-2">
              <dt className="text-sm text-navy/60">
                {key.replace(/Minor$/, "").replace(/([A-Z])/g, " $1")}
              </dt>
              <dd className="text-sm font-bold text-navy">
                <HighlightedText value={cellText(key, child)} query={query} />
              </dd>
            </div>
          ))}
        </dl>
      );
    }
    return (
      <div className="space-y-5">
        {entries.map(([key, child]) => (
          <div key={key}>
            <h3 className="mb-2 text-sm font-bold capitalize text-navy/70">
              {key.replace(/([A-Z])/g, " $1")}
            </h3>
            <DataView value={child} query={query} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <p className="text-sm font-bold text-navy">
      <HighlightedText value={renderCell(value)} query={query} />
    </p>
  );
}

function searchableRow(row: Json): string {
  const raw = JSON.stringify(row) ?? "";
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return raw;
  }
  const formatted = Object.entries(row)
    .filter(([key, value]) => isMoneyKey(key, value))
    .map(([key, value]) => `${key.replace(/Minor$/, "")} ${formatMoney(Number(value))}`)
    .join(" ");
  return `${raw} ${formatted}`;
}

function rowAmounts(row: Json): number[] {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return [];
  }
  return Object.entries(row)
    .filter(([key, value]) => isMoneyKey(key, value))
    .map(([, value]) => Number(value));
}

function ReportsContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const requestedType = searchParams.get("report");
  const [type, setType] = useState<string>(
    requestedType && REPORTS.some((item) => item.key === requestedType)
      ? requestedType
      : "day-book",
  );
  const [accountId, setAccountId] = useState(searchParams.get("accountId") ?? "");
  const [partyId, setPartyId] = useState(searchParams.get("partyId") ?? "");
  const [itemId, setItemId] = useState(searchParams.get("itemId") ?? "");
  const [preset, setPreset] = useState<DatePreset>(
    (searchParams.get("preset") as DatePreset | null) ?? "all",
  );
  const [from, setFrom] = useState(searchParams.get("from") ?? "");
  const [to, setTo] = useState(searchParams.get("to") ?? "");
  const [asOf, setAsOf] = useState(searchParams.get("asOf") ?? "");
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get("q") ?? "");
  const [typeFilter, setTypeFilter] = useState(searchParams.get("type") ?? "");
  const [minAmount, setMinAmount] = useState(searchParams.get("minAmount") ?? "");
  const [maxAmount, setMaxAmount] = useState(searchParams.get("maxAmount") ?? "");
  const [accountType, setAccountType] = useState(searchParams.get("accountType") ?? "");
  const [includeZero, setIncludeZero] = useState(searchParams.get("includeZero") === "1");
  const [partyType, setPartyType] = useState(searchParams.get("partyType") ?? "");
  const [agingBucket, setAgingBucket] = useState(searchParams.get("bucket") ?? "");
  const [onlyOverdue, setOnlyOverdue] = useState(searchParams.get("overdue") === "1");
  const [accounts, setAccounts] = useState<Option[]>([]);

  // Debounce search query to avoid API calls on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  const [parties, setParties] = useState<Option[]>([]);
  const [items, setItems] = useState<Option[]>([]);
  const [report, setReport] = useState<Json | null>(null);
  const [generatedAt, setGeneratedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isSnapshot = SNAPSHOT_REPORTS.has(type);
  const isStockReport = type === "stock";
  const isLedger = type === "ledger";
  const isLedgerBalances = isLedger && !partyId && !accountId;
  const usesAsOf = isSnapshot || isLedgerBalances;
  const showTypeFilter = !isSnapshot && !isStockReport && !isLedgerBalances;

  const dateParams = useMemo(() => {
    if (usesAsOf) {
      return asOf ? { asOf } : {};
    }
    if (preset === "custom") {
      return { from, to };
    }
    const resolved = resolveDatePreset(preset);
    return { from: resolved.from, to: resolved.to };
  }, [asOf, from, preset, to, usesAsOf]);

  const loadOptions = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const data = await apiFetch<{
        accounts: Option[];
        parties: Option[];
        items: Option[];
      }>(token, "/api/reports/options");
      setAccounts(data.accounts);
      setParties(data.parties);
      setItems(data.items ?? []);
    } catch {
      // Filters are optional; the report still works without them.
    }
  }, [user]);

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    setLoading(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(dateParams)) {
        if (value) {
          params.set(key, String(value));
        }
      }
      if (partyId) {
        params.set("partyId", partyId);
      }
      if (isLedger && accountId) {
        params.set("accountId", accountId);
      }
      if (isStockReport && itemId) {
        params.set("itemId", itemId);
      }
      if (showTypeFilter && typeFilter) {
        params.set("type", typeFilter);
      }
      if (minAmount) {
        params.set("minAmount", minAmount);
      }
      if (maxAmount) {
        params.set("maxAmount", maxAmount);
      }
      if ((type === "party-balances" || isLedgerBalances || type === "ar-ap") && includeZero) {
        params.set("includeZero", "1");
      }
      const search = params.toString();
      const data = await apiFetch<{ data: Json; generatedAt: string }>(
        token,
        `/api/reports/${type}${search ? `?${search}` : ""}`,
      );
      setReport(data.data);
      setGeneratedAt(data.generatedAt);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [
    accountId,
    dateParams,
    includeZero,
    isLedger,
    isLedgerBalances,
    isStockReport,
    itemId,
    maxAmount,
    minAmount,
    partyId,
    showTypeFilter,
    type,
    typeFilter,
    user,
  ]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOptions());
  }, [loadOptions]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams();
    params.set("report", type);
    if (!usesAsOf && preset !== "all") {
      params.set("preset", preset);
    }
    if (!usesAsOf && preset === "custom" && from) {
      params.set("from", from);
    }
    if (!usesAsOf && preset === "custom" && to) {
      params.set("to", to);
    }
    if (usesAsOf && asOf) {
      params.set("asOf", asOf);
    }
    if (accountId) {
      params.set("accountId", accountId);
    }
    if (partyId) {
      params.set("partyId", partyId);
    }
    if (itemId) {
      params.set("itemId", itemId);
    }
    if (typeFilter) {
      params.set("type", typeFilter);
    }
    if (minAmount) {
      params.set("minAmount", minAmount);
    }
    if (maxAmount) {
      params.set("maxAmount", maxAmount);
    }
    if (debouncedQuery) {
      params.set("q", debouncedQuery);
    }
    if (type === "balance-sheet" && accountType) {
      params.set("accountType", accountType);
    }
    if (
      (type === "balance-sheet" ||
        type === "ar-ap" ||
        type === "party-balances" ||
        isLedgerBalances) &&
      includeZero
    ) {
      params.set("includeZero", "1");
    }
    if (
      (type === "ar-ap" || type === "party-balances" || isLedgerBalances) &&
      partyType
    ) {
      params.set("partyType", partyType);
    }
    if (type === "ar-ap" && agingBucket) {
      params.set("bucket", agingBucket);
    }
    if (type === "ar-ap" && onlyOverdue) {
      params.set("overdue", "1");
    }
    router.replace(`/reports?${params.toString()}`, { scroll: false });
  }, [
    accountId,
    accountType,
    agingBucket,
    asOf,
    from,
    includeZero,
    isLedgerBalances,
    itemId,
    maxAmount,
    minAmount,
    onlyOverdue,
    partyId,
    partyType,
    preset,
    debouncedQuery,
    router,
    to,
    type,
    typeFilter,
    usesAsOf,
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const editing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";
      if (event.key === "/" && !editing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape" && document.activeElement === searchRef.current) {
        setQuery("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleReport = useMemo(() => {
    const minimum = minAmount ? Number(minAmount) * 100 : undefined;
    const maximum = maxAmount ? Number(maxAmount) * 100 : undefined;
    let next = report;

    if (type === "balance-sheet") {
      next = filterBalanceSheet(next, {
        accountType,
        includeZero,
        query,
      }) as Json;
    } else if (type === "ar-ap") {
      next = filterAgingReport(next, {
        partyType,
        bucket: agingBucket,
        onlyOverdue,
        query,
        minMinor: minimum,
        maxMinor: maximum,
      }) as Json;
    } else if (Array.isArray(next)) {
      let rows = next as Json[];
      if (query) {
        rows = rows.filter((row) => matchesSmartSearch(searchableRow(row), query));
      }
      if (minimum !== undefined || maximum !== undefined) {
        rows = rows.filter((row) => {
          const amounts = rowAmounts(row);
          if (amounts.length === 0) {
            return false;
          }
          return amounts.some(
            (amount) =>
              (minimum === undefined || amount >= minimum) &&
              (maximum === undefined || amount <= maximum),
          );
        });
      }
      if ((type === "party-balances" || isLedgerBalances) && partyType) {
        rows = rows.filter((row) => {
          const record = row as Record<string, unknown>;
          return String(record.type ?? "") === partyType;
        });
      }
      next = rows;
    }
    return next;
  }, [
    accountType,
    agingBucket,
    includeZero,
    isLedgerBalances,
    maxAmount,
    minAmount,
    onlyOverdue,
    partyType,
    query,
    report,
    type,
  ]);

  const visibleRows = Array.isArray(visibleReport) ? visibleReport.length : visibleReport === null ? 0 : 1;
  const totalRows = Array.isArray(report) ? report.length : report === null ? 0 : 1;

  function resetFilters() {
    setPreset("all");
    setFrom("");
    setTo("");
    setAsOf("");
    setQuery("");
    setTypeFilter("");
    setMinAmount("");
    setMaxAmount("");
    setAccountId("");
    setPartyId("");
    setItemId("");
    setAccountType("");
    setIncludeZero(false);
    setPartyType("");
    setAgingBucket("");
    setOnlyOverdue(false);
  }

  async function downloadCsv() {
    if (!user || visibleReport === null) {
      return;
    }
    try {
      const token = await user.getIdToken();
      await apiFetch(token, `/api/reports/${type}`, { method: "POST" });
      const rows = (Array.isArray(visibleReport) ? visibleReport : [visibleReport]) as unknown as Array<
        Record<string, unknown>
      >;
      const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${type}-${todayIso()}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    }
  }

  return (
    <AppShell
      title="Reports"
      subtitle="Financial, tax, inventory and aging reports from posted records."
      actions={<SignOutButton />}
    >
      <div className="mb-6 flex flex-wrap gap-2">
        {REPORTS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setType(item.key)}
            className={`rounded-full px-4 py-2 text-sm font-bold transition ${
              type === item.key
                ? "brand-gradient text-white"
                : "border border-navy/15 text-navy hover:border-brand"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="glass-panel mb-5 rounded-2xl p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-navy sm:col-span-2">
            Smart search
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search any word, number, code or character…"
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
          {usesAsOf ? (
            <label className="text-sm font-semibold text-navy">
              <span className="inline-flex items-center gap-1">
                As of date
                <InfoTooltip text="Shows balances as they stand on this date. Use it for debtor/creditor snapshots and aging." label="As of date explanation" />
              </span>
              <input
                type="date"
                value={asOf}
                onChange={(event) => setAsOf(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              />
            </label>
          ) : (
            <label className="text-sm font-semibold text-navy">
              Date preset
              <select
                value={preset}
                onChange={(event) => setPreset(event.target.value as DatePreset)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                {DATE_PRESETS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm font-semibold text-navy">
            Party
            <select
              value={partyId}
              onChange={(event) => setPartyId(event.target.value)}
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            >
              <option value="">All parties</option>
              {parties.map((party) => (
                <option key={party.id} value={party.id}>
                  {party.name}
                </option>
              ))}
            </select>
          </label>
          {isLedger ? (
            <label className="text-sm font-semibold text-navy">
              Account
              <select
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {isStockReport ? (
            <label className="text-sm font-semibold text-navy">
              Item
              <select
                value={itemId}
                onChange={(event) => setItemId(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All items</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {showTypeFilter ? (
            <label className="text-sm font-semibold text-navy">
              Transaction type
              <select
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All types</option>
                {TRANSACTION_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {type === "balance-sheet" ? (
            <label className="text-sm font-semibold text-navy">
              Account type
              <select
                value={accountType}
                onChange={(event) => setAccountType(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All account types</option>
                <option value="asset">Asset</option>
                <option value="liability">Liability</option>
                <option value="equity">Equity</option>
              </select>
            </label>
          ) : null}
          {type === "balance-sheet" ||
          type === "ar-ap" ||
          type === "party-balances" ||
          isLedgerBalances ? (
            <label className="flex items-end gap-2 pb-2 text-sm font-semibold text-navy">
              <input
                type="checkbox"
                checked={includeZero}
                onChange={(event) => setIncludeZero(event.target.checked)}
                className="size-4 accent-brand"
              />
              <span className="inline-flex items-center gap-1">
                Include zero balances
                <InfoTooltip text="Shows parties with no outstanding balance. Off by default to keep the list short." label="Include zero balances explanation" />
              </span>
            </label>
          ) : null}
          {type === "ar-ap" || type === "party-balances" || isLedgerBalances ? (
            <label className="text-sm font-semibold text-navy">
              Party type
              <select
                value={partyType}
                onChange={(event) => setPartyType(event.target.value)}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">Debtors and creditors</option>
                <option value="customer">Sundry debtors</option>
                <option value="supplier">Sundry creditors</option>
              </select>
            </label>
          ) : null}
          {type === "ar-ap" ? (
            <>
              <label className="text-sm font-semibold text-navy">
                Aging bucket
                <select
                  value={agingBucket}
                  onChange={(event) => setAgingBucket(event.target.value)}
                  className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
                >
                  <option value="">All buckets</option>
                  <option value="current">Current</option>
                  <option value="days31To60">31–60 days</option>
                  <option value="days61To90">61–90 days</option>
                  <option value="over90">Over 90 days</option>
                </select>
              </label>
              <label className="flex items-end gap-2 pb-2 text-sm font-semibold text-navy">
                <input
                  type="checkbox"
                  checked={onlyOverdue}
                  onChange={(event) => setOnlyOverdue(event.target.checked)}
                  className="size-4 accent-brand"
                />
                Only overdue
              </label>
            </>
          ) : null}
          {!isSnapshot && preset === "custom" ? (
            <>
              <label className="text-sm font-semibold text-navy">
                From
                <input
                  type="date"
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                  className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
                />
              </label>
              <label className="text-sm font-semibold text-navy">
                To
                <input
                  type="date"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                  className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
                />
              </label>
            </>
          ) : null}
          <label className="text-sm font-semibold text-navy">
            Min amount (GH₵)
            <input
              inputMode="decimal"
              value={minAmount}
              onChange={(event) => setMinAmount(event.target.value)}
              placeholder="0.00"
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
          <label className="text-sm font-semibold text-navy">
            Max amount (GH₵)
            <input
              inputMode="decimal"
              value={maxAmount}
              onChange={(event) => setMaxAmount(event.target.value)}
              placeholder="Any"
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-navy/55">
            Press <kbd className="rounded border border-navy/15 px-1">/</kbd> to search,
            <kbd className="ml-1 rounded border border-navy/15 px-1">Esc</kbd> to clear.
            {isSnapshot ? " Snapshot reports use a single as-of date; a range would misstate balances." : ""}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-xl border border-navy/15 px-4 py-2 text-sm font-bold text-navy hover:border-brand"
          >
            Reset all filters
          </button>
        </div>
      </section>

      {error ? (
        <p role="alert" className="mb-5 rounded-xl bg-error/10 p-4 text-sm text-error">{error}</p>
      ) : null}

      <section className="glass-panel rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-navy">
            {REPORTS.find((item) => item.key === type)?.label}
          </h2>
          <div className="flex items-center gap-3">
            {generatedAt ? (
              <p className="text-xs text-navy/50">Generated {new Date(generatedAt).toLocaleString()}</p>
            ) : null}
            <p className="text-xs text-navy/55">
              Showing {visibleRows} of {totalRows} rows
            </p>
            <button
              type="button"
              onClick={() => void downloadCsv()}
              disabled={loading || visibleReport === null}
              className="brand-gradient rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              Download CSV
            </button>
          </div>
        </div>
        {type === "day-book" ? (
          <p className="mt-2 text-sm text-navy/60">
            Every posted voucher and invoice in date order. This is the one report that shows all work.
          </p>
        ) : null}
        {type === "party-balances" ? (
          <p className="mt-2 text-sm text-navy/60">
            Sundry debtors and creditors as of the chosen date. Turn on zero balances to list every party, or pick a party type to narrow the list.
          </p>
        ) : null}
        {isLedgerBalances ? (
          <p className="mt-2 text-sm text-navy/60">
            Showing sundry debtors and creditors. Pick a party for its running ledger, or an account for the account ledger.
          </p>
        ) : null}
        {type === "cash-book" ? (
          <p className="mt-2 text-sm text-navy/60">
            Cash and Bank movements with a running balance for each account, including opening balances.
          </p>
        ) : null}
        {isLedger && partyId && Array.isArray(visibleReport) ? (
          <div className="mt-3 rounded-xl bg-brand/10 p-4 text-sm text-navy/75">
            {(() => {
              const rows = visibleReport as Array<Record<string, Json>>;
              const purchase = rows.find((row) => String(row.type) === "purchase");
              const payment = rows.find((row) => String(row.type) === "payment");
              const closing = rows[rows.length - 1];
              return (
                <>
                  <p className="font-bold text-brand">Party check</p>
                  <p>Purchase: {formatMoney(Number(purchase?.creditMinor ?? 0))}</p>
                  <p>Cash payment: {formatMoney(Number(payment?.debitMinor ?? 0))}</p>
                  <p>Closing balance: {formatMoney(Number(closing?.balanceMinor ?? 0))}</p>
                </>
              );
            })()}
          </div>
        ) : null}
        <div className="mt-5">
          {loading ? (
            <p className="text-sm text-navy/65">Building report…</p>
          ) : visibleReport === null ? (
            <p className="text-sm text-navy/60">No report data.</p>
          ) : (
            <DataView value={visibleReport} query={query} />
          )}
        </div>
      </section>
    </AppShell>
  );
}

function ReportsRouter() {
  const searchParams = useSearchParams();
  const key = [
    "report",
    "partyId",
    "accountId",
    "itemId",
    "preset",
    "from",
    "to",
    "asOf",
    "type",
    "minAmount",
    "maxAmount",
    "accountType",
    "includeZero",
    "bucket",
    "overdue",
  ]
    .map((name) => searchParams.get(name) ?? "")
    .join(":");
  return (
    <AuthGuard>
      <FeatureGuard feature="reports">
        <ReportsContent key={key} />
      </FeatureGuard>
    </AuthGuard>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-navy/65">Loading reports…</p>}>
      <ReportsRouter />
    </Suspense>
  );
}
