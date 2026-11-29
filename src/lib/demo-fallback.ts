import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getDashboardFixtures } from "./dashboard.fixtures";
import type { DataCollection } from "./collections";

export { demoMembershipForEmail } from "./demo-members";

// Development-only safety net: the shared dev Firestore project can hit its read quota.
// Real reads always win; this is used only when a read throws.
export const DEMO_FALLBACK = process.env.NODE_ENV === "development";

// Firestore client retries each quota-blocked read for ~20s. Remember the outage briefly
// so one dev page load does not repeat that delay for every request.
let quotaHitAt = 0;
export function firestoreQuotaHit(error: unknown): void {
  if ((error as { code?: number }).code === 8) {
    quotaHitAt = Date.now();
  }
}
export function skipFirestoreReads(): boolean {
  return DEMO_FALLBACK && Date.now() - quotaHitAt < 60_000;
}

type DemoRecord = Record<string, unknown> & { id: string };

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8"));
}

let cached: Partial<Record<DataCollection, DemoRecord[]>> | null = null;

function records(): Partial<Record<DataCollection, DemoRecord[]>> {
  if (cached) {
    return cached;
  }

  const accounting = readJson("scripts/demo-accounting-data.json") as {
    settings: DemoRecord;
    accounts: DemoRecord[];
    parties: DemoRecord[];
    vouchers: DemoRecord[];
    invoices: DemoRecord[];
    payments: DemoRecord[];
  };
  const items = readJson("scripts/demo-items.json") as Array<DemoRecord & { sku: string }>;
  const catalogue = readJson("scripts/whatsapp-catalog.json") as {
    items: Array<{ sku: string; title: string; description: string; category: string; image: string }>;
  };
  const fixtures = getDashboardFixtures();

  const itemIds = items.map((item) => `item-${item.sku}`);
  const result: Partial<Record<DataCollection, DemoRecord[]>> = {
    accounts: accounting.accounts,
    parties: accounting.parties,
    vouchers: accounting.vouchers,
    invoices: accounting.invoices,
    payments: accounting.payments,
    settings: [accounting.settings],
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
      id: row.id ?? `demo-stock-${index}`,
      itemId: itemIds[index % itemIds.length],
      location: "Main",
      branch: "Main",
    })),
    stockMovements: (fixtures.movements ?? []).map((row, index) => ({
      ...row,
      id: row.id ?? `demo-movement-${index}`,
      itemId: itemIds[index % itemIds.length],
      location: "Main",
      branch: "Main",
    })),
    auditLogs: [],
    exchangeRates: [],
    taxRates: [],
    subscriptions: [],
    paymentRequests: [],
    dataDeletionRequests: [],
  };
  cached = result;
  return result;
}

export function fallbackRecords(name: DataCollection): Record<string, unknown>[] {
  return records()[name] ?? [];
}

export function rememberFallbackRecord(
  name: DataCollection,
  record: DemoRecord,
): void {
  const all = records();
  all[name] = [record, ...(all[name] ?? [])];
}
