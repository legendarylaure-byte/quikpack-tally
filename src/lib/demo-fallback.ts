import accountingData from "../../scripts/demo-accounting-data.json";
import catalogueData from "../../scripts/whatsapp-catalog.json";
import itemsData from "../../scripts/demo-items.json";
import { activityCategory, activityLabel } from "./activity-labels";
import type { DataCollection } from "./collections";
import { getDashboardFixtures } from "./dashboard.fixtures";
import { DEMO_FIXTURE_MODE, DEMO_MODE } from "./demo-mode";
import { MAIN_COMPANY_ID } from "./permissions";

export { demoMembershipForEmail } from "./demo-members";

// Development-only safety net: the shared dev Firestore project can hit its read quota.
// Real reads still win locally; Vercel Preview is explicitly fixture-first.
export const DEMO_FALLBACK = DEMO_MODE;

// Firestore client retries each quota-blocked read for ~20s. Remember the outage briefly
// so one dev page load does not repeat that delay for every request.
let quotaHitAt = 0;
export function firestoreQuotaHit(error: unknown): void {
  if ((error as { code?: number }).code === 8) {
    quotaHitAt = Date.now();
  }
}
export function skipFirestoreReads(): boolean {
  return DEMO_FIXTURE_MODE || (DEMO_FALLBACK && Date.now() - quotaHitAt < 60_000);
}

type DemoRecord = Record<string, unknown> & { id: string };
type DemoRecords = Partial<Record<DataCollection, DemoRecord[]>>;

interface AccountingSeed {
  settings: DemoRecord;
  accounts: DemoRecord[];
  parties: DemoRecord[];
  vouchers: DemoRecord[];
  invoices: DemoRecord[];
  payments: DemoRecord[];
}

interface CatalogueItem {
  sku: string;
  title: string;
  description: string;
  category: string;
  image: string;
}

let cached: DemoRecords | null = null;

export function getDemoRecords(): DemoRecords {
  if (cached) {
    return cached;
  }

  const accounting = accountingData as unknown as AccountingSeed;
  const items = itemsData as unknown as Array<DemoRecord & { sku: string }>;
  const catalogue = catalogueData as unknown as { items: CatalogueItem[] };
  const fixtures = getDashboardFixtures();

  const itemIds = items.map((item) => `item-${item.sku}`);
  const partyIds = accounting.parties.length
    ? accounting.parties.map((party) => String(party.id))
    : (fixtures.parties ?? []).map((party) => party.id);
  const accountIds = accounting.accounts.length
    ? accounting.accounts.map((account) => String(account.id))
    : (fixtures.accounts ?? []).map((account) => account.id);

  // Dashboard cards need at least one invoice dated today; the static JSON dates go stale.
  const invoices = (fixtures.invoices ?? []).map((invoice, index) => ({
    ...invoice,
    id: `demo-invoice-${index + 1}`,
    partyId: partyIds[index % partyIds.length],
    lines: invoice.lines.map((line, lineIndex) => ({
      ...line,
      itemId: itemIds[(index + lineIndex) % itemIds.length],
    })),
  }));
  const paidIndex = invoices.findIndex((invoice) => invoice.status === "paid");
  const payments = (fixtures.payments ?? []).map((payment, index) => {
    const source = invoices[paidIndex >= 0 ? paidIndex : index % invoices.length];
    return {
      ...payment,
      id: `demo-payment-${index + 1}`,
      invoiceId: source.id,
      partyId: source.partyId,
    };
  });
  const vouchers = (fixtures.vouchers ?? []).map((voucher, index) => ({
    ...voucher,
    id: `demo-voucher-${index + 1}`,
    lines: voucher.lines.map((line, lineIndex) => ({
      ...line,
      accountId: accountIds[(index + lineIndex) % accountIds.length],
    })),
  }));

  const activitySeeds = [
    { action: "invoice.create", actor: "qa.cashier@quikpack.local", uid: "demo-cashier", role: "cashier", number: invoices[0]?.number, collection: "invoices", documentId: invoices[0]?.id },
    { action: "stock.adjust", actor: "qa.admin@quikpack.local", uid: "demo-admin", role: "admin", number: "ADJ-DEMO-1", collection: "stock", documentId: "demo-stock-1" },
    { action: "auth.sign_in", actor: "qa.accountant@quikpack.local", uid: "demo-accountant", role: "accountant", number: undefined, collection: "users", documentId: undefined },
    { action: "export", actor: "qa.auditor@quikpack.local", uid: "demo-auditor", role: "auditor", number: "VAT-DEMO", collection: "reports", documentId: undefined },
  ];
  const auditLogs = activitySeeds.map((row, index) => {
    const record = {
      ...row,
      id: `demo-audit-${index + 1}`,
      companyId: MAIN_COMPANY_ID,
      at: new Date(Date.now() - index * 3_600_000).toISOString(),
      actorLower: row.actor.toLowerCase(),
      numberLower: row.number?.toLowerCase(),
      category: activityCategory(row.action),
      summary: activityLabel(row.action),
      source: "web",
      outcome: "success",
    };
    return Object.fromEntries(
      Object.entries(record).filter(([, value]) => value !== undefined),
    ) as DemoRecord;
  });

  cached = {
    settings: [accounting.settings],
    accounts: accounting.accounts,
    parties: accounting.parties,
    items: items.map((item, index) => ({ ...item, id: itemIds[index] })),
    catalogue: catalogue.items.map((item) => ({
      id: `catalogue-${item.sku}`,
      sku: item.sku,
      description: item.title,
      pack: item.description,
      category: item.category,
      image: item.image,
      source: "WhatsApp catalogue",
      resellable: true,
      sellingPriceMinor: 0,
      distributorPriceMinor: 0,
      boxPriceMinor: 0,
      priceConfirmed: false,
    })),
    stock: (fixtures.stock ?? []).map((row, index) => ({
      ...row,
      id: row.id ?? `demo-stock-${index + 1}`,
      itemId: itemIds[index % itemIds.length],
      location: "Main",
      branch: "Main",
      companyId: MAIN_COMPANY_ID,
    })),
    stockMovements: (fixtures.movements ?? []).map((row, index) => ({
      ...row,
      id: row.id ?? `demo-movement-${index + 1}`,
      itemId: itemIds[index % itemIds.length],
      location: "Main",
      branch: "Main",
      companyId: MAIN_COMPANY_ID,
    })),
    invoices,
    payments,
    vouchers,
    auditLogs,
    exchangeRates: [],
    taxRates: [],
    subscriptions: [],
    paymentRequests: [],
    dataDeletionRequests: [],
  };
  return cached;
}

export function fallbackRecords(name: DataCollection): Record<string, unknown>[] {
  return getDemoRecords()[name] ?? [];
}

export function rememberFallbackRecord(
  name: DataCollection,
  record: DemoRecord,
): void {
  const all = getDemoRecords();
  all[name] = [record, ...(all[name] ?? [])];
}
