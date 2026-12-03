"use client";

import Link from "next/link";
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
import { InfoTooltip } from "@/components/info-tooltip";
import { SearchableSelect } from "@/components/searchable-select";
import type { PurchaseRow } from "@/lib/purchase";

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
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [stockFromDate, setStockFromDate] = useState("");
  const [stockToDate, setStockToDate] = useState("");
  const [ledgerFromDate, setLedgerFromDate] = useState("");
  const [ledgerToDate, setLedgerToDate] = useState("");
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const [stockData, movementData, itemData, purchaseData] = await Promise.all([
        apiFetch<{ items: Row[] }>(token, "/api/data/stock"),
        apiFetch<{ items: Row[] }>(token, "/api/stock/movements"),
        apiFetch<{ items: Row[] }>(token, "/api/inventory/options"),
        apiFetch<{ items: PurchaseRow[] }>(token, "/api/purchases").catch(() => ({ items: [] as PurchaseRow[] })),
      ]);
      setStock(stockData.items);
      setMovements(movementData.items);
      setItems(itemData.items);
      setPurchases(purchaseData.items);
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
  const supplierForItem = (itemId: string, locationValue: string) => {
    const purchaseByNumber = new Map(purchases.map((p) => [String(p.number).toUpperCase(), p.supplier]));
    const candidates = movements
      .filter(
        (m) =>
          String(m.itemId ?? "") === itemId &&
          (m.direction ?? "in") === "in" &&
          movementSource(m.reference) === "Purchase",
      )
      .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    const pick = candidates.find((m) => !locationValue || String(m.location ?? "") === locationValue) ?? candidates[0];
    if (!pick) {
      return "—";
    }
    const ref = String(pick.reference ?? "").toUpperCase();
    for (const [number, supplier] of purchaseByNumber.entries()) {
      if (number && ref.includes(number)) {
        return supplier;
      }
    }
    return "—";
  };

  const stockRows: Array<Row & { inQty: number; outQty: number; onHandQty: number; supplier: string; lastMovementDate: string }> = stock.map((row) => {
    const rowItemId = String(row.itemId ?? "");
    const rowLocation = String(row.location ?? "");
    const itemMovements = movements.filter(
      (m) => String(m.itemId ?? "") === rowItemId && String(m.location ?? "") === rowLocation,
    );
    const inRange = itemMovements.filter(
      (m) =>
        (!stockFromDate || String(m.date ?? "") >= stockFromDate) &&
        (!stockToDate || String(m.date ?? "") <= stockToDate),
    );
    let inQty = 0;
    let outQty = 0;
    for (const m of inRange) {
      const qty = Number(m.quantity ?? 0);
      if ((m.direction ?? "in") === "in") inQty += qty;
      else outQty += qty;
    }
    const asOfMovements = stockToDate
      ? itemMovements.filter((m) => String(m.date ?? "") <= stockToDate)
      : itemMovements;
    const onHandQty = stockToDate
      ? asOfMovements.reduce((sum, m) => {
          const qty = Number(m.quantity ?? 0);
          return sum + ((m.direction ?? "in") === "in" ? qty : -qty);
        }, 0)
      : Number(row.quantity ?? 0);
    const lastMovement = [...itemMovements].sort((a, b) =>
      String(b.date ?? "").localeCompare(String(a.date ?? "")),
    )[0];
    return {
      ...row,
      inQty,
      outQty,
      onHandQty,
      supplier: supplierForItem(rowItemId, rowLocation),
      lastMovementDate: String(lastMovement?.date ?? "—"),
    };
  });

  const lowStock = stockRows.filter((row) => row.onHandQty <= reorderFor(row));
  const filteredStock = (
    stockSearch.trim()
      ? filterSmartSearch(stockRows, stockSearch, (row) =>
          [itemName(row.itemId), row.location, row.supplier, row.inQty, row.outQty, row.onHandQty, row.lastMovementDate].join(" "),
        )
      : stockRows
  ) as Array<Row & { inQty: number; outQty: number; onHandQty: number; supplier: string; lastMovementDate: string }>;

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

  useEffect(() => {
    if (!detailItemId) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailItemId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailItemId]);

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
    movements.filter(
      (m) =>
        (!ledgerFromDate || String(m.date ?? "") >= ledgerFromDate) &&
        (!ledgerToDate || String(m.date ?? "") <= ledgerToDate),
    ),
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
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-navy">
            <span className="inline-flex items-center gap-1">
              From date
              <InfoTooltip text="Filters stock totals and movements from this date onward. Leave empty for all time." label="From date explanation" />
            </span>
            <input type="date" value={stockFromDate} onChange={(event) => setStockFromDate(event.target.value)} className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm" />
          </label>
          <label className="text-sm font-semibold text-navy">
            <span className="inline-flex items-center gap-1">
              To date
              <InfoTooltip text="Filters stock totals and movements up to this date. Leave empty for all time." label="To date explanation" />
            </span>
            <input type="date" value={stockToDate} onChange={(event) => setStockToDate(event.target.value)} className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm" />
          </label>
          <label className="text-sm font-semibold text-navy sm:col-span-2">
            Search
            <input
              value={stockSearch}
              onChange={(event) => setStockSearch(event.target.value)}
              placeholder="Search items, locations, suppliers, or stock levels…"
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
        </div>
        <div className="mt-4 max-h-[28rem] overflow-auto rounded-xl border border-navy/10">
          {filteredStock.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="box" />
              <span>{stockRows.length === 0 ? "No stock recorded yet. Add a stock-in movement to begin." : "No stock matches the selected filters."}</span>
            </div>
          ) : (
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-white">
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Item <InfoTooltip text="The item name from the item catalogue. Click it for details." label="Item explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Location <InfoTooltip text="Where this stock is kept, such as Main or a warehouse." label="Location explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Supplier <InfoTooltip text="The supplier from the most recent purchase movement for this item." label="Supplier explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">In <InfoTooltip text="Total quantity received in the selected date range." label="In explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Out <InfoTooltip text="Total quantity issued/sold in the selected date range." label="Out explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Type <InfoTooltip text="Dominant flow in the selected range: Mostly in, Mostly out, Balanced, or No movement." label="Type explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Quantity <InfoTooltip text="On-hand quantity as of the selected end date, or current quantity if no end date is set." label="Quantity explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Last movement <InfoTooltip text="Date of the most recent movement for this item and location." label="Last movement explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Unit cost <InfoTooltip text="Recorded cost per unit used to value this stock." label="Unit cost explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Status <InfoTooltip text="Low stock means on-hand quantity is at or below the item's reorder level." label="Status explanation" /></span></th>
                  <th className="px-3 py-2">History</th>
                </tr>
              </thead>
              <tbody>
                {filteredStock.map((row) => {
                  const inQty = Number(row.inQty ?? 0);
                  const outQty = Number(row.outQty ?? 0);
                  const onHandQty = Number(row.onHandQty ?? 0);
                  const isLow = onHandQty <= reorderFor(row);
                  const flowType =
                    inQty === 0 && outQty === 0
                      ? "No movement"
                      : inQty > outQty
                        ? "Mostly in"
                        : outQty > inQty
                          ? "Mostly out"
                          : "Balanced";
                  return (
                    <tr key={row.id} className="border-b border-navy/5 last:border-0">
                      <td className="px-3 py-3 font-semibold text-navy">
                        <button type="button" onClick={() => setDetailItemId(String(row.itemId ?? ""))} className="text-left hover:text-brand hover:underline">
                          {itemName(row.itemId)}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-navy/70">{String(row.location ?? "")}</td>
                      <td className="px-3 py-3 text-navy/70">{String(row.supplier ?? "—")}</td>
                      <td className="px-3 py-3 text-navy/70">{inQty}</td>
                      <td className="px-3 py-3 text-navy/70">{outQty}</td>
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-navy/5 px-2 py-1 text-[11px] font-bold text-navy/65">
                          {flowType}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-navy/70">
                        <button type="button" onClick={() => setDetailItemId(String(row.itemId ?? ""))} className="font-semibold hover:text-brand hover:underline">
                          {onHandQty}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-navy/70">{String(row.lastMovementDate ?? "—")}</td>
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
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-navy">
            <span className="inline-flex items-center gap-1">
              From date
              <InfoTooltip text="Shows movements on or after this date." label="From date explanation" />
            </span>
            <input type="date" value={ledgerFromDate} onChange={(event) => setLedgerFromDate(event.target.value)} className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm" />
          </label>
          <label className="text-sm font-semibold text-navy">
            <span className="inline-flex items-center gap-1">
              To date
              <InfoTooltip text="Shows movements on or before this date." label="To date explanation" />
            </span>
            <input type="date" value={ledgerToDate} onChange={(event) => setLedgerToDate(event.target.value)} className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm" />
          </label>
          <label className="text-sm font-semibold text-navy sm:col-span-2">
            Search
            <input
              value={movementSearch}
              onChange={(event) => setMovementSearch(event.target.value)}
              placeholder="Search item, reference, source, direction or date…"
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </label>
        </div>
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
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Date <InfoTooltip text="Date the stock movement was recorded." label="Date explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Item <InfoTooltip text="Item and location affected by this movement." label="Item explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Type <InfoTooltip text="Purchase (PV), Sale (SV), Credit note (CN), Debit note (DN), or Adjustment." label="Type explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">In <InfoTooltip text="Quantity received." label="In explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Out <InfoTooltip text="Quantity issued or sold." label="Out explanation" /></span></th>
                  <th className="px-3 py-2"><span className="inline-flex items-center gap-1">Unit cost <InfoTooltip text="Recorded cost per unit for this movement." label="Unit cost explanation" /></span></th>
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

        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: "Opening",
              value: summary.opening,
              tip: "On-hand quantity and value at the start of the selected date range, or from the first movement if no start date is set.",
            },
            {
              label: "Purchases In",
              value: summary.purchase,
              tip: "Total quantity and value received through purchase vouchers (PV) in the selected range.",
            },
            {
              label: "Sales Out",
              value: summary.sale,
              tip: "Total quantity and value sent through sales vouchers (SV) in the selected range. Sales out are shown as negative movement.",
            },
            {
              label: "Adjustments ±",
              value: {
                quantity:
                  summary.creditNote.quantity +
                  summary.debitNote.quantity +
                  summary.adjustment.quantity,
                valueMinor:
                  summary.creditNote.valueMinor +
                  summary.debitNote.valueMinor +
                  summary.adjustment.valueMinor,
              },
              tip: "Net of credit notes (CN, stock in), debit notes (DN, stock out), and manual adjustments in the selected range.",
            },
            {
              label: "Closing",
              value: summary.closing,
              tip: "Opening + Purchases In + Sales Out + Adjustments ± = Closing. Values are at recorded cost.",
            },
          ].map((tile) => (
            <div
              key={tile.label}
              className={`rounded-xl p-3 ${tile.label === "Closing" ? "bg-brand/10" : "bg-navy/5"}`}
            >
              <p className="flex items-center gap-1 text-xs font-semibold uppercase text-navy/50">
                {tile.label}
                <InfoTooltip text={tile.tip} label={`${tile.label} explanation`} />
              </p>
              <p className="text-lg font-black text-navy">{tile.value.quantity}</p>
              <p className="text-xs text-navy/60">{formatMoney(tile.value.valueMinor)}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-navy/50">
          Returns: credit notes {summary.creditNote.quantity} in, debit notes {summary.debitNote.quantity} out · manual adjustments {summary.adjustment.quantity}. Values are at recorded cost.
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
                      <td className="px-3 py-3 text-navy/70">
                        <button type="button" onClick={() => setDetailItemId(String(row.itemId ?? ""))} className="text-left hover:text-brand hover:underline">
                          {itemName(row.itemId)}
                        </button>
                        <span className="text-navy/45"> · {String(row.location ?? "")}</span>
                      </td>
                      <td className="px-3 py-3 text-navy/70">{movementSource(row.reference)}</td>
                      <td className="px-3 py-3 text-navy/70">{row.direction === "in" ? Number(row.quantity ?? 0) : ""}</td>
                      <td className="px-3 py-3 text-navy/70">{row.direction === "out" ? Number(row.quantity ?? 0) : ""}</td>
                      <td className="px-3 py-3 font-semibold text-navy">
                        {historyItemId && balance ? (
                          <button type="button" onClick={() => setDetailItemId(String(row.itemId ?? ""))} className="hover:text-brand hover:underline">
                            {balance.quantity} · {formatMoney(balance.valueMinor)}
                          </button>
                        ) : "—"}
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

      {detailItemId ? (() => {
        const detailItem = items.find((item) => item.id === detailItemId);
        const detailStock = stock.filter((row) => row.itemId === detailItemId);
        const detailMovements = movements
          .filter((row) => row.itemId === detailItemId)
          .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
        const lastMovement = detailMovements[0];
        const onHandQty = detailStock.reduce((sum, row) => sum + Number(row.quantity ?? 0), 0);
        const onHandValue = detailStock.reduce(
          (sum, row) => sum + Number(row.quantity ?? 0) * Number(row.unitCostMinor ?? 0),
          0,
        );
        const reorder = Number(detailItem?.reorderLevel ?? 0);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-navy/30 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Item details"
            onClick={() => setDetailItemId(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-navy/45">Item details</p>
                  <h3 className="text-lg font-black text-navy">{String(detailItem?.name ?? detailItemId)}</h3>
                  <p className="text-xs text-navy/55">SKU {String(detailItem?.sku ?? "—")} · {String(detailItem?.unit ?? "unit")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailItemId(null)}
                  className="rounded-lg px-2 py-1 text-sm font-bold text-navy/50 hover:bg-navy/5"
                >
                  Close
                </button>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl bg-navy/5 p-3">
                  <dt className="text-xs font-semibold uppercase text-navy/45">On hand</dt>
                  <dd className="font-black text-navy">{onHandQty}</dd>
                  <dd className="text-xs text-navy/55">{formatMoney(onHandValue)}</dd>
                </div>
                <div className="rounded-xl bg-navy/5 p-3">
                  <dt className="text-xs font-semibold uppercase text-navy/45">Reorder at</dt>
                  <dd className="font-black text-navy">{reorder}</dd>
                  <dd className={`text-xs font-semibold ${onHandQty <= reorder ? "text-error" : "text-brand"}`}>
                    {onHandQty <= reorder ? "Low stock" : "OK"}
                  </dd>
                </div>
                <div className="rounded-xl bg-navy/5 p-3 col-span-2">
                  <dt className="text-xs font-semibold uppercase text-navy/45">Last movement</dt>
                  <dd className="font-semibold text-navy">
                    {lastMovement
                      ? `${String(lastMovement.date ?? "")} · ${movementSource(lastMovement.reference)} · ${lastMovement.direction === "in" ? "+" : "-"}${Number(lastMovement.quantity ?? 0)}`
                      : "No movements yet"}
                  </dd>
                </div>
              </dl>
              <div className="mt-4 flex gap-2">
                <Link
                  href="/purchases"
                  className="brand-gradient rounded-xl px-4 py-2 text-sm font-bold text-white"
                >
                  Create purchase
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    openHistory(detailItemId, "");
                    setDetailItemId(null);
                  }}
                  className="rounded-xl border border-navy/15 px-4 py-2 text-sm font-bold text-navy"
                >
                  View history
                </button>
              </div>
            </div>
          </div>
        );
      })() : null}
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
