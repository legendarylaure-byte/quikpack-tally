import { NextResponse } from "next/server";
import { logActivityAsync } from "@/lib/activity";
import { activityActor, requireMember } from "@/lib/api-member";
import { listDocs } from "@/lib/data";
import type {
  Account,
  Invoice,
  Party,
  Payment,
  StockDoc,
  StockMovement,
  Voucher,
} from "@/lib/domain";
import { getErrorMessage } from "@/lib/errors";
import {
  filterReportRecords,
  parseReportFilters,
  type ReportFilters,
} from "@/lib/report-filters";
import {
  accountLedger,
  arApAging,
  balanceSheet,
  cashBook,
  cashflowLite,
  dayBook,
  partyBalances,
  partyLedger,
  profitAndLoss,
  stockMovementReport,
  trialBalance,
  vatSummary,
} from "@/lib/reports";

type Context = { params: Promise<{ type: string }> };

const REPORTS = [
  "pnl",
  "trial-balance",
  "balance-sheet",
  "vat",
  "ar-ap",
  "party-balances",
  "stock",
  "cashflow",
  "cash-book",
  "ledger",
  "day-book",
] as const;

export async function GET(request: Request, context: Context) {
  const member = await requireMember(request, "reports");
  if (member instanceof NextResponse) {
    return member;
  }
  const { type } = await context.params;
  if (!(REPORTS as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "Unknown report." }, { status: 404 });
  }

  try {
    const [accountDocs, voucherDocs, invoiceDocs, partyDocs, paymentDocs, stockDocs, movementDocs, itemDocs, settingDocs] =
      await Promise.all([
        listDocs("accounts"),
        listDocs("vouchers"),
        listDocs("invoices"),
        listDocs("parties"),
        listDocs("payments"),
        listDocs("stock"),
        listDocs("stockMovements"),
        listDocs("items"),
        listDocs("settings"),
      ]);

    const accounts = accountDocs as unknown as Account[];
    const vouchers = voucherDocs as unknown as Voucher[];
    const invoices = invoiceDocs as unknown as Invoice[];
    const parties = partyDocs as unknown as Party[];
    const payments = paymentDocs as unknown as Payment[];
    const stock = stockDocs as unknown as StockDoc[];
    const movements = movementDocs as unknown as StockMovement[];
    const items = itemDocs as Array<{ id: string; name: string; reorderLevel?: number }>;
    const settings = settingDocs.find((doc) => doc.key === "company");
    const method = settings?.valuationMethod === "fifo" ? "fifo" : "weighted";
    const params = new URL(request.url).searchParams;
    const filters = parseReportFilters(params);
    const today = new Date().toISOString().slice(0, 10);
    const asOf = filters.asOf ?? filters.to ?? today;
    const snapshotFilters: ReportFilters = { ...filters, from: undefined, to: asOf };
    const filteredVouchers = filterReportRecords(vouchers, filters);
    const snapshotVouchers = filterReportRecords(vouchers, snapshotFilters);
    const invoiceRows = invoices.map((invoice) => ({ ...invoice, type: "invoice" }));
    const filteredInvoices = (
      filters.type && filters.type !== "invoice"
        ? []
        : filterReportRecords(invoiceRows, filters)
    ) as unknown as Invoice[];
    const snapshotInvoices = filterReportRecords(invoiceRows, snapshotFilters) as unknown as Invoice[];
    const snapshotPayments = filterReportRecords(payments, snapshotFilters);
    const stockDocFilters: ReportFilters = {
      ...filters,
      from: undefined,
      to: undefined,
      asOf: undefined,
      type: undefined,
    };
    const stockFilters: ReportFilters = { ...filters, type: undefined };
    const filteredStock = filterReportRecords(stock, stockDocFilters);
    const filteredMovements = filterReportRecords(movements, stockFilters);

    let data: unknown;
    switch (type) {
      case "pnl":
        data = profitAndLoss(snapshotVouchers, accounts);
        break;
      case "trial-balance":
        data = trialBalance(snapshotVouchers, accounts).map(({ accountId, ...row }) => ({
          ...row,
          account: accounts.find((account) => account.id === accountId)?.name ?? accountId,
        }));
        break;
      case "balance-sheet":
        data = balanceSheet(snapshotVouchers, accounts);
        break;
      case "vat":
        data = vatSummary(filteredInvoices, filteredVouchers);
        break;
      case "ar-ap":
        data = arApAging(
          parties,
          snapshotInvoices,
          snapshotPayments,
          snapshotVouchers,
          asOf,
          filters.includeZero === true,
        );
        break;
      case "party-balances":
        data = partyBalances(
          parties,
          snapshotInvoices,
          snapshotPayments,
          snapshotVouchers,
          asOf,
          filters.includeZero === true,
        );
        break;
      case "stock":
        data = stockMovementReport(filteredStock, filteredMovements, items, method);
        break;
      case "cashflow":
        data = cashflowLite(filteredVouchers);
        break;
      case "cash-book":
        data = cashBook(filteredVouchers, accounts, parties);
        break;
      case "ledger": {
        const partyId = filters.partyId ?? "";
        data = partyId
          ? partyLedger(filteredVouchers, parties, partyId)
          : filters.accountId
            ? accountLedger(
                filteredVouchers,
                accounts,
                filters.accountId,
                parties,
              )
            : partyBalances(
                parties,
                snapshotInvoices,
                snapshotPayments,
                snapshotVouchers,
                asOf,
                filters.includeZero === true,
              );
        break;
      }
      case "day-book":
        data = dayBook(filteredVouchers, filteredInvoices);
        break;
    }

    return NextResponse.json({ type, generatedAt: new Date().toISOString(), data });
  } catch (error) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(request: Request, context: Context) {
  const member = await requireMember(request, "reports");
  if (member instanceof NextResponse) {
    return member;
  }
  const { type } = await context.params;
  if (!(REPORTS as readonly string[]).includes(type)) {
    return NextResponse.json({ error: "Unknown report." }, { status: 404 });
  }
  await logActivityAsync(activityActor(member), {
    action: "export",
    collection: "reports",
    number: type,
    summary: `Downloaded ${type} report`,
    meta: { type },
  });
  return NextResponse.json({ ok: true });
}
