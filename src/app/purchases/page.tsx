"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";
import { FeatureGuard } from "@/components/feature-guard";
import { SignOutButton } from "@/components/sign-out-button";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, todayIso } from "@/lib/api-client";
import { formatMoney, moneyInput, parseMoney as moneyToMinor } from "@/lib/money";
import { getErrorMessage } from "@/lib/errors";

interface Option {
  id: string;
  name: string;
}

interface ItemOption extends Option {
  sku: string;
  purchasePriceMinor: number;
}

interface PurchaseLine {
  itemId: string;
  quantity: string;
  unitCost: string;
  description: string;
}

interface Options {
  accounts: Option[];
  parties: Option[];
  items: ItemOption[];
}

const inputClass = "ui-input mt-1 w-full rounded-xl px-3 py-2.5 text-sm";

function findAccount(accounts: Option[], code: string, keyword: string): string {
  return (
    accounts.find((account) => account.id === code)?.id ??
    accounts.find((account) => account.name.toLowerCase().includes(keyword))?.id ??
    accounts[0]?.id ??
    ""
  );
}

function amount(value: string): number {
  try {
    return moneyToMinor(value);
  } catch {
    return 0;
  }
}

function PurchasesContent() {
  const { user, can } = useAuth();
  const canWrite = can("vouchers");
  const [options, setOptions] = useState<Options>({
    accounts: [],
    parties: [],
    items: [],
  });
  const [supplierId, setSupplierId] = useState("");
  const [purchaseAccount, setPurchaseAccount] = useState("");
  const [payableAccount, setPayableAccount] = useState("");
  const [cashAccount, setCashAccount] = useState("");
  const [taxAccount, setTaxAccount] = useState("");
  const [date, setDate] = useState(todayIso());
  const [narration, setNarration] = useState("");
  const [tax, setTax] = useState("0");
  const [lines, setLines] = useState<PurchaseLine[]>([
    { itemId: "", quantity: "1", unitCost: "0", description: "" },
  ]);
  const [payAmount, setPayAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!user) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const data = await apiFetch<Options>(token, "/api/purchases/options");
      setOptions(data);
      const everpack = data.parties.find((party) => party.name.toLowerCase() === "everpack");
      const supplier = everpack?.id ?? data.parties[0]?.id ?? "";
      setSupplierId(supplier);
      setPurchaseAccount(findAccount(data.accounts, "acc-5000", "purchase"));
      setPayableAccount(findAccount(data.accounts, "acc-2000", "payable"));
      setCashAccount(findAccount(data.accounts, "acc-1000", "cash"));
      setTaxAccount(findAccount(data.accounts, "acc-2100", "vat"));
      setLines((current) =>
        current.map((line, index) =>
          index === 0 && !line.itemId && data.items[0]
            ? {
                ...line,
                itemId: data.items[0].id,
                unitCost: moneyInput(data.items[0].purchasePriceMinor),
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

  const totals = useMemo(() => {
    let goods = 0;
    let quantity = 0;
    for (const line of lines) {
      goods += amount(line.unitCost || "0") * Math.max(0, Number(line.quantity) || 0);
      quantity += Math.max(0, Number(line.quantity) || 0);
    }
    const taxMinor = amount(tax || "0");
    return { goods, taxMinor, total: goods + taxMinor, quantity };
  }, [lines, tax]);

  const supplierName =
    options.parties.find((party) => party.id === supplierId)?.name ?? "supplier";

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
    });
  }

  async function postPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !supplierId || !purchaseAccount || !payableAccount) {
      setError("Choose a supplier, purchase account and payable account.");
      return;
    }
    if (totals.taxMinor > 0 && !taxAccount) {
      setError("Choose a tax payable account.");
      return;
    }
    const itemLines = lines
      .filter((line) => line.itemId && Number(line.quantity) > 0)
      .map((line) => ({
        itemId: line.itemId,
        location: "Main",
        quantity: Number(line.quantity),
        unitCostMinor: amount(line.unitCost || "0"),
        description: line.description,
      }));
    if (itemLines.length === 0 || totals.goods <= 0) {
      setError("Add at least one item with a quantity and cost.");
      return;
    }

    const purchaseLines = [
      {
        accountId: purchaseAccount,
        debitMinor: totals.goods,
        creditMinor: 0,
        description: `Goods from ${supplierName}`,
      },
      ...(totals.taxMinor > 0
        ? [
            {
              accountId: taxAccount,
              debitMinor: totals.taxMinor,
              creditMinor: 0,
              description: "Purchase tax",
            },
          ]
        : []),
      {
        accountId: payableAccount,
        debitMinor: 0,
        creditMinor: totals.total,
        description: `Amount owed to ${supplierName}`,
      },
    ];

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
          narration: narration || `Purchase from ${supplierName}`,
          currency: "GHS",
          exchangeRate: 1,
          lines: purchaseLines,
          itemLines,
          vatMinor: totals.taxMinor,
          nhilMinor: 0,
          getfundMinor: 0,
        }),
      });
      setNotice(`Purchase ${result.number} posted. Stock and ledgers updated.`);
      setPayAmount(moneyInput(totals.total));
    } catch (postError) {
      setError(getErrorMessage(postError));
    } finally {
      setBusy(false);
    }
  }

  async function paySupplier() {
    if (!user || !supplierId || !payableAccount || !cashAccount) {
      setError("Choose a supplier, payable account and cash account.");
      return;
    }
    const amountMinor = amount(payAmount || "0");
    if (amountMinor <= 0) {
      setError("Enter a payment amount above zero.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const token = await user.getIdToken();
      const result = await apiFetch<{ number: string }>(token, "/api/vouchers", {
        method: "POST",
        body: JSON.stringify({
          type: "payment",
          date,
          partyId: supplierId,
          branch: "Main",
          narration: `Cash payment to ${supplierName}`,
          currency: "GHS",
          exchangeRate: 1,
          lines: [
            {
              accountId: payableAccount,
              debitMinor: amountMinor,
              creditMinor: 0,
              description: `${supplierName} settlement`,
            },
            {
              accountId: cashAccount,
              debitMinor: 0,
              creditMinor: amountMinor,
              description: "Cash paid",
            },
          ],
        }),
      });
      setNotice(`Cash payment ${result.number} posted. Check the Cash and ${supplierName} ledgers.`);
    } catch (postError) {
      setError(getErrorMessage(postError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Purchase"
      subtitle="Buy stock from a supplier, post it to the ledgers, then pay by cash."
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

      <section className="glass-panel rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">New purchase</h2>
        <form onSubmit={postPurchase} className="mt-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-4">
            <label className="text-sm font-semibold text-navy">
              Supplier
              <select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className={inputClass} required>
                <option value="" disabled>Select supplier…</option>
                {options.parties.map((party) => (
                  <option key={party.id} value={party.id}>{party.name}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold text-navy">
              Date
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} className={inputClass} required />
            </label>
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
              placeholder={`Purchase from ${supplierName}`}
            />
          </label>

          <div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px_120px_minmax(0,1fr)_32px] text-xs font-bold uppercase text-navy/50">
              <span>Item</span><span>Qty</span><span>Unit cost</span><span>Note</span><span />
            </div>
            {lines.map((line, index) => (
              <div key={index} className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px_120px_minmax(0,1fr)_32px]">
                <select
                  value={line.itemId}
                  onChange={(event) => chooseItem(index, event.target.value)}
                  className={inputClass}
                  required
                  aria-label={`Purchase item ${index + 1}`}
                >
                  <option value="" disabled>Select item…</option>
                  {options.items.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}{item.sku ? ` · ${item.sku}` : ""}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={line.quantity}
                  onChange={(event) => setLine(index, { quantity: event.target.value })}
                  className={inputClass}
                  aria-label={`Quantity ${index + 1}`}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unitCost}
                  onChange={(event) => setLine(index, { unitCost: event.target.value })}
                  className={inputClass}
                  aria-label={`Unit cost ${index + 1}`}
                />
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
              onClick={() => setLines((current) => [...current, { itemId: "", quantity: "1", unitCost: "0", description: "" }])}
              className="mt-3 text-sm font-bold text-brand hover:underline"
            >
              + Add item
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-navy">
              Tax (GHS)
              <input type="number" min="0" step="0.01" value={tax} onChange={(event) => setTax(event.target.value)} className={inputClass} />
            </label>
            <label className="text-sm font-semibold text-navy">
              Tax payable account
              <select value={taxAccount} onChange={(event) => setTaxAccount(event.target.value)} className={inputClass}>
                {options.accounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="rounded-xl bg-navy/5 p-4 text-sm text-navy/75">
            <p className="font-bold text-navy">Ledger preview</p>
            <p>Debit {purchaseAccount ? options.accounts.find((a) => a.id === purchaseAccount)?.name : "Purchases"}: {formatMoney(totals.goods)}</p>
            {totals.taxMinor > 0 ? <p>Debit tax payable: {formatMoney(totals.taxMinor)}</p> : null}
            <p>Credit {options.accounts.find((a) => a.id === payableAccount)?.name ?? "Accounts payable"}: {formatMoney(totals.total)}</p>
            <p className="mt-2 font-bold text-brand">Items: {totals.quantity} · Total: {formatMoney(totals.total)}</p>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy || !canWrite || totals.goods <= 0}
              className="brand-gradient rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? "Posting…" : "Post purchase"}
            </button>
          </div>
        </form>
      </section>

      <section className="glass-panel mt-6 rounded-2xl p-6">
        <h2 className="text-lg font-bold text-navy">Pay supplier in cash</h2>
        <p className="mt-1 text-sm text-navy/60">
          This debits {options.accounts.find((a) => a.id === payableAccount)?.name ?? "Accounts payable"} and credits Cash.
        </p>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <label className="text-sm font-semibold text-navy">
            Amount (GHS)
            <input value={payAmount} onChange={(event) => setPayAmount(event.target.value)} className={inputClass} inputMode="decimal" />
          </label>
          <label className="text-sm font-semibold text-navy">
            Cash account
            <select value={cashAccount} onChange={(event) => setCashAccount(event.target.value)} className={inputClass}>
              {options.accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              type="button"
              onClick={() => void paySupplier()}
              disabled={busy || !canWrite}
              className="brand-gradient w-full rounded-xl px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {busy ? "Posting…" : `Pay ${supplierName}`}
            </button>
          </div>
        </div>
        <p className="mt-4 text-sm text-navy/65">
          Then open <Link className="font-bold text-brand hover:underline" href="/reports">Reports → Ledger</Link> and select {supplierName}, Purchases and Cash.
        </p>
      </section>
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
