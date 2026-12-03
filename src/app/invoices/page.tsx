"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { PartyPicker } from "@/components/party-picker";
import { filterSmartSearch } from "@/lib/smart-search";
import { ItemPicker } from "@/components/item-picker";
import { InfoTooltip } from "@/components/info-tooltip";
import { PriceCalculator } from "@/components/price-calculator";
import { SignOutButton } from "@/components/sign-out-button";
import { TableAction } from "@/components/table-action";
import { UiIcon } from "@/components/ui/icon";
import { apiFetch, daysFromNowIso, todayIso } from "@/lib/api-client";
import { CURRENCIES } from "@/lib/constants";
import type { Currency, TaxCategory, TaxRate } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { normalizeCurrency } from "@/lib/exchange-rate";
import { computeInvoice } from "@/lib/invoice";
import { addDaysToIso, autofillFromParty } from "@/lib/party-autofill";
import type { InvoicePartyOption } from "@/lib/invoice-options";
import { formatMoney, moneyInput, parseMoney } from "@/lib/money";
import type { ReturnableLine } from "@/lib/returns";
import { resolveTaxRates } from "@/lib/tax";

type Row = Record<string, unknown> & { id: string };

interface LineDraft {
  itemId: string;
  sku?: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxCategory: TaxCategory;
}

interface ReturnState {
  id: string;
  number: string;
  date: string;
  narration: string;
  lines: ReturnableLine[];
  quantities: string[];
}

function emptyDraft() {
  return {
    partyId: "",
    date: todayIso(),
    dueDate: daysFromNowIso(14),
    currency: "GHS" as Currency,
    exchangeRate: "1",
    branch: "Main",
    billTo: "",
    shipTo: "",
    notes: "",
    brandName: "",
    brandAddress: "",
    brandTin: "",
    brandEmail: "",
    brandPhone: "",
    brandingCleared: false,
    priceIncludesTax: false,
    lines: [
      {
        itemId: "",
        sku: "",
        description: "",
        quantity: "1",
        unitPrice: "0",
        taxCategory: "standard" as TaxCategory,
      },
    ] as LineDraft[],
  };
}

const inputClass =
  "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

interface QuickAddState {
  kind: "customer" | "item";
  type: "customer" | "supplier" | "both";
  name: string;
  salePrice: string;
  lineIndex?: number;
  address: string;
  billingAddress: string;
  shippingAddress: string;
  tin: string;
  email: string;
  phone: string;
  currency: string;
  paymentTermsDays: string;
}

function emptyQuickAdd(
  kind: QuickAddState["kind"],
  lineIndex?: number,
  name = "",
): QuickAddState {
  return {
    kind,
    type: "customer",
    name,
    salePrice: "0",
    lineIndex,
    address: "",
    billingAddress: "",
    shippingAddress: "",
    tin: "",
    email: "",
    phone: "",
    currency: "GHS",
    paymentTermsDays: "0",
  };
}

function InvoicesContent() {
  const { user, can, isAdmin, role } = useAuth();
  const canWrite = can("invoicing");
  const canApproveWaybill = isAdmin || role === "admin" || role === "accountant";
  const [invoices, setInvoices] = useState<Row[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [parties, setParties] = useState<InvoicePartyOption[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [draft, setDraft] = useState<ReturnType<typeof emptyDraft> | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [quickAdd, setQuickAdd] = useState<QuickAddState | null>(null);
  const [quickAddBusy, setQuickAddBusy] = useState(false);
  const [quickAddError, setQuickAddError] = useState("");
  const [rateLoading, setRateLoading] = useState(false);
  const [rateInfo, setRateInfo] = useState("Base currency: 1 GHS = 1 GHS.");
  const rateRequest = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paymentMethods, setPaymentMethods] = useState<Record<string, "cash" | "bank">>({});
  const filteredInvoices = invoiceSearch.trim() ? filterSmartSearch(invoices, invoiceSearch, (inv) => [inv.number, inv.date, inv.customerName, inv.status, inv.currency].join(" ")) : invoices;
  const [returnState, setReturnState] = useState<ReturnState | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const [invoiceData, options] = await Promise.all([
        apiFetch<{ items: Row[] }>(token, "/api/invoices"),
        apiFetch<{ parties: InvoicePartyOption[]; items: Row[]; taxRates: TaxRate[] }>(
          token,
          "/api/invoices/options",
        ),
      ]);
      setInvoices(invoiceData.items);
      setParties(options.parties);
      setItems(options.items);
      setTaxRates(options.taxRates);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const preview = useMemo(() => {
    if (!draft || draft.lines.length === 0) {
      return null;
    }
    try {
      return computeInvoice(
        draft.lines.map((line) => ({
          itemId: line.itemId || undefined,
          description: line.description || "Item",
          quantity: Number(line.quantity),
          unitPriceMinor: parseMoney(line.unitPrice),
          taxCategory: line.taxCategory,
          priceIncludesTax: draft.priceIncludesTax,
        })),
        resolveTaxRates(taxRates, draft.date),
      );
    } catch {
      return null;
    }
  }, [draft, taxRates]);

  const selectedParty = useMemo(
    () => parties.find((party) => party.id === draft?.partyId),
    [parties, draft?.partyId],
  );

  function setLine(index: number, patch: Partial<LineDraft>) {
    setDraft((current) => {
      if (!current) {
        return current;
      }
      const lines = [...current.lines];
      lines[index] = { ...lines[index], ...patch };
      return { ...current, lines };
    });
  }

  function chooseItem(index: number, id: string) {
    const item = items.find((entry) => entry.id === id);
    setLine(index, {
      itemId: id,
      sku: item ? String(item.sku ?? "") : "",
      description: item ? String(item.name ?? "") : "",
      unitPrice: item ? moneyInput(Number(item.salePriceMinor ?? 0)) : "0",
      taxCategory: item
        ? ((item.taxCategory as TaxCategory) ?? "standard")
        : "standard",
    });
  }

  function selectParty(party: InvoicePartyOption) {
    setCustomerQuery(party.name);
    const partyCurrency = normalizeCurrency(party.currency);
    const currentRate = Number(draft?.exchangeRate ?? 0);
    const keepRate = Boolean(
      partyCurrency &&
        partyCurrency === draft?.currency &&
        Number.isFinite(currentRate) &&
        currentRate > 0,
    );
    setDraft((current) => {
      if (!current) {
        return current;
      }
      const fill = autofillFromParty(party, current.date);
      return {
        ...current,
        ...fill,
        currency: fill.currency ?? current.currency,
        exchangeRate: fill.currency
          ? fill.currency === "GHS"
            ? "1"
            : keepRate
              ? current.exchangeRate
              : ""
          : current.exchangeRate,
        dueDate: fill.dueDate ?? current.dueDate,
        brandingCleared: false,
      };
    });
    if (partyCurrency && partyCurrency !== "GHS" && !keepRate) {
      void loadExchangeRate(partyCurrency);
    }
    setNotice(`${party.name} details attached.`);
  }

  function changeInvoiceDate(date: string) {
    setDraft((current) => {
      if (!current) {
        return current;
      }
      const party = parties.find((entry) => entry.id === current.partyId);
      const terms = party?.paymentTermsDays ?? 0;
      return {
        ...current,
        date,
        dueDate: terms > 0 ? addDaysToIso(date, Math.floor(terms)) : current.dueDate,
      };
    });
  }

  async function loadExchangeRate(currency: Currency) {
    if (!user || currency === "GHS") {
      return;
    }
    const request = ++rateRequest.current;
    setRateLoading(true);
    setRateInfo("Fetching live global rate…");
    try {
      const token = await user.getIdToken();
      const rate = await apiFetch<{
        rate: number;
        providerRate: number;
        source: string;
        updatedAt: string;
      }>(token, `/api/exchange-rate?currency=${currency}`);
      if (request !== rateRequest.current) {
        return;
      }
      setDraft((current) =>
        current && current.currency === currency && !current.exchangeRate
          ? { ...current, exchangeRate: String(Number(rate.rate.toFixed(8))) }
          : current,
      );
      setRateInfo(
        `1 ${currency} = ${rate.providerRate} GHS · using 1 GHS = ${rate.rate.toFixed(8)} ${currency} · ${rate.source} · ${rate.updatedAt}`,
      );
    } catch (rateError) {
      if (request === rateRequest.current) {
        setRateInfo(getErrorMessage(rateError));
      }
    } finally {
      if (request === rateRequest.current) {
        setRateLoading(false);
      }
    }
  }

  function changeCurrency(currency: Currency) {
    rateRequest.current += 1;
    setRateLoading(false);
    setDraft((current) =>
      current
        ? {
            ...current,
            currency,
            exchangeRate: currency === "GHS" ? "1" : "",
          }
        : current,
    );
    if (currency === "GHS") {
      setRateInfo("Base currency: 1 GHS = 1 GHS.");
    } else {
      setRateInfo("");
      void loadExchangeRate(currency);
    }
  }

  function openQuickAdd(state: QuickAddState) {
    setQuickAddError("");
    setQuickAdd(state);
  }

  async function saveQuickAdd() {
    if (!user || !quickAdd || !quickAdd.name.trim()) {
      return;
    }
    setQuickAddBusy(true);
    setQuickAddError("");
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{
        id: string;
        created: boolean;
        party: InvoicePartyOption | null;
      }>(
        token,
        "/api/invoices/quick-add",
        {
          method: "POST",
          body: JSON.stringify(
            quickAdd.kind === "customer"
              ? {
                  kind: "customer",
                  type: quickAdd.type,
                  name: quickAdd.name,
                  address: quickAdd.address,
                  billingAddress: quickAdd.billingAddress,
                  shippingAddress: quickAdd.shippingAddress,
                  tin: quickAdd.tin,
                  email: quickAdd.email,
                  phone: quickAdd.phone,
                  currency: quickAdd.currency,
                  paymentTermsDays: quickAdd.paymentTermsDays,
                }
              : {
                  kind: "item",
                  name: quickAdd.name,
                  salePriceMinor: quickAdd.salePrice || "0",
                },
          ),
        },
      );
      const name = quickAdd.name.trim();
      const salePriceMinor = quickAdd.kind === "item" ? parseMoney(quickAdd.salePrice || "0") : 0;
      if (quickAdd.kind === "customer") {
        const party: InvoicePartyOption = result.party ?? { id: result.id, name };
        if (String(party.type ?? quickAdd.type).toLowerCase() === "supplier") {
          setQuickAddError(
            "This party is supplier-only and cannot be used as an invoice customer. Choose Customer or Both.",
          );
          setNotice(
            `${result.created ? "Added" : "Found"} ${name} as a supplier.`,
          );
          return;
        }
        setParties((current) => [
          ...current.filter((entry) => entry.id !== party.id),
          party,
        ]);
        selectParty(party);
      } else {
        setItems((current) => [
          ...current,
          { id: result.id, name, salePriceMinor, taxCategory: "standard" },
        ]);
        if (quickAdd.lineIndex !== undefined) {
          setLine(quickAdd.lineIndex, {
            itemId: result.id,
            description: name,
            unitPrice: moneyInput(salePriceMinor),
            taxCategory: "standard",
          });
        }
      }
      setNotice(
        `${result.created ? "Added" : "Reused"} ${name}. ${quickAdd.kind === "customer" ? "Customer" : "Item"} selected.`,
      );
      setQuickAdd(null);
    } catch (quickAddError) {
      const message = getErrorMessage(quickAddError);
      setQuickAddError(message);
      setError(message);
    } finally {
      setQuickAddBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !user) {
      return;
    }
    if (
      selectedParty &&
      customerQuery.trim().toLowerCase() !== selectedParty.name.trim().toLowerCase()
    ) {
      setError("Choose a customer from the list, or clear the selection.");
      return;
    }
    if (draft.currency !== "GHS") {
      const rate = Number(draft.exchangeRate);
      if (!Number.isFinite(rate) || rate <= 0) {
        setError("Enter the current exchange rate before creating the invoice.");
        return;
      }
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const clientBranding = draft.brandName
        ? {
            name: draft.brandName,
            address: draft.brandAddress,
            tin: draft.brandTin,
            email: draft.brandEmail,
            phone: draft.brandPhone,
          }
        : draft.brandingCleared
          ? null
          : undefined;
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string }>(token, "/api/invoices", {
        method: "POST",
        body: JSON.stringify({
          partyId: draft.partyId,
          date: draft.date,
          dueDate: draft.dueDate,
          currency: draft.currency,
          exchangeRate: draft.currency === "GHS" ? 1 : Number(draft.exchangeRate),
          branch: draft.branch,
          billTo: draft.billTo,
          shipTo: draft.shipTo,
          notes: draft.notes,
          priceIncludesTax: draft.priceIncludesTax,
          clientBranding,
          lines: draft.lines.map((line) => ({
            itemId: line.itemId || undefined,
            sku: line.sku || undefined,
            description: line.description,
            quantity: Number(line.quantity),
            unitPriceMinor: parseMoney(line.unitPrice),
            taxCategory: line.taxCategory,
          })),
        }),
      });
      setNotice(`Invoice ${result.number} created.`);
      setDraft(null);
      setCustomerQuery("");
      await load();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  function saveDocument(blob: Blob, filename: string) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }

  async function downloadDocument(url: string, filename: string) {
    if (!user) {
      return;
    }
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Download failed (${response.status}).`);
      }
      saveDocument(await response.blob(), filename);
    } catch (downloadError) {
      setError(getErrorMessage(downloadError));
    }
  }

  async function downloadPdf(id: string, number: string) {
    await downloadDocument(`/api/invoices/${id}/pdf`, `${number}.pdf`);
  }

  async function generateWaybill(id: string) {
    if (!user) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/invoices/${id}/waybill`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `Waybill failed (${response.status}).`);
      }
      const waybillNumber = decodeURIComponent(
        response.headers.get("x-waybill-number") ?? "waybill",
      );
      saveDocument(await response.blob(), `${waybillNumber}.pdf`);
      setNotice(`Waybill ${waybillNumber} is ready.`);
      await load();
    } catch (waybillError) {
      setError(getErrorMessage(waybillError));
    } finally {
      setBusy(false);
    }
  }

  async function recordFullPayment(
    id: string,
    number: string,
    method: "cash" | "bank",
  ) {
    if (!user) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ amountPaidMinor: number; voucherId?: string }>(
        token,
        `/api/invoices/${id}/pay-full`,
        { method: "POST", body: JSON.stringify({ method }) },
      );
      setNotice(
        result.voucherId
          ? `Invoice ${number} marked fully paid. Receipt voucher posted.`
          : `Invoice ${number} marked fully paid.`,
      );
      await load();
      return result;
    } catch (paymentError) {
      setError(getErrorMessage(paymentError));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function voidInvoice(id: string, number: string) {
    if (
      !user ||
      !window.confirm(
        `Void invoice ${number}? This cancels it and cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      await apiFetch(token, `/api/invoices/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "void" }),
      });
      setNotice(`Invoice ${number} voided.`);
      await load();
    } catch (voidError) {
      setError(getErrorMessage(voidError));
    } finally {
      setBusy(false);
    }
  }

  async function openReturn(invoice: Row) {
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
      }>(token, `/api/invoices/${invoice.id}/return`);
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
      const result = await apiFetch<{
        number: string;
        returnedMinor: number;
        creditedMinor: number;
      }>(token, `/api/invoices/${returnState.id}/return`, {
        method: "POST",
        body: JSON.stringify({
          date: returnState.date,
          narration: returnState.narration,
          lines,
        }),
      });
      setNotice(
        `Credit note ${result.number} posted. Customer balance reduced by ${formatMoney(result.returnedMinor)}; stock returned to Main.`,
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
      title="Invoices"
      subtitle="Client-branded invoices with separate VAT, NHIL and GETFund lines."
      actions={<SignOutButton />}
    >
      {error ? (
        <p role="alert" className="mb-5 rounded-xl bg-error/10 p-4 text-sm text-error">{error}</p>
      ) : null}
      {notice ? (
        <p role="status" className="mb-5 rounded-xl bg-brand/15 p-4 text-sm font-semibold text-brand">{notice}</p>
      ) : null}

      {canWrite ? (
        <section className="glass-panel rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-navy">New invoice</h2>
            {!draft ? (
              <button type="button" onClick={() => { rateRequest.current += 1; setRateLoading(false); setRateInfo("Base currency: 1 GHS = 1 GHS."); setDraft(emptyDraft()); setCustomerQuery(""); setError(""); setNotice(""); }} className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white">
                Start invoice
              </button>
            ) : null}
          </div>

          {draft ? (
            <form onSubmit={submit} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                <PartyPicker
                  label="Customer"
                  value={customerQuery}
                  parties={parties}
                  onSelect={selectParty}
                  onTextChange={setCustomerQuery}
                  onClear={() => {
                    setCustomerQuery("");
                    setDraft((current) =>
                      current ? { ...current, partyId: "" } : current,
                    );
                  }}
                  clearLabel="Clear customer"
                  onQuickAdd={isAdmin ? (name) => openQuickAdd(emptyQuickAdd("customer", undefined, name)) : undefined}
                  required
                />
                <label className="text-sm font-semibold text-navy">
                  Invoice date
                  <input type="date" value={draft.date} onChange={(event) => changeInvoiceDate(event.target.value)} className={inputClass} required />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Due date
                  <input type="date" value={draft.dueDate} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} className={inputClass} required />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Currency
                  <select value={draft.currency} onChange={(event) => changeCurrency(event.target.value as Currency)} className={inputClass}>
                    {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                  </select>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-4">
                <label className="text-sm font-semibold text-navy">
                  Branch
                  <input value={draft.branch} onChange={(event) => setDraft({ ...draft, branch: event.target.value })} className={inputClass} />
                </label>
                <div>
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-sm font-semibold text-navy">
                      Exchange rate ({draft.currency} per 1 GHS)
                      <input
                        type="number"
                        min={draft.currency === "GHS" ? "1" : "0.00000001"}
                        step="0.00000001"
                        value={draft.exchangeRate}
                        disabled={draft.currency === "GHS"}
                        onChange={(event) => {
                          setDraft({ ...draft, exchangeRate: event.target.value });
                          setRateInfo("Manual rate. Refresh to use the live global rate.");
                        }}
                        className={`${inputClass} disabled:cursor-not-allowed disabled:bg-navy/5`}
                      />
                    </label>
                    {draft.currency !== "GHS" ? (
                      <button
                        type="button"
                        onClick={() => void loadExchangeRate(draft.currency)}
                        disabled={rateLoading}
                        className="shrink-0 rounded-xl border border-brand/25 px-3 py-2.5 text-xs font-bold text-brand disabled:opacity-60"
                      >
                        {rateLoading ? "Fetching…" : "Live rate"}
                      </button>
                    ) : null}
                  </div>
                  <p aria-live="polite" className="mt-1 text-xs text-navy/55">{rateInfo}</p>
                </div>
                <label className="text-sm font-semibold text-navy">
                  <span className="inline-flex items-center gap-1">
                    Price mode
                    <InfoTooltip text="Tax exclusive adds VAT/NHIL/GETFund on top. Tax inclusive means the unit price already includes those taxes and they will be backed out." label="Price mode explanation" />
                  </span>
                  <select
                    value={draft.priceIncludesTax ? "inclusive" : "exclusive"}
                    onChange={(event) =>
                      setDraft({ ...draft, priceIncludesTax: event.target.value === "inclusive" })
                    }
                    className={inputClass}
                  >
                    <option value="exclusive">Tax exclusive</option>
                    <option value="inclusive">Tax inclusive</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-navy">
                  Bill to
                  <input value={draft.billTo} onChange={(event) => setDraft({ ...draft, billTo: event.target.value })} className={inputClass} />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Ship to
                  <input value={draft.shipTo} onChange={(event) => setDraft({ ...draft, shipTo: event.target.value })} className={inputClass} />
                </label>
              </div>

              {selectedParty ? (
                <p className="rounded-xl bg-navy/5 px-4 py-2 text-xs text-navy/60">
                  <strong className="text-navy">Attached:</strong>{" "}
                  {[
                    selectedParty.name,
                    selectedParty.billingAddress || selectedParty.address,
                    selectedParty.tin ? `TIN ${selectedParty.tin}` : "",
                    selectedParty.email,
                    selectedParty.phone,
                    selectedParty.currency,
                    selectedParty.paymentTermsDays
                      ? `${selectedParty.paymentTermsDays}-day terms`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}

              {quickAdd ? (
                <section
                  className="rounded-xl border border-brand/25 bg-brand/5 p-4"
                  aria-label={`New ${quickAdd.kind}`}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !(event.target instanceof HTMLSelectElement)
                    ) {
                      event.preventDefault();
                      void saveQuickAdd();
                    }
                  }}
                >
                  <div className="flex flex-wrap items-end gap-3">
                    <label className="min-w-[220px] flex-1 text-sm font-semibold text-navy">
                      New {quickAdd.kind} name
                      <input
                        autoFocus
                        value={quickAdd.name}
                        onChange={(event) => setQuickAdd({ ...quickAdd, name: event.target.value })}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void saveQuickAdd();
                          }
                        }}
                        className={inputClass}
                        placeholder={quickAdd.kind === "customer" ? "e.g. Ama Serwaa" : "e.g. A4 tissues"}
                      />
                    </label>
                    {quickAdd.kind === "customer" ? (
                      <label className="w-40 text-sm font-semibold text-navy">
                        Type
                        <select
                          aria-label="Party type"
                          value={quickAdd.type}
                          onChange={(event) =>
                            setQuickAdd({
                              ...quickAdd,
                              type: event.target.value as QuickAddState["type"],
                            })
                          }
                          className={inputClass}
                        >
                          <option value="customer">Customer</option>
                          <option value="supplier">Supplier</option>
                          <option value="both">Both</option>
                        </select>
                      </label>
                    ) : null}
                    {quickAdd.kind === "item" ? (
                      <label className="w-36 text-sm font-semibold text-navy">
                        Sale price (optional)
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={quickAdd.salePrice}
                          onChange={(event) => setQuickAdd({ ...quickAdd, salePrice: event.target.value })}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void saveQuickAdd();
                            }
                          }}
                          className={inputClass}
                        />
                      </label>
                    ) : null}
                    <button type="button" onClick={() => void saveQuickAdd()} disabled={quickAddBusy || !quickAdd.name.trim()} className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                      {quickAddBusy ? "Saving…" : "Save and use"}
                    </button>
                    <button type="button" onClick={() => setQuickAdd(null)} className="rounded-xl border border-navy/15 px-4 py-2.5 text-sm font-bold text-navy">Cancel</button>
                  </div>
                  {quickAddError ? (
                    <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">
                      {quickAddError}
                    </p>
                  ) : null}
                  {quickAdd.kind === "customer" ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="text-sm font-semibold text-navy">
                        Billing address
                        <input value={quickAdd.billingAddress} onChange={(event) => setQuickAdd({ ...quickAdd, billingAddress: event.target.value })} className={inputClass} />
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        Shipping address
                        <input value={quickAdd.shippingAddress} onChange={(event) => setQuickAdd({ ...quickAdd, shippingAddress: event.target.value })} className={inputClass} />
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        TIN
                        <input value={quickAdd.tin} onChange={(event) => setQuickAdd({ ...quickAdd, tin: event.target.value })} className={inputClass} />
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        Email
                        <input type="email" value={quickAdd.email} onChange={(event) => setQuickAdd({ ...quickAdd, email: event.target.value })} className={inputClass} />
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        Phone
                        <input value={quickAdd.phone} onChange={(event) => setQuickAdd({ ...quickAdd, phone: event.target.value })} className={inputClass} />
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        Currency
                        <select value={quickAdd.currency} onChange={(event) => setQuickAdd({ ...quickAdd, currency: event.target.value })} className={inputClass}>
                          {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                        </select>
                      </label>
                      <label className="text-sm font-semibold text-navy">
                        Payment terms (days)
                        <input type="number" min="0" max="365" value={quickAdd.paymentTermsDays} onChange={(event) => setQuickAdd({ ...quickAdd, paymentTermsDays: event.target.value })} className={inputClass} />
                      </label>
                    </div>
                  ) : null}
                  <p className="mt-2 text-xs text-navy/50">
                    {quickAdd.kind === "customer"
                      ? "Saved with the chosen type. Customer and Both can be invoiced; Supplier-only is saved but cannot be selected here. Existing names (ignoring case) are reused without overwriting saved details."
                      : "Saved with safe defaults. Change details later in Masters if needed."}
                  </p>
                </section>
              ) : null}

              <details className="rounded-xl border border-navy/10 p-4">
                <summary className="cursor-pointer text-sm font-bold text-navy">Client branding (optional)</summary>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((current) =>
                        current
                          ? {
                              ...current,
                              brandName: "",
                              brandAddress: "",
                              brandTin: "",
                              brandEmail: "",
                              brandPhone: "",
                              brandingCleared: true,
                            }
                          : current,
                      )
                    }
                    className="rounded-lg border border-navy/15 px-3 py-1.5 text-xs font-bold text-navy"
                  >
                    Clear branding
                  </button>
                </div>
                <div className="mt-2 grid gap-4 sm:grid-cols-3">
                  <PartyPicker
                    label="Client name"
                    value={draft.brandName}
                    parties={parties}
                    onSelect={selectParty}
                    onTextChange={(value) => setDraft({ ...draft, brandName: value })}
                    onQuickAdd={isAdmin ? (name) => openQuickAdd(emptyQuickAdd("customer", undefined, name)) : undefined}
                  />
                  {([
                    ["brandAddress", "Client address"],
                    ["brandTin", "Client TIN"],
                    ["brandEmail", "Client email"],
                    ["brandPhone", "Client phone"],
                  ] as const).map(([key, label]) => (
                    <label key={key} className="text-sm font-semibold text-navy">
                      {label}
                      <input value={draft[key]} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} className={inputClass} />
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs text-navy/55">Selecting a customer here also sets the invoice customer. Leave blank to use the client party record, or clear branding to save no client branding. QUIKPACK is only shown as “Powered by quikpack”.</p>
              </details>

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-navy/55">Invoice lines</p>
                    <p className="text-xs text-navy/45">{draft.lines.length} line{draft.lines.length === 1 ? "" : "s"} · totals update as you type</p>
                  </div>
                  <button type="button" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { itemId: "", sku: "", description: "", quantity: "1", unitPrice: "0", taxCategory: "standard" }] })} className="rounded-lg border border-brand/25 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/10">
                    + Add line
                  </button>
                </div>
                <div className="sticky top-0 z-10 hidden rounded-lg bg-surface/95 py-2 text-xs font-bold uppercase tracking-wide text-navy/50 backdrop-blur sm:grid sm:grid-cols-[32px_minmax(0,1fr)_80px_110px_120px_110px_32px] sm:gap-3">
                  <span>#</span><span>Item / description</span><span>Qty</span><span>Unit price</span><span>Tax</span><span>Line total</span><span />
                </div>
                <ol className="space-y-2">
                  {draft.lines.map((line, index) => {
                    const calculated = preview?.lines[index];
                    const lineTaxMinor = calculated
                      ? calculated.vatMinor + calculated.nhilMinor + calculated.getfundMinor
                      : 0;
                    return (
                      <li key={index} className="rounded-xl border border-navy/10 bg-white/70 p-3 transition-colors hover:border-brand/30 focus-within:border-brand/50">
                        <div className="grid gap-3 sm:grid-cols-[32px_minmax(0,1fr)_80px_110px_120px_110px_32px] sm:items-start">
                          <span className="hidden pt-3 text-xs font-bold text-navy/40 sm:block">{String(index + 1).padStart(2, "0")}</span>
                          <div className="min-w-0">
                            <ItemPicker
                              label="Item"
                              value={line.itemId}
                              items={items.map((item) => ({ id: String(item.id), name: String(item.name ?? item.id) }))}
                              onSelect={(item) => chooseItem(index, item.id)}
                              onTextChange={(value) => {
                                const chosen = items.map((i) => ({ id: String(i.id), name: String(i.name ?? i.id) })).find((i) => i.name === value);
                                const chosenId = chosen?.id;
if (chosenId) chooseItem(index, chosenId as string);
                              }}
                              className={inputClass}
                              aria-label={`Item line ${index + 1}`} />
                            <input value={line.description} onChange={(event) => setLine(index, { description: event.target.value, itemId: "", sku: "" })} className={inputClass} placeholder="Description" aria-label={`Description line ${index + 1}`} />
                          </div>
                          <label className="text-xs font-semibold text-navy/55">
                            <span className="sm:hidden">Quantity</span>
                            <input type="number" min="0.01" step="0.01" value={line.quantity} onChange={(event) => setLine(index, { quantity: event.target.value })} className={inputClass} aria-label={`Quantity line ${index + 1}`} />
                          </label>
                          <div className="text-xs font-semibold text-navy/55">
                            <span className="sm:hidden">Unit price</span>
                            <div className="relative">
                              <input type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => setLine(index, { unitPrice: event.target.value })} className={`${inputClass} pr-8`} aria-label={`Unit price line ${index + 1}`} />
                              <PriceCalculator
                                value={line.unitPrice}
                                quantity={line.quantity}
                                onApply={(value) => setLine(index, { unitPrice: value })}
                                label={`unit price line ${index + 1}`}
                              />
                            </div>
                          </div>
                          <label className="text-xs font-semibold text-navy/55">
                            <span className="sm:hidden">Tax</span>
                            <select value={line.taxCategory} onChange={(event) => setLine(index, { taxCategory: event.target.value as TaxCategory })} className={inputClass} aria-label={`Tax line ${index + 1}`}>
                              <option value="standard">Standard</option>
                              <option value="zeroRated">Zero-rated</option>
                              <option value="exempt">Exempt</option>
                            </select>
                          </label>
                          <div className="rounded-xl bg-navy/5 px-3 py-2 text-right text-sm">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-navy/45 sm:hidden">{draft.priceIncludesTax ? "Line total (incl. tax)" : "Line total"}</span>
                            <strong className="block text-navy">{calculated ? formatMoney(calculated.lineTotalMinor, draft.currency) : "—"}</strong>
                            <span className="block text-[10px] text-navy/45">Tax {calculated ? formatMoney(lineTaxMinor, draft.currency) : "—"}</span>
                          </div>
                          <button type="button" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })} className="mt-1 rounded-xl px-2 text-error" aria-label={`Remove line ${index + 1}`}>×</button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {preview ? (
                <div className="rounded-xl bg-navy/5 p-4 text-sm">
                  {draft.priceIncludesTax ? (
                    <p className="mb-2 text-xs font-semibold text-brand">
                      Prices include VAT, NHIL and GETFund. Tax is backed out of each line.
                    </p>
                  ) : null}
                  <p>{draft.priceIncludesTax ? "Subtotal (excl. tax)" : "Subtotal"}: {formatMoney(preview.subtotalMinor, draft.currency)}</p>
                  <p>VAT: {formatMoney(preview.vatMinor, draft.currency)} · NHIL: {formatMoney(preview.nhilMinor, draft.currency)} · GETFund: {formatMoney(preview.getfundMinor, draft.currency)}</p>
                  <p className="mt-1 font-black text-navy">Total: {formatMoney(preview.totalMinor, draft.currency)}</p>
                </div>
              ) : null}

              <label className="block text-sm font-semibold text-navy">
                Notes
                <textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} rows={2} className={inputClass} />
              </label>

              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => { rateRequest.current += 1; setRateLoading(false); setRateInfo("Base currency: 1 GHS = 1 GHS."); setDraft(null); }} className="rounded-xl border border-navy/15 px-5 py-2.5 text-sm font-bold text-navy">Cancel</button>
                <button type="submit" disabled={busy || !draft.partyId || !preview} className="brand-gradient rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                  {busy ? "Creating…" : "Create invoice"}
                </button>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Invoices</h2>
        {returnState ? (
          <form onSubmit={submitReturn} className="mt-5 rounded-xl border border-info/30 bg-info/5 p-4">
            <p className="text-sm font-bold text-navy">
              Return items from {returnState.number} · prices locked from the invoice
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
                    <th className="px-2 py-2 text-right">Credit value</th>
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
                          {formatMoney(line.unitPriceMinor, "GHS")}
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
                          {formatMoney(
                            Math.round((line.totalMinor * quantity) / (line.quantity || 1)),
                            "GHS",
                          )}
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
                disabled={busy || !canWrite || !canApproveWaybill}
                className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
              >
                {busy ? "Posting…" : "Post credit note"}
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
        <div className="mt-4 mb-3">
          <input
            value={invoiceSearch}
            onChange={(event) => setInvoiceSearch(event.target.value)}
            placeholder="Search invoice number, customer, date, or status…"
            className="ui-input w-full rounded-xl px-3 py-2.5 text-sm"
          />
        </div>
        <div className="mt-4 overflow-x-auto">
          {invoices.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="invoice" />
              <span>No invoices yet. Create your first invoice above.</span>
            </div>
          ) : (
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Number</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Currency</th>
                  <th className="px-3 py-2">Total</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((invoice) => {
                  const creditedMinor = Number(invoice.creditedMinor ?? 0);
                  const outstandingMinor = Math.max(
                    0,
                    Number(invoice.totalMinor ?? 0) -
                      creditedMinor -
                      Number(invoice.amountPaidMinor ?? 0),
                  );
                  return (
                  <tr key={invoice.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-3 py-3 font-bold text-navy">
                      <Link href={`/invoices/${invoice.id}`} className="hover:underline">{String(invoice.number ?? "")}</Link>
                    </td>
                    <td className="px-3 py-3 text-navy/70">{String(invoice.date ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">
                      {String(parties.find((party) => party.id === invoice.partyId)?.name ?? invoice.partyId ?? "")}
                    </td>
                    <td className="px-3 py-3 text-navy/70">{String(invoice.currency ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{formatMoney(Number(invoice.totalMinor ?? 0), invoice.currency as Currency)}</td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-navy/5 px-3 py-1 text-xs font-bold text-navy/60">{String(invoice.status ?? "")}</span>
                      {invoice.waybillNumber ? (
                        <span className="mt-1 block text-[11px] font-semibold text-info">{String(invoice.waybillNumber)}</span>
                      ) : null}
                      {creditedMinor > 0 ? (
                        <span className="mt-1 block text-[11px] font-semibold text-navy/60">
                          Credit note {formatMoney(creditedMinor, invoice.currency as Currency)} · outstanding {formatMoney(outstandingMinor, invoice.currency as Currency)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-start gap-2">
                        <TableAction
                          label="Download PDF"
                          tip="Downloads the invoice as a PDF with the official company logo and legal details."
                          icon="download"
                          onClick={() => downloadPdf(invoice.id, String(invoice.number))}
                        />
                        {canWrite && invoice.status !== "void" ? (
                          <TableAction
                            label={invoice.waybillNumber ? "Waybill PDF" : "Waybill"}
                            tip={
                              !canApproveWaybill
                                ? "An admin or accountant must approve and unlock the waybill first."
                                : invoice.waybillNumber
                                  ? "Downloads the same waybill again. The waybill number never changes."
                                  : "Posts the invoice as sent, records approval, and downloads the waybill PDF."
                            }
                            icon="waybill"
                            tone="info"
                            disabled={busy || !canApproveWaybill}
                            onClick={() => generateWaybill(invoice.id)}
                          />
                        ) : null}
                        {canWrite && canApproveWaybill && invoice.ledgerPosted === true && invoice.status !== "void" ? (
                          <TableAction
                            label="Credit note"
                            tip="Posts a credit note linked to this invoice. Quantities are checked against items already returned and prices are copied from the original invoice."
                            icon="return"
                            tone="info"
                            disabled={busy}
                            onClick={() => openReturn(invoice)}
                          />
                        ) : null}
                        {canWrite && invoice.status !== "paid" && invoice.status !== "void" && outstandingMinor > 0 ? (
                          <>
                            <select
                              value={paymentMethods[invoice.id] ?? "cash"}
                              onChange={(event) =>
                                setPaymentMethods((current) => ({
                                  ...current,
                                  [invoice.id]: event.target.value as "cash" | "bank",
                                }))
                              }
                              className="ui-input rounded-xl px-2 py-2 text-xs"
                              aria-label={`Payment method for ${invoice.number}`}
                            >
                              <option value="cash">Cash</option>
                              <option value="bank">Bank</option>
                            </select>
                            <TableAction
                              label="Record full payment"
                              tip="Marks the invoice fully paid and posts a receipt voucher to the Cash or Bank and Accounts receivable ledgers."
                              icon="payment"
                              onClick={() =>
                                recordFullPayment(
                                  invoice.id,
                                  String(invoice.number),
                                  paymentMethods[invoice.id] ?? "cash",
                                )
                              }
                              disabled={busy}
                            />
                          </>
                        ) : null}
                        {canWrite && invoice.status !== "paid" && invoice.status !== "void" ? (
                          <TableAction
                            label="Void invoice"
                            tip="Cancels this invoice. It will ask for confirmation and cannot be undone."
                            icon="void"
                            tone="error"
                            onClick={() => voidInvoice(invoice.id, String(invoice.number))}
                            disabled={busy}
                          />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </AppShell>
  );
}

export default function InvoicesPage() {
  return (
    <AuthGuard>
      <FeatureGuard feature="invoicing">
        <InvoicesContent />
      </FeatureGuard>
    </AuthGuard>
  );
}
