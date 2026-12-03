"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { FeatureGuard } from "@/components/feature-guard";
import { PartyPicker } from "@/components/party-picker";
import { ItemPicker } from "@/components/item-picker";
import { InfoTooltip } from "@/components/info-tooltip";
import { PriceCalculator } from "@/components/price-calculator";
import { SignOutButton } from "@/components/sign-out-button";
import { TableAction } from "@/components/table-action";
import { UiIcon } from "@/components/ui/icon";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, todayIso } from "@/lib/api-client";
import type { InvoicePartyOption } from "@/lib/invoice-options";
import { formatMoney, moneyInput, parseMoney as moneyToMinor } from "@/lib/money";
import { getErrorMessage } from "@/lib/errors";
import type { PurchaseRow } from "@/lib/purchase";
import { calculatePurchase, filterPurchaseRows } from "@/lib/purchase";
import type { ReturnableLine } from "@/lib/returns";
import type { TaxCategory, TaxRate } from "@/lib/domain";

interface Option {
  id: string;
  name: string;
}

interface AccountOption extends Option {
  code: string;
}

interface ItemOption extends Option {
  sku: string;
  purchasePriceMinor: number;
  taxCategory: TaxCategory;
}

interface PurchaseLine {
  itemId: string;
  quantity: string;
  unitCost: string;
  description: string;
  taxCategory: TaxCategory;
}

interface Options {
  accounts: AccountOption[];
  parties: InvoicePartyOption[];
  items: ItemOption[];
  taxRates: TaxRate[];
}

interface QuickAddState {
  name: string;
  address: string;
  tin: string;
  phone: string;
  email: string;
}

interface PayState {
  id: string;
  number: string;
  balanceMinor: number;
}

interface ReturnState {
  id: string;
  number: string;
  date: string;
  narration: string;
  lines: ReturnableLine[];
  quantities: string[];
}

const inputClass = "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

function findAccount(
  accounts: AccountOption[],
  code: string,
  keyword: string,
): string {
  const byCode = accounts.find((account) => account.id === code || account.code === code);
  if (byCode) {
    return byCode.id;
  }
  return accounts.find((account) => account.name.toLowerCase().includes(keyword))?.id ?? "";
}

function saveDocument(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function PurchasesContent() {
  const { user, can, isAdmin } = useAuth();
  const canWrite = can("vouchers");
  const [options, setOptions] = useState<Options>({
    accounts: [],
    parties: [],
    items: [],
    taxRates: [],
  });
  const [tab, setTab] = useState<"new" | "list">("new");
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [filterSupplierId, setFilterSupplierId] = useState("");
  const [filterFromDate, setFilterFromDate] = useState("");
  const [filterToDate, setFilterToDate] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [supplierQuery, setSupplierQuery] = useState("");
  const [purchaseAccount, setPurchaseAccount] = useState("");
  const [payableAccount, setPayableAccount] = useState("");
  const [vatAccount, setVatAccount] = useState("");
  const [nhilAccount, setNhilAccount] = useState("");
  const [getfundAccount, setGetfundAccount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [narration, setNarration] = useState("");
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [priceIncludesTax, setPriceIncludesTax] = useState(false);
  const [lines, setLines] = useState<PurchaseLine[]>([
    {
      itemId: "",
      quantity: "1",
      unitCost: "0",
      description: "",
      taxCategory: "standard",
    },
  ]);
  const [payAccountId, setPayAccountId] = useState("");
  const [payState, setPayState] = useState<PayState | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [returnState, setReturnState] = useState<ReturnState | null>(null);
  const [quickAdd, setQuickAdd] = useState<QuickAddState | null>(null);
  const [itemQuickAdd, setItemQuickAdd] = useState<{ name: string; sku: string; unit: string; purchasePrice: string; lineIndex?: number } | null>(null);
  const [quickAddBusy, setQuickAddBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const [data, list] = await Promise.all([
        apiFetch<Options>(token, "/api/purchases/options"),
        apiFetch<{ items: PurchaseRow[] }>(token, "/api/purchases"),
      ]);
      setOptions(data);
      setPurchases(list.items);
      const everpack = data.parties.find((party) =>
        party.name.toLowerCase().includes("everpack"),
      );
      const supplier = everpack ?? data.parties[0];
      setSupplierId(supplier?.id ?? "");
      setSupplierQuery(supplier?.name ?? "");
      setPurchaseAccount(findAccount(data.accounts, "acc-5000", "purchase"));
      setPayableAccount(findAccount(data.accounts, "acc-2000", "payable"));
      setVatAccount(findAccount(data.accounts, "acc-1210", "vat input"));
      setNhilAccount(findAccount(data.accounts, "acc-1220", "nhil input"));
      setGetfundAccount(findAccount(data.accounts, "acc-1230", "getfund input"));
      setPayAccountId(findAccount(data.accounts, "acc-1000", "cash"));
      setLines((current) =>
        current.map((line, index) =>
          index === 0 && !line.itemId && data.items[0]
            ? {
                ...line,
                itemId: data.items[0].id,
                unitCost: moneyInput(data.items[0].purchasePriceMinor),
                taxCategory: data.items[0].taxCategory,
              }
            : line,
        ),
      );
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const selectedSupplier = options.parties.find((party) => party.id === supplierId);

  const filterSuppliers = useMemo(() => {
    const suppliers = new Map<string, string>();
    for (const row of purchases) {
      suppliers.set(row.supplierId, row.supplier);
    }
    return Array.from(suppliers, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [purchases]);

  const filteredPurchases = useMemo(
    () =>
      filterPurchaseRows(purchases, {
        supplierId: filterSupplierId,
        fromDate: filterFromDate,
        toDate: filterToDate,
      }),
    [purchases, filterSupplierId, filterFromDate, filterToDate],
  );

  const hasFilters = Boolean(
    filterSupplierId || filterFromDate || filterToDate,
  );

  const taxInputAccounts = options.accounts.filter(
    (account) =>
      /input/i.test(account.name) ||
      ["1210", "1220", "1230"].includes(account.code),
  );

  const totals = useMemo(() => {
    try {
      return calculatePurchase(
        lines
          .filter((line) => line.itemId && Number(line.quantity) > 0)
          .map((line) => ({
            itemId: line.itemId,
            quantity: Number(line.quantity),
            unitCostMinor: moneyToMinor(line.unitCost || "0"),
            taxCategory: line.taxCategory,
          })),
        date,
        options.taxRates,
        priceIncludesTax,
      );
    } catch {
      return {
        grossMinor: 0,
        subtotalMinor: 0,
        vatMinor: 0,
        nhilMinor: 0,
        getfundMinor: 0,
        totalTaxMinor: 0,
        totalMinor: 0,
      };
    }
  }, [lines, date, options.taxRates, priceIncludesTax]);

  function setLine(index: number, patch: Partial<PurchaseLine>) {
    setLines((current) =>
      current.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)),
    );
  }

  function chooseItem(index: number, itemId: string) {
    const item = options.items.find((candidate) => candidate.id === itemId);
    setLine(index, {
      itemId,
      unitCost: item ? moneyInput(item.purchasePriceMinor) : "0",
      taxCategory: item?.taxCategory ?? "standard",
    });
  }

  async function postPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    if (!supplierId || selectedSupplier?.name.trim().toLowerCase() !== supplierQuery.trim().toLowerCase()) {
      setError("Choose a supplier from the list, or clear the selection.");
      return;
    }
    if (!purchaseAccount || !payableAccount) {
      setError("Choose a purchase account and a payable account.");
      return;
    }
    let calculated;
    try {
      calculated = calculatePurchase(
        lines
          .filter((line) => line.itemId)
          .map((line) => ({
            itemId: line.itemId,
            quantity: Number(line.quantity),
            unitCostMinor: moneyToMinor(line.unitCost || "0"),
            taxCategory: line.taxCategory,
          })),
        date,
        options.taxRates,
        priceIncludesTax,
      );
    } catch (postError) {
      setError(getErrorMessage(postError));
      return;
    }
    if (calculated.totalTaxMinor > 0 && (!vatAccount || !nhilAccount || !getfundAccount)) {
      setError("Choose the VAT, NHIL and GETFund input accounts.");
      return;
    }

    const voucherLines = [
      {
        accountId: purchaseAccount,
        debitMinor: calculated.subtotalMinor,
        creditMinor: 0,
        description: `Goods from ${selectedSupplier.name}`,
      },
      ...(calculated.vatMinor > 0
        ? [{ accountId: vatAccount, debitMinor: calculated.vatMinor, creditMinor: 0, description: "Input VAT" }]
        : []),
      ...(calculated.nhilMinor > 0
        ? [{ accountId: nhilAccount, debitMinor: calculated.nhilMinor, creditMinor: 0, description: "Input NHIL" }]
        : []),
      ...(calculated.getfundMinor > 0
        ? [{ accountId: getfundAccount, debitMinor: calculated.getfundMinor, creditMinor: 0, description: "Input GETFund" }]
        : []),
      {
        accountId: payableAccount,
        debitMinor: 0,
        creditMinor: calculated.totalMinor,
        description: `Amount owed to ${selectedSupplier.name}`,
      },
    ];
    const pricedLines = lines
      .map((line, lineIndex) => ({ line, lineIndex }))
      .filter(({ line }) => line.itemId && Number(line.quantity) > 0)
      .map(({ line, lineIndex }) => ({
        lineIndex,
        itemId: line.itemId,
        quantity: Number(line.quantity),
        unitCostMinor: moneyToMinor(line.unitCost || "0"),
        taxCategory: line.taxCategory,
      }));
    const grossMinor = pricedLines.reduce(
      (sum, line) => sum + line.quantity * line.unitCostMinor,
      0,
    );
    const allocate = (total: number) => {
      let allocated = 0;
      return pricedLines.map((line, index) => {
        const share =
          index === pricedLines.length - 1
            ? total - allocated
            : Math.round((total * line.quantity * line.unitCostMinor) / (grossMinor || 1));
        allocated += share;
        return share;
      });
    };
    const taxableShares = allocate(calculated.subtotalMinor);
    const vatShares = allocate(calculated.vatMinor);
    const nhilShares = allocate(calculated.nhilMinor);
    const getfundShares = allocate(calculated.getfundMinor);
    const itemLines = pricedLines.map((line, index) => ({
      itemId: line.itemId,
      location: "Main",
      quantity: line.quantity,
      unitCostMinor: line.unitCostMinor,
      description: lines[line.lineIndex]?.description ?? "",
      taxCategory: line.taxCategory,
      taxableMinor: taxableShares[index],
      vatMinor: vatShares[index],
      nhilMinor: nhilShares[index],
      getfundMinor: getfundShares[index],
      lineTotalMinor:
        taxableShares[index] +
        vatShares[index] +
        nhilShares[index] +
        getfundShares[index],
    }));

    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string }>(token, "/api/vouchers", {
        method: "POST",
        body: JSON.stringify({
          type: "purchase",
          date,
          partyId: supplierId,
          branch: "Main",
          narration: narration || `Purchase from ${selectedSupplier.name}`,
          currency: "GHS",
          exchangeRate: 1,
          lines: voucherLines,
          itemLines,
          vatMinor: calculated.vatMinor,
          nhilMinor: calculated.nhilMinor,
          getfundMinor: calculated.getfundMinor,
          supplierInvoiceNumber,
          purchaseSubtotalMinor: calculated.subtotalMinor,
          purchaseGrossMinor: calculated.grossMinor,
          priceIncludesTax,
        }),
      });
      setNotice(`Purchase ${result.number} posted. Open All purchases to view or pay it.`);
      setSupplierInvoiceNumber("");
      await load();
      setTab("list");
    } catch (postError) {
      setError(getErrorMessage(postError));
    } finally {
      setBusy(false);
    }
  }

  async function saveQuickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !quickAdd?.name.trim()) {
      return;
    }
    setQuickAddBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{
        id: string;
        created: boolean;
        party: InvoicePartyOption;
      }>(token, "/api/purchases/quick-add", {
        method: "POST",
        body: JSON.stringify(quickAdd),
      });
      const party = result.party ?? { id: result.id, name: quickAdd.name };
      setOptions((current) => ({
        ...current,
        parties: [...current.parties.filter((entry) => entry.id !== party.id), party],
      }));
      setSupplierId(party.id);
      setSupplierQuery(party.name);
      setNotice(`${result.created ? "Added" : "Reused"} ${party.name}.`);
      setQuickAdd(null);
    } catch (quickAddError) {
      setError(getErrorMessage(quickAddError));
    } finally {
      setQuickAddBusy(false);
    }
  }

  async function saveItemQuickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !itemQuickAdd?.name.trim()) {
      return;
    }
    setQuickAddBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{
        id: string;
        created: boolean;
        item: {
          id: string;
          name: string;
          sku?: string;
          purchasePriceMinor: number;
          taxCategory?: TaxCategory;
        };
      }>(token, "/api/purchases/quick-add", {
        method: "POST",
        body: JSON.stringify({
          kind: "item",
          name: itemQuickAdd.name,
          sku: itemQuickAdd.sku,
          unit: itemQuickAdd.unit,
          purchasePrice: itemQuickAdd.purchasePrice,
        }),
      });
      const item: ItemOption = {
        id: result.item?.id ?? result.id,
        name: result.item?.name ?? itemQuickAdd.name,
        sku: result.item?.sku ?? itemQuickAdd.sku.toUpperCase(),
        purchasePriceMinor: result.item?.purchasePriceMinor ?? 0,
        taxCategory: result.item?.taxCategory ?? "standard",
      };
      setOptions((current) => ({
        ...current,
        items: [...current.items.filter((entry) => entry.id !== item.id), item],
      }));
      if (itemQuickAdd.lineIndex !== undefined) {
        chooseItem(itemQuickAdd.lineIndex, item.id);
      }
      setNotice(`${result.created ? "Added" : "Reused"} ${item.name}.`);
      setItemQuickAdd(null);
    } catch (quickAddError) {
      setError(getErrorMessage(quickAddError));
    } finally {
      setQuickAddBusy(false);
    }
  }

  async function downloadPurchase(row: PurchaseRow) {
    if (!user) {
      return;
    }
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/purchases/${row.id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Download failed (${response.status}).`);
      }
      saveDocument(await response.blob(), `${row.number}-purchase-invoice.pdf`);
      setNotice(`Purchase invoice ${row.number} is ready.`);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    }
  }

  function openPay(row: PurchaseRow) {
    setPayState({ id: row.id, number: row.number, balanceMinor: row.balanceMinor });
    setPayAmount(moneyInput(row.balanceMinor));
    setError("");
    setNotice("");
  }

  async function submitPay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !payState) {
      return;
    }
    const amountMinor = moneyToMinor(payAmount || "0");
    if (amountMinor <= 0 || !payAccountId) {
      setError("Enter an amount and choose a Cash or Bank account.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string; balanceMinor: number }>(
        token,
        `/api/purchases/${payState.id}/pay`,
        {
          method: "POST",
          body: JSON.stringify({
            amountMinor,
            date: todayIso(),
            accountId: payAccountId,
          }),
        },
      );
      setNotice(
        `Payment ${result.number} posted. Balance now ${formatMoney(result.balanceMinor)}.`,
      );
      setPayState(null);
      await load();
    } catch (payError) {
      setError(getErrorMessage(payError));
    } finally {
      setBusy(false);
    }
  }

  async function openReturn(row: PurchaseRow) {
    if (!user) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{
        id: string;
        number: string;
        lines: ReturnableLine[];
      }>(token, `/api/purchases/${row.id}/return`);
      setPayState(null);
      setReturnState({
        id: result.id,
        number: result.number,
        date: todayIso(),
        narration: "",
        lines: result.lines,
        quantities: result.lines.map((line) => String(line.remainingQuantity)),
      });
    } catch (returnError) {
      setError(getErrorMessage(returnError));
    } finally {
      setBusy(false);
    }
  }

  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !returnState) {
      return;
    }
    const lines = returnState.lines
      .map((line, index) => ({
        sourceLineIndex: line.sourceLineIndex,
        quantity: Number(returnState.quantities[index] ?? 0),
      }))
      .filter((line) => line.quantity > 0);
    if (lines.length === 0) {
      setError("Enter a return quantity for at least one item.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string; returnedMinor: number }>(
        token,
        `/api/purchases/${returnState.id}/return`,
        {
          method: "POST",
          body: JSON.stringify({
            date: returnState.date,
            narration: returnState.narration,
            lines,
          }),
        },
      );
      setNotice(
        `Debit note ${result.number} posted. Supplier payable reduced by ${formatMoney(result.returnedMinor)}.`,
      );
      setReturnState(null);
      await load();
    } catch (returnError) {
      setError(getErrorMessage(returnError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Purchase"
      subtitle="Buy stock, tax it correctly, pay suppliers and check every posted purchase."
      actions={<SignOutButton />}
    >
      {error ? (
        <p role="alert" className="mb-5 rounded-xl bg-error/10 p-4 text-sm text-error">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="mb-5 rounded-xl bg-brand/15 p-4 text-sm font-semibold text-brand">{notice}</p>
      ) : null}

      {!canWrite ? (
        <section className="glass-panel rounded-2xl p-6">
          <p className="text-sm text-navy/65">
            Your role is read-only. Ask an admin or accountant to post purchases and payments.
          </p>
        </section>
      ) : null}

      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("new")}
          className={`rounded-full px-4 py-2 text-sm font-bold transition ${
            tab === "new" ? "brand-gradient text-white" : "border border-navy/15 text-navy"
          }`}
        >
          New purchase
        </button>
        <button
          type="button"
          onClick={() => setTab("list")}
          className={`rounded-full px-4 py-2 text-sm font-bold transition ${
            tab === "list" ? "brand-gradient text-white" : "border border-navy/15 text-navy"
          }`}
        >
          All purchases ({purchases.length})
        </button>
      </div>

      {tab === "new" ? (
        <section className="glass-panel rounded-2xl p-6">
          <h2 className="text-lg font-bold text-navy">New purchase</h2>
          <form onSubmit={postPurchase} className="mt-5 space-y-5">
            <div className="grid gap-4 sm:grid-cols-4">
              <PartyPicker
                label="Supplier"
                value={supplierQuery}
                parties={options.parties}
                onSelect={(party) => setSupplierId(party.id)}
                onTextChange={setSupplierQuery}
                onClear={() => {
                  setSupplierId("");
                  setSupplierQuery("");
                }}
                clearLabel="Clear supplier"
                placeholder="Search suppliers…"
                quickAddLabel="＋ New supplier…"
                emptyLabel="No suppliers found."
                onQuickAdd={
                  isAdmin ? (name) => setQuickAdd({ name, address: "", tin: "", phone: "", email: "" }) : undefined
                }
                required
              />
              <label className="text-sm font-semibold text-navy">
                Purchase date
                <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} required />
              </label>
              <label className="text-sm font-semibold text-navy">
                Supplier invoice / reference
                <input
                  value={supplierInvoiceNumber}
                  onChange={(event) => setSupplierInvoiceNumber(event.target.value)}
                  className={inputClass}
                  placeholder="e.g. EVER-1234"
                />
              </label>
              <label className="text-sm font-semibold text-navy">
                <span className="inline-flex items-center gap-1">
                  Price mode
                  <InfoTooltip text="Tax exclusive adds VAT/NHIL/GETFund on top. Tax inclusive means the unit cost already includes those taxes and they will be backed out." label="Price mode explanation" />
                </span>
                <select
                  value={priceIncludesTax ? "inclusive" : "exclusive"}
                  onChange={(event) => setPriceIncludesTax(event.target.value === "inclusive")}
                  className={inputClass}
                >
                  <option value="exclusive">Tax exclusive</option>
                  <option value="inclusive">Tax inclusive</option>
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-semibold text-navy">
                Purchase account
                <select value={purchaseAccount} onChange={(event) => setPurchaseAccount(event.target.value)} className={inputClass}>
                  {options.accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-navy">
                Payable account
                <select value={payableAccount} onChange={(event) => setPayableAccount(event.target.value)} className={inputClass}>
                  {options.accounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm font-semibold text-navy">
              Narration
              <input
                value={narration}
                onChange={(event) => setNarration(event.target.value)}
                className={inputClass}
                placeholder={`Purchase from ${selectedSupplier?.name ?? "supplier"}`}
              />
            </label>

            <div>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_80px_110px_minmax(0,110px)_minmax(0,1fr)_32px] text-xs font-bold uppercase text-navy/50">
                <span>Item</span><span>Qty</span><span>Unit cost</span><span>Tax</span><span>Note</span><span />
              </div>
              {lines.map((line, index) => (
                <div
                  key={index}
                  className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_80px_110px_minmax(0,110px)_minmax(0,1fr)_32px]"
                >
<ItemPicker
                              label="Item"
                              value={line.itemId}
                              items={options.items.map((item) => ({ id: String(item.id), name: String(item.name ?? item.id) }))}
                              onSelect={(item) => chooseItem(index, item.id)}
                              onTextChange={(value) => {
                                const chosen = options.items.map((i) => ({ id: String(i.id), name: String(i.name ?? i.id) })).find((i) => i.name === value);
                                const chosenId = chosen?.id;
if (chosenId) chooseItem(index, chosenId as string);
                              }}
                              quickAddLabel="＋ New item…"
                              onQuickAdd={isAdmin ? (name) => setItemQuickAdd({ name, sku: "", unit: "pcs", purchasePrice: "0", lineIndex: index }) : undefined}
                              className={inputClass}
                              aria-label={`Purchase item ${index + 1}`} />
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={line.quantity}
                    onChange={(event) => setLine(index, { quantity: event.target.value })}
                    className={inputClass}
                    aria-label={`Quantity ${index + 1}`}
                  />
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitCost}
                      onChange={(event) => setLine(index, { unitCost: event.target.value })}
                      className={`${inputClass} pr-8`}
                      aria-label={`Unit cost ${index + 1}`}
                    />
                    <PriceCalculator
                      value={line.unitCost}
                      quantity={line.quantity}
                      onApply={(value) => setLine(index, { unitCost: value })}
                      label={`unit cost ${index + 1}`}
                    />
                  </div>
                  <select
                    value={line.taxCategory}
                    onChange={(event) => setLine(index, { taxCategory: event.target.value as TaxCategory })}
                    className={inputClass}
                    aria-label={`Tax category ${index + 1}`}
                  >
                    <option value="standard">Standard</option>
                    <option value="zeroRated">Zero-rated</option>
                    <option value="exempt">Exempt</option>
                  </select>
                  <input
                    value={line.description}
                    onChange={(event) => setLine(index, { description: event.target.value })}
                    className={inputClass}
                    aria-label={`Note ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                    className="rounded-xl px-2 text-error"
                    aria-label={`Remove item ${index + 1}`}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setLines((current) => [
                    ...current,
                    { itemId: "", quantity: "1", unitCost: "0", description: "", taxCategory: "standard" },
                  ])
                }
                className="mt-3 text-sm font-bold text-brand hover:underline"
              >
                + Add item
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-sm font-semibold text-navy">
                VAT input account
                <select value={vatAccount} onChange={(event) => setVatAccount(event.target.value)} className={inputClass}>
                  {taxInputAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-navy">
                NHIL input account
                <select value={nhilAccount} onChange={(event) => setNhilAccount(event.target.value)} className={inputClass}>
                  {taxInputAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold text-navy">
                GETFund input account
                <select value={getfundAccount} onChange={(event) => setGetfundAccount(event.target.value)} className={inputClass}>
                  {taxInputAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="rounded-xl bg-navy/5 p-4 text-sm text-navy/75">
              <p className="font-bold text-navy">Purchase invoice preview</p>
              <p>{priceIncludesTax ? "Subtotal (excl. tax)" : "Subtotal"}: {formatMoney(totals.subtotalMinor)}</p>
              <p>
                VAT {formatMoney(totals.vatMinor)} · NHIL {formatMoney(totals.nhilMinor)} · GETFund {formatMoney(totals.getfundMinor)}
              </p>
              <p className="mt-1 font-black text-navy">Total: {formatMoney(totals.totalMinor)}</p>
              <p className="mt-2 text-xs text-navy/55">
                Tax rates are read from Masters → Tax rates. Stock is updated when the purchase is posted.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !canWrite || totals.totalMinor <= 0}
                className="brand-gradient rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy ? "Posting…" : "Post purchase"}
              </button>
            </div>
          </form>
        </section>
      ) : (
        <section className="glass-panel rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-navy">All purchases</h2>
            <Link className="text-sm font-bold text-brand hover:underline" href="/reports?report=cash-book">
              Open Reports → Cash &amp; Bank book
            </Link>
          </div>

          {returnState ? (
            <form onSubmit={submitReturn} className="mt-5 rounded-xl border border-info/30 bg-info/5 p-4">
              <p className="text-sm font-bold text-navy">
                Return items from {returnState.number} · prices locked from the purchase
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold text-navy">
                  Return date
                  <input
                    type="date"
                    value={returnState.date}
                    onChange={(event) => setReturnState({ ...returnState, date: event.target.value })}
                    className={inputClass}
                    required
                  />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Narration (optional)
                  <input
                    value={returnState.narration}
                    onChange={(event) => setReturnState({ ...returnState, narration: event.target.value })}
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-navy/10 uppercase text-navy/50">
                      <th className="px-2 py-2">Item</th>
                      <th className="px-2 py-2 text-right">Available</th>
                      <th className="px-2 py-2 text-right">Source price</th>
                      <th className="px-2 py-2 text-right">Return qty</th>
                      <th className="px-2 py-2 text-right">Return value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnState.lines.map((line, index) => {
                      const quantity = Number(returnState.quantities[index] ?? 0);
                      return (
                        <tr key={line.sourceLineIndex} className="border-b border-navy/5">
                          <td className="px-2 py-2 font-semibold text-navy">{line.description}</td>
                          <td className="px-2 py-2 text-right text-navy/70">{line.remainingQuantity}</td>
                          <td className="px-2 py-2 text-right text-navy/70">
                            {formatMoney(line.unitPriceMinor)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input
                              type="number"
                              min="0"
                              max={line.remainingQuantity}
                              step="1"
                              value={returnState.quantities[index] ?? ""}
                              onChange={(event) =>
                                setReturnState((current) =>
                                  current
                                    ? {
                                        ...current,
                                        quantities: current.quantities.map((value, i) =>
                                          i === index ? event.target.value : value,
                                        ),
                                      }
                                    : current,
                                )
                              }
                              className="ui-input w-24 rounded-lg px-2 py-1.5 text-right text-xs"
                            />
                          </td>
                          <td className="px-2 py-2 text-right font-bold text-navy">
                            {formatMoney(Math.round((line.totalMinor * quantity) / (line.quantity || 1)))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy || !canWrite}
                  className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                >
                  {busy ? "Posting…" : "Post debit note"}
                </button>
                <button
                  type="button"
                  onClick={() => setReturnState(null)}
                  className="rounded-xl border border-navy/15 px-5 py-2.5 text-sm font-bold text-navy"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : null}

          {payState ? (
            <form onSubmit={submitPay} className="mt-5 rounded-xl border border-brand/30 bg-brand/5 p-4">
              <p className="text-sm font-bold text-navy">
                Pay {payState.number} · outstanding {formatMoney(payState.balanceMinor)}
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-semibold text-navy">
                  Amount (GHS)
                  <input value={payAmount} onChange={(event) => setPayAmount(event.target.value)} className={inputClass} inputMode="decimal" />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Pay from
                  <select value={payAccountId} onChange={(event) => setPayAccountId(event.target.value)} className={inputClass}>
                    {options.accounts
                      .filter((account) => ["1000", "1100"].includes(account.code) || /cash|bank/i.test(account.name))
                      .map((account) => (
                        <option key={account.id} value={account.id}>{account.name}</option>
                      ))}
                  </select>
                </label>
                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    disabled={busy || !canWrite}
                    className="brand-gradient w-full rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {busy ? "Posting…" : "Pay purchase"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayState(null)}
                    className="rounded-xl border border-navy/15 px-4 py-2.5 text-sm font-bold text-navy"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          ) : null}

          <div className="mt-5 grid gap-3 sm:grid-cols-4 sm:items-end">
            <label className="text-sm font-semibold text-navy">
              Supplier
              <select
                value={filterSupplierId}
                onChange={(event) => setFilterSupplierId(event.target.value)}
                className={inputClass}
              >
                <option value="">All suppliers</option>
                {filterSuppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-navy">
              From date
              <input type="date" value={filterFromDate} onChange={(event) => setFilterFromDate(event.target.value)} className={inputClass} />
            </label>
            <label className="text-sm font-semibold text-navy">
              To date
              <input type="date" value={filterToDate} onChange={(event) => setFilterToDate(event.target.value)} className={inputClass} />
            </label>
            <button
              type="button"
              onClick={() => {
                setFilterSupplierId("");
                setFilterFromDate("");
                setFilterToDate("");
              }}
              disabled={!hasFilters}
              className="h-[42px] rounded-xl border border-navy/15 text-sm font-bold text-navy disabled:opacity-50"
            >
              Clear filters
            </button>
          </div>
          <p className="mt-3 text-xs text-navy/55">
            Showing {filteredPurchases.length} of {purchases.length} posted purchases.
          </p>

          <div className="mt-4 overflow-x-auto">
            {filteredPurchases.length === 0 ? (
              <div className="ui-empty">
                <UiIcon name="invoice" />
                <span>
                  {purchases.length === 0
                    ? "No purchases yet. Post one under New purchase."
                    : "No purchases match these filters."}
                </span>
              </div>
            ) : (
              <table className="w-full min-w-[1150px] text-left text-sm">
                <thead>
                  <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                    <th className="px-3 py-2">Number</th>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Supplier</th>
                    <th className="px-3 py-2">Reference</th>
                    <th className="px-3 py-2">Currency</th>
                    <th className="px-3 py-2 text-right">Total</th>
                    <th className="px-3 py-2 text-right">Returned</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPurchases.map((row) => (
                    <tr key={row.id} className="border-b border-navy/5 last:border-0">
                      <td className="px-3 py-3 font-bold text-navy">{row.number}</td>
                      <td className="px-3 py-3 text-navy/70">{row.date}</td>
                      <td className="px-3 py-3 text-navy/70">{row.supplier}</td>
                      <td className="px-3 py-3 text-navy/70">{row.reference || "—"}</td>
                      <td className="px-3 py-3 text-navy/70">{row.currency}</td>
                      <td className="px-3 py-3 text-right text-navy/70">{formatMoney(row.totalMinor, row.currency)}</td>
                      <td className="px-3 py-3 text-right text-navy/70">{formatMoney(row.returnedMinor, row.currency)}</td>
                      <td className="px-3 py-3 text-right text-navy/70">{formatMoney(row.paidMinor, row.currency)}</td>
                      <td className="px-3 py-3 text-right font-bold text-navy">{formatMoney(row.balanceMinor, row.currency)}</td>
                      <td className="px-3 py-3">
                        <span className="rounded-full bg-navy/5 px-3 py-1 text-xs font-bold text-navy/60">
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-2">
                          <TableAction
                            label="Purchase PDF"
                            tip="Downloads a dedicated Purchase Invoice PDF with tax breakdown and balance."
                            icon="file"
                            onClick={() => void downloadPurchase(row)}
                          />
                          {canWrite && row.status !== "Fully returned" ? (
                            <TableAction
                              label="Return items"
                              tip="Posts a debit note linked to this purchase. Quantities are checked against items already returned and prices are copied from the original purchase."
                              icon="return"
                              tone="info"
                              disabled={busy}
                              onClick={() => void openReturn(row)}
                            />
                          ) : null}
                          {canWrite && row.balanceMinor > 0 ? (
                            <TableAction
                              label="Pay"
                              tip="Posts a payment against this purchase from Cash or Bank and updates the balance."
                              icon="payment"
                              tone="info"
                              onClick={() => openPay(row)}
                            />
                          ) : null}
                          <Link
                            href="/reports?report=ar-ap"
                            className="inline-flex items-center rounded-lg px-2 py-1.5 text-xs font-bold text-navy/70 hover:bg-navy/5"
                          >
                            AP aging
                          </Link>
                          {row.supplierId ? (
                            <Link
                              href={`/reports?report=ledger&partyId=${encodeURIComponent(row.supplierId)}`}
                              className="inline-flex items-center rounded-lg px-2 py-1.5 text-xs font-bold text-navy/70 hover:bg-navy/5"
                            >
                              Supplier ledger
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {quickAdd ? (
        <section className="glass-panel mt-6 rounded-2xl p-6">
          <h2 className="text-lg font-bold text-navy">Add supplier</h2>
          <form onSubmit={saveQuickAdd} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-navy">
              Supplier name
              <input
                value={quickAdd.name}
                onChange={(event) => setQuickAdd({ ...quickAdd, name: event.target.value })}
                className={inputClass}
                required
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              TIN
              <input
                value={quickAdd.tin}
                onChange={(event) => setQuickAdd({ ...quickAdd, tin: event.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              Phone
              <input
                value={quickAdd.phone}
                onChange={(event) => setQuickAdd({ ...quickAdd, phone: event.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              Email
              <input
                type="email"
                value={quickAdd.email}
                onChange={(event) => setQuickAdd({ ...quickAdd, email: event.target.value })}
                className={inputClass}
              />
            </label>
            <label className="text-sm font-semibold text-navy sm:col-span-2">
              Address
              <input
                value={quickAdd.address}
                onChange={(event) => setQuickAdd({ ...quickAdd, address: event.target.value })}
                className={inputClass}
              />
            </label>
            <div className="flex items-end gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={quickAddBusy}
                className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {quickAddBusy ? "Saving…" : "Save supplier"}
              </button>
              <button
                type="button"
                onClick={() => setQuickAdd(null)}
                className="rounded-xl border border-navy/15 px-5 py-2.5 text-sm font-bold text-navy"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {itemQuickAdd ? (
        <section className="glass-panel mt-6 rounded-2xl p-6">
          <h2 className="text-lg font-bold text-navy">Add item</h2>
          <form onSubmit={saveItemQuickAdd} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-navy">
              Item name
              <input
                value={itemQuickAdd.name}
                onChange={(event) => setItemQuickAdd({ ...itemQuickAdd, name: event.target.value })}
                className={inputClass}
                required
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              SKU
              <input
                value={itemQuickAdd.sku}
                onChange={(event) => setItemQuickAdd({ ...itemQuickAdd, sku: event.target.value })}
                className={inputClass}
                required
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              Unit
              <input
                value={itemQuickAdd.unit}
                onChange={(event) => setItemQuickAdd({ ...itemQuickAdd, unit: event.target.value })}
                className={inputClass}
                required
              />
            </label>
            <label className="text-sm font-semibold text-navy">
              Purchase price (GHS)
              <input
                type="number"
                min="0"
                step="0.01"
                value={itemQuickAdd.purchasePrice}
                onChange={(event) => setItemQuickAdd({ ...itemQuickAdd, purchasePrice: event.target.value })}
                className={inputClass}
                required
              />
            </label>
            <div className="flex items-end gap-2 sm:col-span-2">
              <button
                type="submit"
                disabled={quickAddBusy}
                className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {quickAddBusy ? "Saving…" : "Save item"}
              </button>
              <button
                type="button"
                onClick={() => setItemQuickAdd(null)}
                className="rounded-xl border border-navy/15 px-5 py-2.5 text-sm font-bold text-navy"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : null}
    </AppShell>
  );
}

export default function PurchasesPage() {
  return (
    <AuthGuard>
      <FeatureGuard feature="vouchers">
        <PurchasesContent />
      </FeatureGuard>
    </AuthGuard>
  );
}
