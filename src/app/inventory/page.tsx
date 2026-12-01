"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { UiIcon } from "@/components/ui/icon";
import { apiFetch, todayIso } from "@/lib/api-client";
import { getErrorMessage } from "@/lib/errors";
import { formatMoney, moneyInput, parseMoney } from "@/lib/money";
import { runningBalance, historyCSV, runningBalancePerRow } from "@/lib/inventory-history";
import { filterSmartSearch } from "@/lib/smart-search";
import { HighlightedText } from "@/components/highlighted-text";

type Row = Record<string, unknown> & { id: string };

const inputClass =
  "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

function InventoryContent() {
  const { user, can } = useAuth();
  const canWrite = can("inventory");
  const [stock, setStock] = useState<Row[]>([]);
  const [movements, setMovements] = useState<Row[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [itemId, setItemId] = useState("");
  const [location, setLocation] = useState("Main");
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("0");
  const [date, setDate] = useState(todayIso());
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItemId, setHistoryItemId] = useState("");
  const [historyLocation, setHistoryLocation] = useState("Main");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFromDate, setHistoryFromDate] = useState("");
  const [historyToDate, setHistoryToDate] = useState("");
  const [stockSearch, setStockSearch] = useState("");
  const [csvDownload, setCsvDownload] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const [stockData, movementData, itemData] = await Promise.all([
        apiFetch<{ items: Row[] }>(token, "/api/data/stock"),
        apiFetch<{ items: Row[] }>(token, "/api/stock/movements"),
        apiFetch<{ items: Row[] }>(token, "/api/inventory/options"),
      ]);
      setStock(stockData.items);
      setMovements(movementData.items);
      setItems(itemData.items);
      if (!itemId && itemData.items[0]) {
        setItemId(String(itemData.items[0].id));
      }
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [user, itemId]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const itemName = (id: unknown) =>
    String(items.find((item) => item.id === id)?.name ?? id ?? "—");

  const reorderFor = (row: Row) =>
    Number(row.reorderLevel ?? 0) ||
    Number(items.find((item) => item.id === row.itemId)?.reorderLevel ?? 0);
  const lowStock = stock.filter(
    (row) => Number(row.quantity ?? 0) <= reorderFor(row),
  );
  const filteredStock = stockSearch.trim() ? filterSmartSearch(stock, stockSearch, (row) => [itemName(row.itemId), row.location, row.quantity, row.unitCostMinor].join(" ")) : stock;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      await apiFetch(token, "/api/stock/movements", {
        method: "POST",
        body: JSON.stringify({
          itemId,
          location,
          direction,
          quantity: Number(quantity),
          unitCostMinor: parseMoney(unitCost),
          date,
          reference: reference || (direction === "in" ? "Stock received" : "Stock issued"),
        }),
      });
      setNotice("Stock movement recorded.");
      setQuantity("");
      setReference("");
      setFormOpen(false);
      await load();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  const openHistory = (itemId: string, location?: string) => {
    setHistoryItemId(itemId);
    setHistoryLocation(location || "Main");
    setHistoryQuery("");
    setCsvDownload(null);
    setHistoryOpen(true);
    // Scroll to the history section after it renders
    setTimeout(() => {
      const el = document.getElementById("stock-history-section");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  };

  const closeHistory = () => {
    setHistoryOpen(false);
    setHistoryItemId("");
    setHistoryLocation("");
    setHistoryQuery("");
    setCsvDownload(null);
  };

  const filteredMovements = movements.filter((m) => {
    const itemMatch = !historyItemId || m.itemId === historyItemId;
    const locationMatch = !historyLocation || m.location === historyLocation;
    const queryMatch = !historyQuery || 
      (String(itemName(m.itemId) ?? "").toLowerCase().includes(historyQuery.toLowerCase()) ||
       String(m.direction ?? "").toLowerCase().includes(historyQuery.toLowerCase()) ||
       String(m.reference ?? "").toLowerCase().includes(historyQuery.toLowerCase()) ||
       String(m.itemId ?? "").toLowerCase().includes(historyQuery.toLowerCase()));
    const dateMatch = (!historyFromDate || String(m.date ?? "") >= historyFromDate) && 
                      (!historyToDate || String(m.date ?? "") <= historyToDate);
    return itemMatch && locationMatch && queryMatch && dateMatch;
  });

  const runningBalances = runningBalancePerRow(movements as any[], historyItemId, historyLocation);

  const csv = useMemo(() => {
    if (!historyItemId) return "";
    return historyCSV(
      filteredMovements as any[],
      historyItemId,
      historyLocation,
    );
  }, [historyItemId, historyLocation, filteredMovements]);

  return (
    <AppShell
      title="Inventory"
      subtitle="Stock by item and location, with an append-only movement ledger."
      actions={<SignOutButton />}
    >
      {error ? (
        <p role="alert" className="mb-5 rounded-xl bg-error/10 p-4 text-sm text-error">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="mb-5 rounded-xl bg-brand/15 p-4 text-sm font-semibold text-brand">{notice}</p>
      ) : null}

      <div className="mb-6 flex flex-wrap items-center gap-3">
        {canWrite ? (
          <button type="button" onClick={() => setFormOpen(!formOpen)} className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white">
            {formOpen ? "Close form" : "Record stock movement"}
          </button>
        ) : null}
        <span className={`rounded-full px-4 py-2 text-xs font-bold ${lowStock.length > 0 ? "bg-error/10 text-error" : "bg-brand/15 text-brand"}`}>
          {lowStock.length === 0 ? "No low-stock alerts" : `${lowStock.length} item${lowStock.length === 1 ? "" : "s"} at or below reorder level`}
        </span>
      </div>

      {formOpen ? (
        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold text-navy">New stock movement</h2>
          <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-semibold text-navy">
              Item
              <select value={itemId} onChange={(event) => setItemId(event.target.value)} className={inputClass} required>
                <option value="">Select…</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>{String(item.name ?? "")}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-navy">
              Location
              <input value={location} onChange={(event) => setLocation(event.target.value)} className={inputClass} required />
            </label>
            <label className="text-sm font-semibold text-navy">
              Direction
              <select value={direction} onChange={(event) => setDirection(event.target.value as "in" | "out")} className={inputClass}>
                <option value="in">Stock in</option>
                <option value="out">Stock out</option>
              </select>
            </label>
            <label className="text-sm font-semibold text-navy">
              Quantity
              <input type="number" min="1" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} className={inputClass} required />
            </label>
            <label className="text-sm font-semibold text-navy">
              Unit cost (GHS)
              <input type="number" min="0" step="0.01" value={unitCost} onChange={(event) => setUnitCost(event.target.value)} className={inputClass} />
            </label>
            <label className="text-sm font-semibold text-navy sm:col-span-2">
              Reference
              <input value={reference} onChange={(event) => setReference(event.target.value)} className={inputClass} placeholder="e.g. GRN-104 / adjustment" />
            </label>
            
            <div className="flex items-end">
              <button type="submit" disabled={busy || !itemId} className="brand-gradient w-full rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                {busy ? "Saving…" : "Record movement"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Stock on hand</h2>
        <div className="mt-4 mb-3">
          <input
            value={stockSearch}
            onChange={(event) => setStockSearch(event.target.value)}
            placeholder="Search items, locations, or stock levels…"
            className="ui-input w-full rounded-xl px-3 py-2.5 text-sm"
          />
        </div>
        <div className="mt-4 overflow-x-auto">
          {filteredStock.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="box" />
              <span>No stock recorded yet. Add a stock-in movement to begin.</span>
            </div>
          ) : (
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Location</th>
                  <th className="px-3 py-2">Quantity</th>
                  <th className="px-3 py-2">Reorder at</th>
                  <th className="px-3 py-2">Unit cost</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">History</th>
                </tr>
              </thead>
              <tbody>
                {filteredStock.map((row) => {
                  const isLow = Number(row.quantity ?? 0) <= reorderFor(row);
                  return (
                    <tr key={row.id} className="border-b border-navy/5 last:border-0">
                      <td className="px-3 py-3 font-semibold text-navy">{itemName(row.itemId)}</td>
                      <td className="px-3 py-3 text-navy/70">{String(row.location ?? "")}</td>
                      <td className="px-3 py-3 text-navy/70">{Number(row.quantity ?? 0)}</td>
                      <td className="px-3 py-3 text-navy/70">{reorderFor(row)}</td>
                      <td className="px-3 py-3 text-navy/70">{formatMoney(Number(row.unitCostMinor ?? 0))}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-3 py-1 text-xs font-bold ${isLow ? "bg-error/10 text-error" : "bg-brand/15 text-brand"}`}>
                          {isLow ? "Low stock" : "OK"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            console.log("View history clicked", row.itemId, row.location);
                            openHistory(String(row.itemId ?? ""), String(row.location ?? ""));
                          }}
                          className="rounded-xl border border-navy/15 px-3 py-1.5 text-xs font-bold text-navy hover:border-brand"
                        >
                          View history
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Movement ledger</h2>
        <div className="mt-4 overflow-x-auto">
          {movements.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="chart" />
              <span>No movements yet.</span>
            </div>
          ) : (
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Direction</th>
                  <th className="px-3 py-2">Qty</th>
                  <th className="px-3 py-2">Unit cost</th>
                  <th className="px-3 py-2">Reference</th>
                </tr>
              </thead>
              <tbody>
                {movements.slice(0, 100).map((row) => (
                  <tr key={row.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-3 py-3 text-navy/70">{String(row.date ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{itemName(row.itemId)} · {String(row.location ?? "")}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${row.direction === "in" ? "bg-brand/15 text-brand" : "bg-info/10 text-info"}`}>
                        {String(row.direction ?? "")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-navy/70">{Number(row.quantity ?? 0)}</td>
                    <td className="px-3 py-3 text-navy/70">{moneyInput(Number(row.unitCostMinor ?? 0))}</td>
                    <td className="px-3 py-3 text-navy/70">{String(row.reference ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {historyOpen && (
      <section id="stock-history-section" className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Stock history</h2>
        <div className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-navy">Item</label>
              <select value={historyItemId} onChange={(event) => setHistoryItemId(event.target.value)} className={inputClass}>
                <option value="">All items</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>{String(item.name ?? "")}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-navy">Location</label>
              <select value={historyLocation} onChange={(event) => setHistoryLocation(event.target.value)} className={inputClass}>
                <option value="">All locations</option>
                <option value="Main">Main</option>
              </select>
            </div>
          </div>
          <div className="mt-2">
            <label className="text-sm font-semibold text-navy">
              Search
              <input
                value={historyQuery}
                onChange={(event) => setHistoryQuery(event.target.value)}
                placeholder="Search item name, direction, reference, or date…"
                className={inputClass}
              />
            </label>
          </div>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-navy">From date</label>
              <input
                type="date"
                value={historyFromDate}
                onChange={(event) => setHistoryFromDate(event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-navy">To date</label>
              <input
                type="date"
                value={historyToDate}
                onChange={(event) => setHistoryToDate(event.target.value)}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {filteredMovements.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Direction</th>
                  <th className="px-3 py-2">Qty</th>
                  <th className="px-3 py-2">Unit cost</th>
                  <th className="px-3 py-2">Reference</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.map((row) => (
                  <tr key={row.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-3 py-3 text-navy/70">{String(row.date ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{itemName(row.itemId)} · {String(row.location ?? "")}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${row.direction === "in" ? "bg-brand/15 text-brand" : "bg-info/10 text-info"}`}>
                        {String(row.direction ?? "")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-navy/70">{Number(row.quantity ?? 0)}</td>
                    <td className="px-3 py-3 text-navy/70">{moneyInput(Number(row.unitCostMinor ?? 0))}</td>
                    <td className="px-3 py-3 text-navy/70">{String(row.reference ?? "")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-sm text-navy/60">No movements match the selected filters.</p>
        )}

        {csv && csv.length > 0 ? (
          <div className="mt-4">
            <p className="text-sm text-navy/60 mb-2">Download CSV</p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => {
                  const blob = new Blob([csv], { type: "text/csv" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "inventory-history-filtered.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="brand-gradient rounded-xl px-4 py-2 text-sm font-bold text-white"
              >
                Download CSV (filtered)
              </button>
              <button
                onClick={() => {
                  const allCsv = historyCSV(movements as any[], historyItemId, "");
                  const blob = new Blob([allCsv], { type: "text/csv" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "inventory-history-all.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="rounded-xl border border-navy/15 px-4 py-2 text-sm font-bold text-navy"
              >
                Download All CSV
              </button>
            </div>
            {csvDownload && (
              <pre className="mt-2 rounded bg-navy/5 p-4 text-xs overflow-x-auto">{csvDownload}</pre>
            )}
          </div>
        ) : null}

        <button
          onClick={closeHistory}
          className="mt-4 rounded-xl border border-navy/15 px-4 py-2 text-sm font-bold text-navy hover:border-brand"
        >
          Close
        </button>
      </section>
      )}
    </AppShell>
  );
}

export default function InventoryPage() {
  return (
    <AuthGuard>
      <FeatureGuard feature="inventory">
        <InventoryContent />
      </FeatureGuard>
    </AuthGuard>
  );
}
