import accountingData from "../../scripts/demo-accounting-data.json";
import catalogueData from "../../scripts/whatsapp-catalog.json";
import itemsData from "../../scripts/demo-items.json";
import { activityCategory, activityLabel } from "./activity-labels";
import type { DataCollection } from "./collections";
import { getDashboardFixtures } from "./dashboard.fixtures";
import { ServiceUnavailableError } from "./errors";
import { DEMO_FIXTURE_MODE, DEMO_MODE } from "./demo-mode";
import { MAIN_COMPANY_ID } from "./permissions";

export { demoMembershipForEmail } from "./demo-members";

// Development-only safety net: the shared dev Firestore project can hit its read quota.
// Firestore reads win first; fixtures are used only after a real read error.
export const DEMO_FALLBACK = DEMO_MODE;

// Firestore client retries each quota-blocked read for ~20s. Remember the outage briefly
// so one dev page load does not repeat that delay for every request.
let quotaHitAt = 0;
export function isFirestoreQuotaError(error: unknown): boolean {
  return Number((error as { code?: unknown } | null)?.code) === 8;
}
export function firestoreQuotaHit(error: unknown): void {
  if (isFirestoreQuotaError(error)) {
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
  const today = new Date().toISOString().slice(0, 10);
  const dueDate = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

  // Keep accounting JSON semantics intact. Only refresh demo dates and item IDs so
  // aging/dashboard cards stay useful without breaking ledger references.
  const invoices: DemoRecord[] = accounting.invoices.map((invoice, index) => ({
    ...invoice,
    ...(index === 0 ? { date: today, dueDate } : {}),
  }));
  const demoVoucherIds = new Set([
    "voucher-everpack-purchase",
    "voucher-everpack-payment",
  ]);
  const vouchers = accounting.vouchers.map((voucher) => {
    if (!demoVoucherIds.has(String(voucher.id))) {
      return voucher;
    }
    const itemLines = Array.isArray(voucher.itemLines)
      ? (voucher.itemLines as DemoRecord[]).map((line, index) => ({
          ...line,
          itemId: itemIds[index] ?? itemIds[0] ?? "item-40CC",
        }))
      : [];
    return {
      ...voucher,
      date: today,
      ...(itemLines.length ? { itemLines } : {}),
    };
  });
  const payments = accounting.payments;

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
      actorLower: String(row.actor).toLowerCase(),
      numberLower: row.number === undefined ? undefined : String(row.number).toLowerCase(),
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

export function fallbackRecordExists(name: DataCollection, id: string): boolean {
  return fallbackRecords(name).some(
    (row) => row.id === id && row.deleted !== true,
  );
}

export function requireFallbackRecord(name: DataCollection, id: string): void {
  if (!fallbackRecordExists(name, id)) {
    throw new ServiceUnavailableError();
  }
}

export function rememberFallbackRecord(
  name: DataCollection,
  record: DemoRecord,
): void {
  const all = getDemoRecords();
  all[name] = [record, ...(all[name] ?? []).filter((row) => row.id !== record.id)];
}

export function patchFallbackRecord(
  name: DataCollection,
  id: string,
  patch: Record<string, unknown>,
): void {
  const all = getDemoRecords();
  const existing = (all[name] ?? []).find((row) => row.id === id);
  if (existing) {
    Object.assign(existing, patch);
  }
}

export function deleteFallbackRecord(name: DataCollection, id: string): void {
  patchFallbackRecord(name, id, { deleted: true });
}
