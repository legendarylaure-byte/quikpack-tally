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
import { historyCSV, runningBalancePerRow, stockCardSummary, movementSource } from "@/lib/inventory-history";
import { filterSmartSearch, matchesSmartSearch } from "@/lib/smart-search";
import { SearchableSelect } from "@/components/searchable-select";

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
  const [date] = useState(todayIso());
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItemId, setHistoryItemId] = useState("");
  const [historyLocation, setHistoryLocation] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [historyFromDate, setHistoryFromDate] = useState("");
  const [historyToDate, setHistoryToDate] = useState("");
  const [stockSearch, setStockSearch] = useState("");
  const [movementSearch, setMovementSearch] = useState("");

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
      setItemId((current) =>
        current || (itemData.items[0] ? String(itemData.items[0].id) : ""),
      );
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [user]);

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
    setHistoryLocation(location ?? "");
    setHistoryQuery("");
    setHistoryFromDate("");
    setHistoryToDate("");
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
    setHistoryFromDate("");
    setHistoryToDate("");
  };

  const historyRowsBySearch = (rows: Row[]) =>
    historyQuery
      ? rows.filter((m) =>
          matchesSmartSearch(
            [
              itemName(m.itemId),
              m.location,
              m.reference,
              movementSource(m.reference),
              m.direction,
              m.date,
            ].join(" "),
            historyQuery,
          ),
        )
      : rows;

  const filteredMovements = historyRowsBySearch(
    movements.filter((m) => {
      const itemMatch = !historyItemId || m.itemId === historyItemId;
      const locationMatch = !historyLocation || m.location === historyLocation;
      const dateMatch =
        (!historyFromDate || String(m.date ?? "") >= historyFromDate) &&
        (!historyToDate || String(m.date ?? "") <= historyToDate);
      return itemMatch && locationMatch && dateMatch;
    }),
  );

  const runningBalances = runningBalancePerRow(
    movements as never[],
    historyItemId,
    historyLocation,
  );
  const summary = stockCardSummary(
    movements as never[],
    historyItemId,
    historyLocation,
    historyFromDate,
    historyToDate,
  );
  const locations = Array.from(
    new Set(
      [...stock, ...movements]
        .map((row) => String(row.location ?? "").trim())
        .filter(Boolean),
    ),
  ).sort();

  const filteredLedger = filterSmartSearch(
    movements,
    movementSearch,
    (row) =>
      [row.date, itemName(row.itemId), row.location, row.reference, movementSource(row.reference), row.direction].join(" "),
  );

  const csv = useMemo(() => {
    if (!historyItemId) return "";
    return historyCSV(
      movements as never[],
      historyItemId,
      historyLocation,
      historyFromDate,
      historyToDate,
    );
  }, [historyItemId, historyLocation, historyFromDate, historyToDate, movements]);

  const stockTotals = (row: Row) => {
    let inQty = 0;
    let outQty = 0;
    for (const m of movements) {
      if (m.itemId !== row.itemId || m.location !== row.location) continue;
      const qty = Number(m.quantity ?? 0);
      if ((m.direction ?? "in") === "in") inQty += qty;
      else outQty += qty;
    }
    return { inQty, outQty };
  };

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
        <div className="mt-4 max-h-[28rem] overflow-auto rounded-xl border border-navy/10">
          {filteredStock.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="box" />
              <span>No stock recorded yet. Add a stock-in movement to begin.</span>
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Location</th>
                  <th className="px-3 py-2">In</th>
                  <th className="px-3 py-2">Out</th>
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
                  const totals = stockTotals(row);
                  return (
                    <tr key={row.id} className="border-b border-navy/5 last:border-0">
                      <td className="px-3 py-3 font-semibold text-navy">{itemName(row.itemId)}</td>
                      <td className="px-3 py-3 text-navy/70">{String(row.location ?? "")}</td>
                      <td className="px-3 py-3 text-navy/70">{totals.inQty}</td>
                      <td className="px-3 py-3 text-navy/70">{totals.outQty}</td>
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
                          onClick={() => openHistory(String(row.itemId ?? ""), String(row.location ?? ""))}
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-navy">Movement ledger</h2>
          <span className="rounded-full bg-navy/5 px-3 py-1 text-xs font-bold text-navy/60">
            {filteredLedger.length} movement{filteredLedger.length === 1 ? "" : "s"}
          </span>
        </div>
        <input
          value={movementSearch}
          onChange={(event) => setMovementSearch(event.target.value)}
          placeholder="Search item, reference, source, direction or date…"
          className="ui-input mt-3 w-full rounded-xl px-3 py-2.5 text-sm"
        />
        <div className="mt-4 max-h-[28rem] overflow-auto rounded-xl border border-navy/10">
          {filteredLedger.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="chart" />
              <span>{movements.length === 0 ? "No movements yet." : "No movements match your search."}</span>
            </div>
          ) : (
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">In</th>
                  <th className="px-3 py-2">Out</th>
                  <th className="px-3 py-2">Unit cost</th>
                  <th className="px-3 py-2">Reference</th>
                </tr>
              </thead>
              <tbody>
                {filteredLedger.map((row) => (
                  <tr key={row.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-3 py-3 text-navy/70">{String(row.date ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{itemName(row.itemId)} · {String(row.location ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{movementSource(row.reference)}</td>
                    <td className="px-3 py-3 text-navy/70">{row.direction === "in" ? Number(row.quantity ?? 0) : ""}</td>
                    <td className="px-3 py-3 text-navy/70">{row.direction === "out" ? Number(row.quantity ?? 0) : ""}</td>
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
              <SearchableSelect
                label="Item"
                value={historyItemId}
                onSelect={setHistoryItemId}
                options={[{ id: "", name: "All items" }, ...items.map((item) => ({ id: item.id, name: String(item.name ?? "") }))]}
              />
            </div>
            <div>
              <label className="text-sm font-semibold text-navy">Location</label>
              <select value={historyLocation} onChange={(event) => setHistoryLocation(event.target.value)} className={inputClass}>
                <option value="">All locations</option>
                {locations.map((place) => (
                  <option key={place} value={place}>{place}</option>
                ))}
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

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Opening", summary.opening],
            ["Purchases", summary.purchase],
            ["Sales", summary.sale],
            ["Closing", summary.closing],
          ].map(([label, value]) => {
            const totals = value as { quantity: number; valueMinor: number };
            return (
              <div key={label as string} className={`rounded-xl p-3 ${label === "Closing" ? "bg-brand/10" : "bg-navy/5"}`}>
                <p className="text-xs font-semibold uppercase text-navy/50">{label as string}</p>
                <p className="text-lg font-black text-navy">{totals.quantity}</p>
                <p className="text-xs text-navy/60">{formatMoney(totals.valueMinor)}</p>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-navy/50">
          Returns: credit notes {summary.creditNote.quantity} in, debit notes {summary.debitNote.quantity} out · adjustments {summary.adjustment.quantity}. Values are at recorded cost.
        </p>

        {filteredMovements.length > 0 ? (
          <div className="mt-4 max-h-[30rem] overflow-auto rounded-xl border border-navy/10">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">In</th>
                  <th className="px-3 py-2">Out</th>
                  <th className="px-3 py-2">Balance</th>
                  <th className="px-3 py-2">Unit cost</th>
                  <th className="px-3 py-2">Reference</th>
                </tr>
              </thead>
              <tbody>
                {filteredMovements.map((row) => {
                  const balance = runningBalances.get(String(row.id ?? ""));
                  return (
                    <tr key={row.id} className="border-b border-navy/5 last:border-0">
                      <td className="px-3 py-3 text-navy/70">{String(row.date ?? "")}</td>
                      <td className="px-3 py-3 text-navy/70">{itemName(row.itemId)} · {String(row.location ?? "")}</td>
                      <td className="px-3 py-3 text-navy/70">{movementSource(row.reference)}</td>
                      <td className="px-3 py-3 text-navy/70">{row.direction === "in" ? Number(row.quantity ?? 0) : ""}</td>
                      <td className="px-3 py-3 text-navy/70">{row.direction === "out" ? Number(row.quantity ?? 0) : ""}</td>
                      <td className="px-3 py-3 font-semibold text-navy">
                        {historyItemId && balance ? `${balance.quantity} · ${formatMoney(balance.valueMinor)}` : "—"}
                      </td>
                      <td className="px-3 py-3 text-navy/70">{moneyInput(Number(row.unitCostMinor ?? 0))}</td>
                      <td className="px-3 py-3 text-navy/70">{String(row.reference ?? "")}</td>
                    </tr>
                  );
                })}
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
                  const allCsv = historyCSV(movements as never[], historyItemId, "");
                  const blob = new Blob([allCsv], { type: "text/csv" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "inventory-history-all.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                title="Selected item, all dates and locations"
                className="rounded-xl border border-navy/15 px-4 py-2 text-sm font-bold text-navy"
              >
                Download all history
              </button>
            </div>
            <p className="mt-2 text-xs text-navy/50">
              Filtered CSV follows the date and location above; all history ignores them.
            </p>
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
