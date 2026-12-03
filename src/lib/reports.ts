import type {
  Account,
  Invoice,
  Party,
  Payment,
  StockDoc,
  StockMovement,
  Voucher,
} from "./domain";
import { valueStock, type ValuationMethod } from "./stock";

function num(value: unknown, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function isActive<T extends { status?: string; reversedBy?: string }>(record: T): boolean {
  return (
    record.status !== "draft" &&
    record.status !== "reversed" &&
    record.status !== "void" &&
    !record.reversedBy
  );
}

export interface TrialBalanceRow {
  accountId: string;
  debitMinor: number;
  creditMinor: number;
}

export function trialBalance(
  vouchers: Voucher[],
  accounts: Account[] = [],
): TrialBalanceRow[] {
  const rows = new Map<string, TrialBalanceRow>();
  const rowFor = (accountId: string) => {
    const row = rows.get(accountId) ?? {
      accountId,
      debitMinor: 0,
      creditMinor: 0,
    };
    rows.set(accountId, row);
    return row;
  };

  for (const voucher of vouchers.filter(isActive)) {
    for (const line of voucher.lines ?? []) {
      if (!line.accountId) {
        continue;
      }
      const row = rowFor(line.accountId);
      row.debitMinor += num(line.debitMinor);
      row.creditMinor += num(line.creditMinor);
    }
  }

  for (const account of accounts) {
    const accountId = account.id ?? "";
    if (!accountId) {
      continue;
    }
    const opening = num(account.openingBalanceMinor);
    if (!opening) {
      continue;
    }
    const row = rowFor(accountId);
    if (account.type === "asset" || account.type === "expense") {
      row.debitMinor += opening;
    } else {
      row.creditMinor += opening;
    }
  }

  return Array.from(rows.values()).sort((a, b) =>
    a.accountId.localeCompare(b.accountId),
  );
}

export interface AccountBalance {
  account: Account;
  balanceMinor: number;
  debitMinor: number;
  creditMinor: number;
}

export function accountBalances(
  vouchers: Voucher[],
  accounts: Account[],
): AccountBalance[] {
  const totals = new Map<string, { debitMinor: number; creditMinor: number }>();
  for (const row of trialBalance(vouchers, accounts)) {
    totals.set(row.accountId, {
      debitMinor: row.debitMinor,
      creditMinor: row.creditMinor,
    });
  }

  return accounts.map((account) => {
    const totalsForAccount = totals.get(account.id ?? "") ?? {
      debitMinor: 0,
      creditMinor: 0,
    };
    const increaseOnDebit =
      account.type === "asset" || account.type === "expense";
    const movement = increaseOnDebit
      ? totalsForAccount.debitMinor - totalsForAccount.creditMinor
      : totalsForAccount.creditMinor - totalsForAccount.debitMinor;
    return {
      account,
      debitMinor: totalsForAccount.debitMinor,
      creditMinor: totalsForAccount.creditMinor,
      balanceMinor: movement,
    };
  });
}

export interface ReportGroup {
  name: string;
  rows: AccountBalance[];
  totalMinor: number;
}

export interface ProfitAndLoss {
  income: ReportGroup[];
  expenses: ReportGroup[];
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  netProfitMinor: number;
}

function groupBalances(rows: AccountBalance[]): ReportGroup[] {
  const groups = new Map<string, AccountBalance[]>();
  for (const row of rows) {
    const name = row.account.group || "Unclassified";
    const list = groups.get(name) ?? [];
    list.push(row);
    groups.set(name, list);
  }
  return Array.from(groups.entries())
    .map(([name, list]) => ({
      name,
      rows: list,
      totalMinor: list.reduce((sum, row) => sum + row.balanceMinor, 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function profitAndLoss(
  vouchers: Voucher[],
  accounts: Account[],
): ProfitAndLoss {
  const balances = accountBalances(vouchers, accounts);
  const income = groupBalances(
    balances.filter((row) => row.account.type === "income"),
  );
  const expenses = groupBalances(
    balances.filter((row) => row.account.type === "expense"),
  );
  const totalIncomeMinor = income.reduce((sum, group) => sum + group.totalMinor, 0);
  const totalExpenseMinor = expenses.reduce((sum, group) => sum + group.totalMinor, 0);
  return {
    income,
    expenses,
    totalIncomeMinor,
    totalExpenseMinor,
    netProfitMinor: totalIncomeMinor - totalExpenseMinor,
  };
}

export interface BalanceSheet {
  assets: ReportGroup[];
  liabilities: ReportGroup[];
  equity: ReportGroup[];
  retainedEarningsMinor: number;
  totalAssetsMinor: number;
  totalLiabilitiesAndEquityMinor: number;
}

export function balanceSheet(
  vouchers: Voucher[],
  accounts: Account[],
): BalanceSheet {
  const balances = accountBalances(vouchers, accounts);
  const assets = groupBalances(balances.filter((row) => row.account.type === "asset"));
  const liabilities = groupBalances(
    balances.filter((row) => row.account.type === "liability"),
  );
  const equity = groupBalances(balances.filter((row) => row.account.type === "equity"));
  const retainedEarningsMinor = profitAndLoss(vouchers, accounts).netProfitMinor;
  const totalAssetsMinor = assets.reduce((sum, group) => sum + group.totalMinor, 0);
  const totalLiabilitiesAndEquityMinor =
    liabilities.reduce((sum, group) => sum + group.totalMinor, 0) +
    equity.reduce((sum, group) => sum + group.totalMinor, 0) +
    retainedEarningsMinor;
  return {
    assets,
    liabilities,
    equity,
    retainedEarningsMinor,
    totalAssetsMinor,
    totalLiabilitiesAndEquityMinor,
  };
}

export interface VatSummary {
  outputVatMinor: number;
  outputNhilMinor: number;
  outputGetfundMinor: number;
  inputVatMinor: number;
  inputNhilMinor: number;
  inputGetfundMinor: number;
  netVatMinor: number;
  netNhilMinor: number;
  netGetfundMinor: number;
  taxableSalesMinor: number;
  exemptSalesMinor: number;
}

export function vatSummary(invoices: Invoice[], vouchers: Voucher[]): VatSummary {
  const activeInvoices = invoices.filter(isActive);
  const activeVouchers = vouchers.filter(isActive);

  let outputVatMinor = activeInvoices.reduce((sum, inv) => sum + num(inv.vatMinor), 0);
  let outputNhilMinor = activeInvoices.reduce((sum, inv) => sum + num(inv.nhilMinor), 0);
  let outputGetfundMinor = activeInvoices.reduce(
    (sum, inv) => sum + num(inv.getfundMinor),
    0,
  );
  let inputVatMinor = 0;
  let inputNhilMinor = 0;
  let inputGetfundMinor = 0;
  for (const voucher of activeVouchers) {
    const purchaseReturn =
      voucher.type === "debitNote" && voucher.sourceDocumentType === "purchase";
    const salesReturn =
      voucher.type === "creditNote" && voucher.sourceDocumentType === "invoice";
    const inputSign = purchaseReturn ? -1 : 1;
    if (salesReturn) {
      outputVatMinor -= num(voucher.vatMinor);
      outputNhilMinor -= num(voucher.nhilMinor);
      outputGetfundMinor -= num(voucher.getfundMinor);
      continue;
    }
    inputVatMinor += inputSign * num(voucher.vatMinor);
    inputNhilMinor += inputSign * num(voucher.nhilMinor);
    inputGetfundMinor += inputSign * num(voucher.getfundMinor);
  }

  return {
    outputVatMinor,
    outputNhilMinor,
    outputGetfundMinor,
    inputVatMinor,
    inputNhilMinor,
    inputGetfundMinor,
    netVatMinor: outputVatMinor - inputVatMinor,
    netNhilMinor: outputNhilMinor - inputNhilMinor,
    netGetfundMinor: outputGetfundMinor - inputGetfundMinor,
    taxableSalesMinor: activeInvoices.reduce(
      (sum, inv) =>
        sum +
        (inv.lines ?? [])
          .filter((line) => line.taxCategory === "standard")
          .reduce((inner, line) => inner + num(line.taxableMinor), 0),
      0,
    ),
    exemptSalesMinor: activeInvoices.reduce(
      (sum, inv) =>
        sum +
        (inv.lines ?? [])
          .filter((line) => line.taxCategory !== "standard")
          .reduce((inner, line) => inner + num(line.lineTotalMinor), 0),
      0,
    ),
  };
}

export interface AgingBucket {
  currentMinor: number;
  days31To60Minor: number;
  days61To90Minor: number;
  over90Minor: number;
  totalMinor: number;
}

export interface AgingRow {
  partyId: string;
  partyName: string;
  type: "customer" | "supplier";
  buckets: AgingBucket;
}

function emptyBuckets(): AgingBucket {
  return {
    currentMinor: 0,
    days31To60Minor: 0,
    days61To90Minor: 0,
    over90Minor: 0,
    totalMinor: 0,
  };
}

export function arApAging(
  parties: Party[],
  invoices: Invoice[],
  payments: Payment[],
  vouchers: Voucher[],
  asOf: string,
  includeZero = false,
): { customers: AgingRow[]; suppliers: AgingRow[] } {
  const asOfTime = new Date(asOf).getTime();
  const paidByInvoice = new Map<string, number>();
  const creditedByInvoice = new Map<string, number>();
  for (const voucher of vouchers.filter(isActive)) {
    if (
      voucher.type === "creditNote" &&
      voucher.sourceDocumentType === "invoice" &&
      voucher.sourceDocumentId
    ) {
      creditedByInvoice.set(
        voucher.sourceDocumentId,
        (creditedByInvoice.get(voucher.sourceDocumentId) ?? 0) +
          (voucher.returnLines ?? []).reduce(
            (lineSum, line) => lineSum + num(line.totalMinor),
            0,
          ),
      );
    }
  }
  for (const payment of payments) {
    if (payment.invoiceId) {
      paidByInvoice.set(
        payment.invoiceId,
        (paidByInvoice.get(payment.invoiceId) ?? 0) + num(payment.amountMinor),
      );
    }
  }

  const rows = new Map<string, AgingRow>();
  for (const invoice of invoices.filter(isActive)) {
    // Payment records and invoice.amountPaidMinor can describe the same money;
    // take the larger value so legacy invoices stay correct without double-counting.
    const recordedPaid = Math.max(
      num(invoice.amountPaidMinor),
      paidByInvoice.get(invoice.id ?? "") ?? 0,
    );
    const outstanding =
      num(invoice.totalMinor) -
      recordedPaid -
      (creditedByInvoice.get(invoice.id ?? "") ?? 0);
    if (outstanding <= 0) {
      continue;
    }
    const row = rows.get(invoice.partyId) ?? {
      partyId: invoice.partyId,
      partyName:
        parties.find((party) => party.id === invoice.partyId)?.name ?? invoice.partyId,
      type: "customer" as const,
      buckets: emptyBuckets(),
    };
    const days = Math.max(
      0,
      Math.floor((asOfTime - new Date(invoice.dueDate).getTime()) / 86_400_000),
    );
    if (days <= 30) {
      row.buckets.currentMinor += outstanding;
    } else if (days <= 60) {
      row.buckets.days31To60Minor += outstanding;
    } else if (days <= 90) {
      row.buckets.days61To90Minor += outstanding;
    } else {
      row.buckets.over90Minor += outstanding;
    }
    row.buckets.totalMinor += outstanding;
    rows.set(invoice.partyId, row);
  }

  if (includeZero) {
    for (const party of parties) {
      const id = party.id ?? "";
      const isCustomer = party.type === "customer" || party.type === "both";
      if (isCustomer && !rows.has(id)) {
        rows.set(id, {
          partyId: id,
          partyName: party.name,
          type: "customer",
          buckets: emptyBuckets(),
        });
      }
    }
  }
  const customers = Array.from(rows.values()).sort(
    (a, b) => b.buckets.totalMinor - a.buckets.totalMinor,
  );
  const suppliers: AgingRow[] = [];
  for (const party of parties.filter((p) => p.type === "supplier" || p.type === "both")) {
    // Supplier balances come from purchase vouchers, purchase returns and
    // supplier payment vouchers only. Customer receipts and credit notes never
    // touch what we owe a supplier, even for a party marked "both".
    const owing = supplierBalanceForParty(vouchers, party.id ?? "");
    if (owing <= 0 && !includeZero) {
      continue;
    }
    const buckets = emptyBuckets();
    buckets.currentMinor = Math.max(0, owing);
    buckets.totalMinor = Math.max(0, owing);
    suppliers.push({
      partyId: party.id ?? "",
      partyName: party.name,
      type: "supplier",
      buckets,
    });
  }
  suppliers.sort((a, b) => b.buckets.totalMinor - a.buckets.totalMinor);

  return { customers, suppliers };
}

export interface PartyBalanceRow {
  partyId: string;
  partyName: string;
  type: "customer" | "supplier";
  balanceMinor: number;
}

export function partyBalances(
  parties: Party[],
  invoices: Invoice[],
  payments: Payment[],
  vouchers: Voucher[],
  asOf: string,
  includeZero = false,
): PartyBalanceRow[] {
  const aging = arApAging(parties, invoices, payments, vouchers, asOf, includeZero);
  const rows: PartyBalanceRow[] = [
    ...aging.customers.map((row) => ({
      partyId: row.partyId,
      partyName: row.partyName,
      type: "customer" as const,
      balanceMinor: row.buckets.totalMinor,
    })),
    ...aging.suppliers.map((row) => ({
      partyId: row.partyId,
      partyName: row.partyName,
      type: "supplier" as const,
      balanceMinor: row.buckets.totalMinor,
    })),
  ];

  // A party that is both customer and supplier can legitimately show two rows.
  // Drop zero sides when the other side has a balance, and keep a single zero
  // row only when the whole party is settled.
  const byParty = new Map<string, PartyBalanceRow[]>();
  for (const row of rows) {
    byParty.set(row.partyId, [...(byParty.get(row.partyId) ?? []), row]);
  }
  const deduped: PartyBalanceRow[] = [];
  for (const group of byParty.values()) {
    const nonzero = group.filter((row) => row.balanceMinor !== 0);
    deduped.push(...(nonzero.length > 0 ? nonzero : [group[0]]));
  }

  return deduped.sort(
    (a, b) =>
      a.type.localeCompare(b.type) ||
      b.balanceMinor - a.balanceMinor ||
      a.partyName.localeCompare(b.partyName),
  );
}

function supplierBalanceForParty(vouchers: Voucher[], partyId: string): number {
  return vouchers
    .filter(isActive)
    .filter((voucher) => voucher.partyId === partyId)
    .reduce((sum, voucher) => {
      const amount = num(voucher.baseAmountGhsMinor);
      if (voucher.type === "purchase") {
        return sum + amount;
      }
      if (voucher.type === "payment") {
        return sum - amount;
      }
      if (
        voucher.type === "debitNote" &&
        voucher.sourceDocumentType === "purchase"
      ) {
        return sum - amount;
      }
      // Credit notes are sales returns and unlinked debit notes belong to the
      // customer side; neither changes a supplier payable.
      return sum;
    }, 0);
}

export interface StockMovementRow {
  itemId: string;
  location: string;
  name: string;
  quantityIn: number;
  quantityOut: number;
  onHand: number;
  valueMinor: number;
  reorderLevel: number;
}

export function stockMovementReport(
  stock: StockDoc[],
  movements: StockMovement[],
  items: Array<{ id?: string; name: string; reorderLevel?: number }>,
  method: ValuationMethod = "weighted",
): StockMovementRow[] {
  return stock.map((doc) => {
    const relevant = movements.filter(
      (movement) =>
        movement.itemId === doc.itemId && movement.location === doc.location,
    );
    const valuation = valueStock(relevant, method);
    const item = items.find((candidate) => candidate.id === doc.itemId);
    return {
      itemId: doc.itemId,
      location: doc.location,
      name: item?.name ?? doc.itemId,
      quantityIn: relevant
        .filter((movement) => movement.direction === "in")
        .reduce((sum, movement) => sum + num(movement.quantity), 0),
      quantityOut: relevant
        .filter((movement) => movement.direction === "out")
        .reduce((sum, movement) => sum + num(movement.quantity), 0),
      onHand: valuation.quantity || num(doc.quantity),
      valueMinor: valuation.valueMinor || num(doc.quantity) * num(doc.unitCostMinor),
      reorderLevel: num(doc.reorderLevel) || num(item?.reorderLevel),
    };
  });
}

export interface CashflowRow {
  date: string;
  type: string;
  narration: string;
  amountMinor: number;
}

export function cashflowLite(vouchers: Voucher[]): {
  rows: CashflowRow[];
  netMinor: number;
} {
  const rows = vouchers
    .filter(isActive)
    .filter((voucher) =>
      ["payment", "receipt", "contra", "expense"].includes(voucher.type),
    )
    .map((voucher) => ({
      date: voucher.date,
      type: voucher.type,
      narration: voucher.narration,
      amountMinor:
        voucher.type === "receipt"
          ? num(voucher.baseAmountGhsMinor)
          : -num(voucher.baseAmountGhsMinor),
    }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return {
    rows,
    netMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0),
  };
}

export interface CashBookRow {
  account: string;
  date: string;
  voucherNumber: string;
  party: string;
  source: string;
  narration: string;
  cashInMinor: number;
  cashOutMinor: number;
  balanceMinor: number;
}

export function cashBook(
  vouchers: Voucher[],
  accounts: Account[],
  parties: Party[] = [],
): CashBookRow[] {
  const cashAccounts = accounts.filter(
    (account) =>
      account.code === "1000" ||
      account.code === "1100" ||
      /cash|bank/i.test(account.name),
  );
  const balances = new Map<string, number>();
  for (const account of cashAccounts) {
    balances.set(String(account.id ?? ""), num(account.openingBalanceMinor));
  }
  const entries: Array<{ key: string; row: CashBookRow }> = [];
  for (const voucher of vouchers.filter(isActive)) {
    const party = parties.find((candidate) => candidate.id === voucher.partyId);
    for (const line of voucher.lines ?? []) {
      const account = cashAccounts.find((candidate) => candidate.id === line.accountId);
      if (!account) {
        continue;
      }
      entries.push({
        key: String(account.id ?? ""),
        row: {
          account: account.name,
          date: voucher.date,
          voucherNumber: voucher.number,
          party: party?.name ?? String(voucher.partyId ?? ""),
          source: voucher.type,
          narration: voucher.narration,
          cashInMinor: num(line.debitMinor),
          cashOutMinor: num(line.creditMinor),
          balanceMinor: 0,
        },
      });
    }
  }
  entries.sort(
    (a, b) =>
      a.row.account.localeCompare(b.row.account) ||
      a.row.date.localeCompare(b.row.date) ||
      a.row.voucherNumber.localeCompare(b.row.voucherNumber),
  );
  for (const entry of entries) {
    const balanceMinor =
      (balances.get(entry.key) ?? 0) +
      entry.row.cashInMinor -
      entry.row.cashOutMinor;
    balances.set(entry.key, balanceMinor);
    entry.row.balanceMinor = balanceMinor;
  }
  return entries.map((entry) => entry.row);
}

function voucherDateOrder(a: Voucher, b: Voucher): number {
  const byDate = String(a.date).localeCompare(String(b.date));
  if (byDate) {
    return byDate;
  }
  const opening = (type: string) =>
    type === "purchase" || type === "debitNote" || type === "sales" ? 0 : 1;
  return opening(String(a.type)) - opening(String(b.type));
}

export interface LedgerRow {
  date: string;
  voucherNumber: string;
  type: string;
  partyName: string;
  narration: string;
  accountName: string;
  debitMinor: number;
  creditMinor: number;
  balanceMinor: number;
}

export function accountLedger(
  vouchers: Voucher[],
  accounts: Account[],
  accountId?: string,
  parties: Party[] = [],
): LedgerRow[] {
  const rows: LedgerRow[] = [];
  let balanceMinor = 0;
  const sorted = vouchers
    .filter(isActive)
    .slice()
    .sort(voucherDateOrder);
  for (const voucher of sorted) {
    const partyName = parties.find((party) => party.id === voucher.partyId)?.name ?? "";
    for (const line of voucher.lines ?? []) {
      if (accountId && line.accountId !== accountId) {
        continue;
      }
      const debitMinor = num(line.debitMinor);
      const creditMinor = num(line.creditMinor);
      const account = accounts.find((item) => item.id === line.accountId);
      const increasesOnDebit =
        account?.type === "asset" || account?.type === "expense";
      balanceMinor += increasesOnDebit
        ? debitMinor - creditMinor
        : creditMinor - debitMinor;
      rows.push({
        date: voucher.date,
        voucherNumber: voucher.number,
        type: voucher.type,
        partyName,
        narration: voucher.narration,
        accountName: account?.name ?? line.accountId,
        debitMinor,
        creditMinor,
        balanceMinor,
      });
    }
  }
  return rows;
}

export interface PartyLedgerRow {
  date: string;
  voucherNumber: string;
  type: string;
  partyName: string;
  narration: string;
  debitMinor: number;
  creditMinor: number;
  balanceMinor: number;
}

export function partyLedger(
  vouchers: Voucher[],
  parties: Party[],
  partyId: string,
): PartyLedgerRow[] {
  const rows: PartyLedgerRow[] = [];
  let balanceMinor = 0;
  const partyName = parties.find((party) => party.id === partyId)?.name ?? partyId;
  const sorted = vouchers
    .filter(isActive)
    .filter((voucher) => voucher.partyId === partyId)
    .filter((voucher) =>
      [
        "purchase",
        "debitNote",
        "sales",
        "payment",
        "creditNote",
        "receipt",
      ].includes(voucher.type),
    )
    .slice()
    .sort(voucherDateOrder);
  for (const voucher of sorted) {
    const amountMinor =
      num(voucher.baseAmountGhsMinor) ||
      (voucher.lines ?? []).reduce((sum, line) => sum + num(line.debitMinor), 0);
    const outgoing =
      voucher.type === "payment" ||
      voucher.type === "receipt" ||
      voucher.type === "creditNote" ||
      (voucher.type === "debitNote" && voucher.sourceDocumentType === "purchase");
    balanceMinor += outgoing ? -amountMinor : amountMinor;
    rows.push({
      date: voucher.date,
      voucherNumber: voucher.number,
      type: voucher.type,
      partyName,
      narration: voucher.narration,
      debitMinor: outgoing ? amountMinor : 0,
      creditMinor: outgoing ? 0 : amountMinor,
      balanceMinor,
    });
  }
  return rows;
}

export interface DayBookRow {
  date: string;
  number: string;
  source: string;
  description: string;
  debitMinor: number;
  creditMinor: number;
}

export function dayBook(vouchers: Voucher[], invoices: Invoice[]): DayBookRow[] {
  const rows: DayBookRow[] = [];
  for (const voucher of vouchers.filter(isActive)) {
    const lineTotal = (voucher.lines ?? []).reduce(
      (sum, line) => sum + num(line.debitMinor),
      0,
    );
    const baseTotal = num(voucher.baseAmountGhsMinor) || lineTotal;
    const factor = lineTotal > 0 ? baseTotal / lineTotal : 1;
    for (const line of voucher.lines ?? []) {
      rows.push({
        date: voucher.date,
        number: voucher.number,
        source: voucher.type,
        description: line.description || voucher.narration,
        debitMinor: Math.round(num(line.debitMinor) * factor),
        creditMinor: Math.round(num(line.creditMinor) * factor),
      });
    }
  }
  for (const invoice of invoices.filter(isActive).filter((row) => !row.ledgerPosted)) {
    rows.push({
      date: invoice.date,
      number: invoice.number,
      source: "invoice",
      description: invoice.billTo || invoice.partyId,
      debitMinor: num(invoice.baseAmountGhsMinor) || num(invoice.totalMinor),
      creditMinor: 0,
    });
  }
  return rows.sort((a, b) =>
    String(a.date).localeCompare(String(b.date)) || a.number.localeCompare(b.number),
  );
}
