"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { useAuth } from "@/components/auth-provider";
import { FeatureGuard } from "@/components/feature-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { TableAction } from "@/components/table-action";
import { UiIcon } from "@/components/ui/icon";
import { apiFetch, todayIso } from "@/lib/api-client";
import { CURRENCIES } from "@/lib/constants";
import type { Currency, VoucherType } from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import { formatMoney, moneyInput, parseMoney } from "@/lib/money";
import type { InventoryItemOption } from "@/lib/inventory-options";
import { filterSmartSearch } from "@/lib/smart-search";
import { HighlightedText } from "@/components/highlighted-text";
import type { VoucherAccountOption, VoucherPartyOption } from "@/lib/voucher-options";

const TYPE_LABELS: Record<VoucherType, string> = {
  payment: "Payment",
  receipt: "Receipt",
  contra: "Contra",
  journal: "Journal",
  sales: "Sales (items out)",
  purchase: "Purchase (items in)",
  expense: "Expense",
  creditNote: "Credit note",
  debitNote: "Debit note",
};

const TYPES: VoucherType[] = [
  "payment",
  "receipt",
  "contra",
  "journal",
  "sales",
  "purchase",
  "expense",
  "creditNote",
  "debitNote",
];

interface LineDraft {
  accountId: string;
  debit: string;
  credit: string;
  description: string;
}

interface ItemLineDraft {
  itemId: string;
  location: string;
  quantity: string;
  unitCost: string;
  description: string;
}

interface Draft {
  type: VoucherType;
  date: string;
  partyId: string;
  branch: string;
  narration: string;
  currency: Currency;
  exchangeRate: string;
  lines: LineDraft[];
  itemLines: ItemLineDraft[];
  vat: string;
  nhil: string;
  getfund: string;
  attachmentUrl: string;
}

function emptyDraft(): Draft {
  return {
    type: "journal",
    date: todayIso(),
    partyId: "",
    branch: "Main",
    narration: "",
    currency: "GHS",
    exchangeRate: "1",
    lines: [
      { accountId: "", debit: "", credit: "", description: "" },
      { accountId: "", debit: "", credit: "", description: "" },
    ],
    itemLines: [],
    vat: "0",
    nhil: "0",
    getfund: "0",
    attachmentUrl: "",
  };
}

const inputClass =
  "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

function VouchersContent() {
  const { user, can } = useAuth();
  const canWrite = can("vouchers");
  const [vouchers, setVouchers] = useState<Array<Record<string, unknown> & { id: string }>>([]);
  const [voucherSearch, setVoucherSearch] = useState("");
  const [voucherFromDate, setVoucherFromDate] = useState("");
  const [voucherToDate, setVoucherToDate] = useState("");
  const [accounts, setAccounts] = useState<VoucherAccountOption[]>([]);
  const [parties, setParties] = useState<VoucherPartyOption[]>([]);
  const [items, setItems] = useState<InventoryItemOption[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [rateLoading, setRateLoading] = useState(false);
  const [rateInfo, setRateInfo] = useState("Base currency: 1 GHS = 1 GHS.");
  const filteredVouchers = (voucherSearch.trim() || voucherFromDate || voucherToDate) ? vouchers.filter((v) => {
    const searchMatch = !voucherSearch.trim() || filterSmartSearch([v], voucherSearch, (x) => [x.number, x.date, x.type, x.narration, x.status].join(" ")).length > 0;
    const dateMatch = (!voucherFromDate || String(v.date ?? "") >= voucherFromDate) && (!voucherToDate || String(v.date ?? "") <= voucherToDate);
    return searchMatch && dateMatch;
  }) : vouchers;
  const rateRequest = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const [voucherData, options] = await Promise.all([
        apiFetch<{ items: Array<Record<string, unknown> & { id: string }> }>(token, "/api/vouchers"),
        apiFetch<{ accounts: VoucherAccountOption[]; parties: VoucherPartyOption[] }>(
          token,
          "/api/vouchers/options",
        ),
      ]);
      setVouchers(voucherData.items);
      setAccounts(options.accounts);
      setParties(options.parties);
      const inventory = await apiFetch<{ items: InventoryItemOption[] }>(
        token,
        "/api/inventory/options",
      ).catch(() => ({ items: [] as InventoryItemOption[] }));
      setItems(inventory.items);
    } catch (loadError) {
      setError(getErrorMessage(loadError));
    }
  }, [user]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const totals = useMemo(() => {
    if (!draft) {
      return { debit: 0, credit: 0 };
    }
    let debit = 0;
    let credit = 0;
    for (const line of draft.lines) {
      debit += Number(line.debit ? parseMoney(line.debit) : 0);
      credit += Number(line.credit ? parseMoney(line.credit) : 0);
    }
    return { debit, credit };
  }, [draft]);

  const stockDirection =
    draft?.type === "purchase" ? "in" : draft?.type === "sales" ? "out" : null;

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

  function setItemLine(index: number, patch: Partial<ItemLineDraft>) {
    setDraft((current) => {
      if (!current) {
        return current;
      }
      const itemLines = [...current.itemLines];
      itemLines[index] = { ...itemLines[index], ...patch };
      return { ...current, itemLines };
    });
  }

  function resetRate() {
    rateRequest.current += 1;
    setRateLoading(false);
    setRateInfo("Base currency: 1 GHS = 1 GHS.");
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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !user) {
      return;
    }
    if (draft.currency !== "GHS") {
      const rate = Number(draft.exchangeRate);
      if (!Number.isFinite(rate) || rate <= 0) {
        setError("Enter a valid exchange rate.");
        return;
      }
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string }>(token, "/api/vouchers", {
        method: "POST",
        body: JSON.stringify({
          type: draft.type,
          date: draft.date,
          partyId: draft.partyId,
          branch: draft.branch,
          narration: draft.narration,
          currency: draft.currency,
          exchangeRate: draft.currency === "GHS" ? 1 : Number(draft.exchangeRate),
          attachmentUrl: draft.attachmentUrl,
          vatMinor: parseMoney(draft.vat),
          nhilMinor: parseMoney(draft.nhil),
          getfundMinor: parseMoney(draft.getfund),
          lines: draft.lines.map((line) => ({
            accountId: line.accountId,
            debitMinor: line.debit ? parseMoney(line.debit) : 0,
            creditMinor: line.credit ? parseMoney(line.credit) : 0,
            description: line.description,
          })),
          ...(draft.itemLines.length
            ? {
                itemLines: draft.itemLines.map((line) => ({
                  itemId: line.itemId,
                  location: line.location || "Main",
                  quantity: Number(line.quantity),
                  unitCostMinor: parseMoney(line.unitCost || "0"),
                  description: line.description,
                })),
              }
            : {}),
        }),
      });
      setNotice(`Voucher ${result.number} posted.`);
      resetRate();
      setDraft(null);
      await load();
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  async function reverse(id: string) {
    if (!user || !window.confirm("Create a reversal for this voucher?")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      await apiFetch(token, `/api/vouchers/${id}/reverse`, { method: "POST" });
      setNotice("Reversal voucher created.");
      await load();
    } catch (reverseError) {
      setError(getErrorMessage(reverseError));
    } finally {
      setBusy(false);
    }
  }

  async function downloadPdf(id: string, number: string) {
    if (!user) {
      return;
    }
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(`/api/vouchers/${id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? `PDF failed (${response.status}).`);
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `${number}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (pdfError) {
      setError(getErrorMessage(pdfError));
    }
  }

  return (
    <AppShell
      title="Vouchers"
      subtitle="Post transactions with balanced debits and credits. Posted records are immutable."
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
            <h2 className="text-lg font-bold text-navy">New voucher</h2>
            {!draft ? (
              <button
                type="button"
                onClick={() => {
                  resetRate();
                  setDraft(emptyDraft());
                  setError("");
                  setNotice("");
                }}
                className="brand-gradient rounded-xl px-5 py-2.5 text-sm font-bold text-white"
              >
                Start voucher
              </button>
            ) : null}
          </div>

          {draft ? (
            <form onSubmit={submit} className="mt-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-5">
                <label className="text-sm font-semibold text-navy">
                  Type
                  <select
                    value={draft.type}
                    onChange={(event) => {
                      const type = event.target.value as VoucherType;
                      setDraft({
                        ...draft,
                        type,
                        itemLines: type === "purchase" || type === "sales" ? draft.itemLines : [],
                      });
                    }}
                    className={inputClass}
                  >
                    {TYPES.map((type) => (
                      <option key={type} value={type}>{TYPE_LABELS[type]}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold text-navy">
                  Date
                  <input type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} className={inputClass} required />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Party
                  <select value={draft.partyId} onChange={(event) => setDraft({ ...draft, partyId: event.target.value })} className={inputClass}>
                    <option value="">{parties.length ? "None" : "No parties yet"}</option>
                    {parties.map((party) => (
                      <option key={party.id} value={party.id}>{String(party.name ?? party.id)}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-semibold text-navy">
                  Branch
                  <input value={draft.branch} onChange={(event) => setDraft({ ...draft, branch: event.target.value })} className={inputClass} />
                </label>
                <label className="text-sm font-semibold text-navy">
                  Currency
                  <select value={draft.currency} onChange={(event) => changeCurrency(event.target.value as Currency)} className={inputClass}>
                    {CURRENCIES.map((currency) => (
                      <option key={currency} value={currency}>{currency}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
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
                  VAT (GHS)
                  <input type="number" step="0.01" value={draft.vat} onChange={(event) => setDraft({ ...draft, vat: event.target.value })} className={inputClass} />
                </label>
                <label className="text-sm font-semibold text-navy">
                  NHIL / GETFund (GHS)
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input aria-label="NHIL" type="number" step="0.01" value={draft.nhil} onChange={(event) => setDraft({ ...draft, nhil: event.target.value })} className={inputClass} />
                    <input aria-label="GETFund" type="number" step="0.01" value={draft.getfund} onChange={(event) => setDraft({ ...draft, getfund: event.target.value })} className={inputClass} />
                  </div>
                </label>
              </div>

              <label className="block text-sm font-semibold text-navy">
                Narration
                <input value={draft.narration} onChange={(event) => setDraft({ ...draft, narration: event.target.value })} className={inputClass} />
              </label>
              <label className="block text-sm font-semibold text-navy">
                Attachment link (optional)
                <input type="url" value={draft.attachmentUrl} onChange={(event) => setDraft({ ...draft, attachmentUrl: event.target.value })} className={inputClass} />
              </label>

              <div>
                <div className="grid gap-3 sm:grid-cols-[1fr_120px_120px_1fr_40px] sm:px-1 text-xs font-bold uppercase text-navy/50">
                  <span>Account</span><span>Debit</span><span>Credit</span><span>Description</span><span />
                </div>
                {draft.lines.map((line, index) => (
                  <div key={index} className="mt-2 grid gap-3 sm:grid-cols-[1fr_120px_120px_1fr_40px]">
                    <select value={line.accountId} onChange={(event) => setLine(index, { accountId: event.target.value })} className={inputClass} required aria-label={`Account line ${index + 1}`}>
                      <option value="" disabled>
                        {accounts.length ? "Select…" : "No accounts yet — ask an admin to add them"}
                      </option>
                      {accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {String(account.code ?? "")} {String(account.name ?? "")}
                        </option>
                      ))}
                    </select>
                    <input type="number" step="0.01" value={line.debit} onChange={(event) => setLine(index, { debit: event.target.value, credit: "" })} className={inputClass} aria-label={`Debit line ${index + 1}`} />
                    <input type="number" step="0.01" value={line.credit} onChange={(event) => setLine(index, { credit: event.target.value, debit: "" })} className={inputClass} aria-label={`Credit line ${index + 1}`} />
                    <input value={line.description} onChange={(event) => setLine(index, { description: event.target.value })} className={inputClass} aria-label={`Description line ${index + 1}`} />
                    <button type="button" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })} className="rounded-xl px-2 text-error" aria-label={`Remove line ${index + 1}`}>×</button>
                  </div>
                ))}
                <button type="button" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { accountId: "", debit: "", credit: "", description: "" }] })} className="mt-3 text-sm font-bold text-brand hover:underline">
                  + Add ledger line
                </button>
              </div>

              {stockDirection ? (
                <div className="rounded-xl border border-brand/20 bg-brand/5 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-navy">Stock items</p>
                      <p className="text-xs text-navy/55">
                        {stockDirection === "in" ? "Purchase vouchers add stock." : "Sales vouchers remove stock."} Ledger accounts stay manual.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          itemLines: [
                            ...draft.itemLines,
                            { itemId: "", location: "Main", quantity: "1", unitCost: "0", description: "" },
                          ],
                        })
                      }
                      className="rounded-lg border border-brand/25 px-3 py-1.5 text-xs font-bold text-brand hover:bg-brand/10"
                    >
                      + Add item
                    </button>
                  </div>
                  {items.length === 0 ? (
                    <p className="mt-3 text-xs text-navy/50">No items available — add them in Inventory or Masters first.</p>
                  ) : null}
                  <div className="mt-3 space-y-2">
                    {draft.itemLines.map((line, index) => (
                      <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_100px_80px_110px_minmax(0,1fr)_32px] sm:items-start">
                        <select value={line.itemId} onChange={(event) => setItemLine(index, { itemId: event.target.value })} className={inputClass} required aria-label={`Item line ${index + 1}`}>
                          <option value="" disabled>Select item…</option>
                          {items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                        </select>
                        <input value={line.location} onChange={(event) => setItemLine(index, { location: event.target.value })} className={inputClass} aria-label={`Item location ${index + 1}`} placeholder="Location" />
                        <input type="number" min="1" step="1" value={line.quantity} onChange={(event) => setItemLine(index, { quantity: event.target.value })} className={inputClass} aria-label={`Item quantity ${index + 1}`} />
                        <input type="number" min="0" step="0.01" value={line.unitCost} onChange={(event) => setItemLine(index, { unitCost: event.target.value })} className={inputClass} aria-label={`Item unit cost ${index + 1}`} />
                        <input value={line.description} onChange={(event) => setItemLine(index, { description: event.target.value })} className={inputClass} aria-label={`Item description ${index + 1}`} placeholder="Note (optional)" />
                        <button type="button" onClick={() => setDraft({ ...draft, itemLines: draft.itemLines.filter((_, i) => i !== index) })} className="rounded-xl px-2 text-error" aria-label={`Remove item line ${index + 1}`}>×</button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy/5 p-4">
                <p className={`text-sm font-bold ${totals.debit === totals.credit && totals.debit > 0 ? "text-brand" : "text-error"}`}>
                  Debit {moneyInput(totals.debit)} · Credit {moneyInput(totals.credit)}
                </p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { resetRate(); setDraft(null); }} className="rounded-xl border border-navy/15 px-5 py-2.5 text-sm font-bold text-navy">Cancel</button>
                  <button type="submit" disabled={busy || totals.debit !== totals.credit || totals.debit === 0} className="brand-gradient rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                    {busy ? "Posting…" : "Post voucher"}
                  </button>
                </div>
              </div>
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Posted vouchers</h2>
        <div className="mt-4 mb-3">
          <input
            value={voucherSearch}
            onChange={(event) => setVoucherSearch(event.target.value)}
            placeholder="Search voucher number, date, type, narration, or status…"
            className="ui-input w-full rounded-xl px-3 py-2.5 text-sm"
          />
        </div>
        <div className="mt-2 mb-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-sm font-semibold text-navy">From date</label>
            <input
              type="date"
              value={voucherFromDate}
              onChange={(event) => setVoucherFromDate(event.target.value)}
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="text-sm font-semibold text-navy">To date</label>
            <input
              type="date"
              value={voucherToDate}
              onChange={(event) => setVoucherToDate(event.target.value)}
              className="ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm"
            />
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          {vouchers.length === 0 ? (
            <div className="ui-empty">
              <UiIcon name="receipt" />
              <span>No vouchers yet. Post a voucher above to start the ledger.</span>
            </div>
          ) : (
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-navy/10 text-xs uppercase text-navy/50">
                  <th className="px-3 py-2">Number</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Party</th>
                  <th className="px-3 py-2">Narration</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVouchers.map((voucher) => (
                  <tr key={voucher.id} className="border-b border-navy/5 last:border-0">
                    <td className="px-3 py-3 font-bold text-navy">{String(voucher.number ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{String(voucher.date ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{String(voucher.type ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{String(voucher.partyId ?? "—")}</td>
                    <td className="px-3 py-3 text-navy/70">{String(voucher.narration ?? "")}</td>
                    <td className="px-3 py-3 text-navy/70">{formatMoney(Number(voucher.totalDebitMinor ?? 0))}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${voucher.status === "reversed" ? "bg-error/10 text-error" : "bg-brand/15 text-brand"}`}>
                        {String(voucher.status ?? "")}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-start gap-2">
                        <TableAction
                          label="Download PDF"
                          tip="Downloads this voucher with the official logo, legal company details and account lines."
                          icon="download"
                          onClick={() => downloadPdf(voucher.id, String(voucher.number))}
                        />
                        {canWrite && voucher.status !== "reversed" ? (
                          <TableAction
                            label="Reverse"
                            tip="Creates a balancing reversal voucher and reverses any stock movement."
                            icon="void"
                            tone="error"
                            disabled={busy}
                            onClick={() => reverse(voucher.id)}
                          />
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
    </AppShell>
  );
}

export default function VouchersPage() {
  return (
    <AuthGuard>
      <FeatureGuard feature="vouchers">
        <VouchersContent />
      </FeatureGuard>
    </AuthGuard>
  );
}
