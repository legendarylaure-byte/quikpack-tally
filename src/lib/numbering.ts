import type { Transaction } from "firebase-admin/firestore";
import { collectionRef, type DataCollection } from "./data";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  firestoreQuotaHit,
  isFirestoreQuotaError,
  skipFirestoreReads,
} from "./demo-fallback";
import { getAdminDb } from "./firebase-admin";

export interface NumberAllocator {
  read: () => Promise<number>;
  exists: (number: string) => Promise<boolean>;
  write: (value: number) => Promise<void>;
}

export function numberPeriod(date: string): string {
  return date.slice(0, 7).replace("-", "");
}

export function safePrefix(prefix: string): string {
  return prefix.replace(/[^A-Za-z0-9]/g, "").toUpperCase() || "DOC";
}

export function formatNumber(prefix: string, period: string, value: number): string {
  return `${prefix}-${period}-${String(value).padStart(4, "0")}`;
}

export function numberKey(
  collection: string,
  prefix: string,
  period: string,
): string {
  return `${collection}:${prefix}:${period}`;
}

export async function allocateNumber(
  prefix: string,
  period: string,
  allocator: NumberAllocator,
): Promise<string> {
  let current = await allocator.read();
  for (let attempt = 0; attempt < 10_000; attempt += 1) {
    const next = current + 1;
    const number = formatNumber(prefix, period, next);
    if (!(await allocator.exists(number))) {
      await allocator.write(next);
      return number;
    }
    current = next;
  }
  throw new Error("Unable to allocate a unique document number.");
}

function numberRange(prefix: string, period: string) {
  const start = `${prefix}-${period}-`;
  return { start, end: `${start}\uf8ff` };
}

function maxFromNumbers(numbers: unknown[], prefix: string, period: string): number {
  const pattern = new RegExp(`^${prefix}-${period}-(\\d+)$`);
  let max = 0;
  for (const value of numbers) {
    const match = pattern.exec(String(value ?? ""));
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return max;
}

const devCounters = new Map<string, number>();

function fallbackNextNumber(
  collection: DataCollection,
  prefix: string,
  period: string,
): Promise<string> {
  const key = numberKey(collection, prefix, period);
  if (!devCounters.has(key)) {
    devCounters.set(
      key,
      maxFromNumbers(
        fallbackRecords(collection).map((row) => row.number),
        prefix,
        period,
      ),
    );
  }
  // shortcut: dev fallback is local and non-atomic; use the Firestore counter in production.
  return allocateNumber(prefix, period, {
    read: async () => devCounters.get(key) ?? 0,
    exists: async (number) =>
      fallbackRecords(collection).some((row) => String(row.number) === number),
    write: async (value) => {
      devCounters.set(key, value);
    },
  });
}

export async function nextNumber(
  collection: DataCollection,
  prefix: string,
  date: string,
): Promise<string> {
  const period = numberPeriod(date);
  const safe = safePrefix(prefix);

  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return fallbackNextNumber(collection, safe, period);
  }

  const db = getAdminDb();
  const counterRef = db.collection("counters").doc(numberKey(collection, safe, period));

  try {
    return await db.runTransaction(async (transaction) => {
      const counter = await transaction.get(counterRef);
      const counterValue = Number(counter.data()?.value ?? 0);
      const current =
        Number.isFinite(counterValue) && counterValue >= 0
          ? counterValue
          : await maxFromTransaction(transaction, collection, safe, period);

      return allocateNumber(safe, period, {
        read: async () => current,
        exists: async (number) => {
          const snapshot = await transaction.get(
            collectionRef(collection).where("number", "==", number).limit(1),
          );
          return !snapshot.empty;
        },
        write: async (value) => {
          const updatedAt = new Date().toISOString();
          if (counter.exists) {
            transaction.update(counterRef, { value, updatedAt });
          } else {
            transaction.set(counterRef, { value, updatedAt });
          }
        },
      });
    });
  } catch (error) {
    if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
      throw error;
    }
    firestoreQuotaHit(error);
    return fallbackNextNumber(collection, safe, period);
  }
}

async function maxFromTransaction(
  transaction: Transaction,
  collection: DataCollection,
  prefix: string,
  period: string,
): Promise<number> {
  const { start, end } = numberRange(prefix, period);
  const snapshot = await transaction.get(
    collectionRef(collection).where("number", ">=", start).where("number", "<", end),
  );
  return maxFromNumbers(
    snapshot.docs.map((doc) => doc.data()?.number),
    prefix,
    period,
  );
}
