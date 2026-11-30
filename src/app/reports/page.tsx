"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { apiFetch, todayIso } from "@/lib/api-client";
import { toCsv } from "@/lib/csv";
import { getErrorMessage } from "@/lib/errors";
import { formatMoney } from "@/lib/money";

const REPORTS = [
  { key: "pnl", label: "Profit & Loss" },
  { key: "trial-balance", label: "Trial Balance" },
  { key: "balance-sheet", label: "Balance Sheet" },
  { key: "vat", label: "VAT / NHIL / GETFund" },
  { key: "ar-ap", label: "AR / AP Aging" },
  { key: "stock", label: "Stock Movement" },
  { key: "cashflow", label: "Cashflow (lite)" },
  { key: "cash-book", label: "Cash & Bank book" },
  { key: "ledger", label: "Ledger" },
  { key: "day-book", label: "Day book — all transactions" },
] as const;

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

function DataView({ value }: { value: Json }) {
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <p className="text-sm text-navy/55">No data.</p>;
    }
    if (value.every((entry) => typeof entry !== "object" || entry === null)) {
      return (
        <ul className="list-disc space-y-1 pl-5 text-sm text-navy/75">
          {value.map((entry, index) => (
            <li key={index}>{renderCell(entry)}</li>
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
                      {isMoneyKey(key, cell) ? formatMoney(Number(cell)) : renderCell(cell)}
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
                {isMoneyKey(key, child) ? formatMoney(Number(child)) : renderCell(child)}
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
            <DataView value={child} />
          </div>
        ))}
      </div>
    );
  }

  return <p className="text-sm font-bold text-navy">{renderCell(value)}</p>;
}

function ReportsContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const requestedType = searchParams.get("report");
  const requestedAccountId = searchParams.get("accountId") ?? "";
  const requestedPartyId = searchParams.get("partyId") ?? "";
  const [type, setType] = useState<string>(
    requestedType && REPORTS.some((item) => item.key === requestedType)
      ? requestedType
      : "day-book",
  );
  const [accountId, setAccountId] = useState(requestedAccountId);
  const [partyId, setPartyId] = useState(requestedPartyId);
  const [accounts, setAccounts] = useState<Option[]>([]);
  const [parties, setParties] = useState<Option[]>([]);
  const [report, setReport] = useState<Json | null>(null);
  const [generatedAt, setGeneratedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOptions = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const data = await apiFetch<{ accounts: Option[]; parties: Option[] }>(
        token,
        "/api/reports/options",
      );
      setAccounts(data.accounts);
      setParties(data.parties);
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
      if (type === "ledger" && partyId) {
        params.set("partyId", partyId);
      } else if (type === "ledger" && accountId) {
        params.set("accountId", accountId);
      }
      const query = params.toString();
      const data = await apiFetch<{ data: Json; generatedAt: string }>(
        token,
        `/api/reports/${type}${query ? `?${query}` : ""}`,
      );
      setReport(data.data);
      setGeneratedAt(data.generatedAt);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [user, type, accountId, partyId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadOptions());
  }, [loadOptions]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  async function downloadCsv() {
    if (!user || report === null) {
      return;
    }
    try {
      const token = await user.getIdToken();
      await apiFetch(token, `/api/reports/${type}`, { method: "POST" });
      const rows = (Array.isArray(report) ? report : [report]) as unknown as Array<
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

      {type === "ledger" ? (
        <div className="glass-panel mb-5 rounded-2xl p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-navy">
              Account ledger
              <select
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  setPartyId("");
                }}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-navy">
              Party ledger
              <select
                value={partyId}
                onChange={(event) => {
                  setPartyId(event.target.value);
                  setAccountId("");
                }}
                className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
              >
                <option value="">All parties</option>
                {parties.map((party) => (
                  <option key={party.id} value={party.id}>{party.name}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="mt-3 text-xs text-navy/55">
            For the demo, select Everpack to see the purchase and cash payment together, then Cash or Purchases to check the matching account ledger.
          </p>
        </div>
      ) : null}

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
            <button
              type="button"
              onClick={() => void downloadCsv()}
              disabled={loading || report === null}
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
        {type === "cash-book" ? (
          <p className="mt-2 text-sm text-navy/60">
            Cash and Bank movements with a running balance for each account, including opening balances.
          </p>
        ) : null}
        {type === "ledger" && partyId && Array.isArray(report) ? (
          <div className="mt-3 rounded-xl bg-brand/10 p-4 text-sm text-navy/75">
            {(() => {
              const rows = report as Array<Record<string, Json>>;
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
          ) : report === null ? (
            <p className="text-sm text-navy/60">No report data.</p>
          ) : (
            <DataView value={report} />
          )}
        </div>
      </section>
    </AppShell>
  );
}

function ReportsRouter() {
  const searchParams = useSearchParams();
  const key = [
    searchParams.get("report") ?? "",
    searchParams.get("partyId") ?? "",
    searchParams.get("accountId") ?? "",
  ].join(":");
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
