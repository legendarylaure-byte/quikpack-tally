import { FieldValue } from "firebase-admin/firestore";
import {
  defaultActivityAction,
  defaultActivitySummary,
  logActivityAsync,
  writeActivity,
  type ActivityActor,
  type ActivityDescriptor,
} from "./activity";
import { COMPANY_COLLECTIONS, GLOBAL_COLLECTIONS, type DataCollection } from "./collections";
import { getAdminDb } from "./firebase-admin";
import {
  DEMO_FALLBACK,
  deleteFallbackRecord,
  fallbackRecords,
  firestoreQuotaHit,
  isFirestoreQuotaError,
  patchFallbackRecord,
  rememberFallbackRecord,
  requireFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import { withFirestoreReadTimeout } from "./firestore-read";
import { MAIN_COMPANY_ID } from "./permissions";

export { COMPANY_COLLECTIONS, GLOBAL_COLLECTIONS };
export type { DataCollection };

export function collectionRef(name: DataCollection) {
  const db = getAdminDb();
  return (COMPANY_COLLECTIONS as readonly string[]).includes(name)
    ? db.collection(name).doc(MAIN_COMPANY_ID).collection(name)
    : db.collection(name);
}

export function serialize<T extends Record<string, unknown>>(data: T) {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (
      value &&
      typeof value === "object" &&
      typeof (value as { toDate?: unknown }).toDate === "function"
    ) {
      result[key] = (value as { toDate: () => Date }).toDate().toISOString();
    } else {
      result[key] = value;
    }
  }
  return result;
}

type StoredRecord = Record<string, unknown> & { id: string };

interface CacheEntry {
  at: number;
  value: StoredRecord | StoredRecord[] | null;
}

const readCache = new Map<string, CacheEntry>();
// Keep the most recent successful list read per query so a transient read
// failure shows real records instead of bundled fixtures hiding new writes.
const lastGoodList = new Map<string, StoredRecord[]>();
const MASTER_COLLECTIONS = new Set<DataCollection>([
  "accounts",
  "parties",
  "items",
  "settings",
  "taxRates",
  "exchangeRates",
  "catalogue",
]);

function cachedRead<T extends StoredRecord | StoredRecord[] | null>(
  key: string,
  name: DataCollection,
  read: () => Promise<T>,
): Promise<T> {
  if (!DEMO_FALLBACK) {
    return read();
  }
  const hit = readCache.get(key);
  const ttl = MASTER_COLLECTIONS.has(name) ? 30_000 : 3_000;
  if (hit && Date.now() - hit.at < ttl) {
    return Promise.resolve(hit.value as T);
  }
  return read().then((value) => {
    readCache.set(key, { at: Date.now(), value });
    return value;
  });
}

export function invalidateDataCache(name?: DataCollection): void {
  if (!name) {
    readCache.clear();
    return;
  }
  const prefix = ":" + name + ":";
  for (const key of readCache.keys()) {
    if (key.includes(prefix)) {
      readCache.delete(key);
    }
  }
}

function toRecord(snapshot: {
  id: string;
  data: () => Record<string, unknown> | undefined;
}): StoredRecord {
  return { id: snapshot.id, ...serialize(snapshot.data() ?? {}) };
}

function canUseFallback(name: DataCollection, error?: unknown): boolean {
  if (!DEMO_FALLBACK) {
    return false;
  }
  if (error) {
    firestoreQuotaHit(error);
    console.warn(`Using local demo data for ${name}`, error);
  }
  return true;
}

function fallbackList(
  name: DataCollection,
  options?: { orderBy?: string; direction?: "asc" | "desc"; limit?: number },
): StoredRecord[] {
  let rows = fallbackRecords(name).filter((row) => row.deleted !== true);
  if (options?.orderBy) {
    const key = options.orderBy;
    const sign = options.direction === "desc" ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      const left = a[key];
      const right = b[key];
      if (left === right) {
        return 0;
      }
      if (left === undefined) {
        return 1;
      }
      if (right === undefined) {
        return -1;
      }
      return (String(left) < String(right) ? -1 : 1) * sign;
    });
  }
  if (options?.limit) {
    rows = rows.slice(0, options.limit);
  }
  return rows as StoredRecord[];
}

export async function listDocs(
  name: DataCollection,
  options?: { orderBy?: string; direction?: "asc" | "desc"; limit?: number },
): Promise<StoredRecord[]> {
  const cacheKey = `list:${name}:${JSON.stringify(options ?? {})}`;
  const fallback = () =>
    lastGoodList.get(cacheKey) ?? fallbackList(name, options);
  if (skipFirestoreReads() && canUseFallback(name)) {
    return [...fallback()];
  }
  let query = collectionRef(name) as ReturnType<typeof collectionRef>;
  if (options?.orderBy) {
    query = query.orderBy(options.orderBy, options.direction ?? "asc") as typeof query;
  }
  if (options?.limit) {
    query = query.limit(options.limit) as typeof query;
  }
  return cachedRead(
    cacheKey,
    name,
    async () => {
      try {
        const snapshot = await withFirestoreReadTimeout(query.get());
        const rows = snapshot.docs
          .filter((doc) => doc.data().deleted !== true)
          .map((doc) => toRecord(doc));
        lastGoodList.set(cacheKey, rows);
        return rows;
      } catch (error) {
        if (!canUseFallback(name, error)) {
          throw error;
        }
        return [...fallback()];
      }
    },
  );
}

export async function queryDocs(
  name: DataCollection,
  field: string,
  value: unknown,
): Promise<StoredRecord[]> {
  if (skipFirestoreReads() && canUseFallback(name)) {
    return fallbackList(name).filter((row) => row[field] === value);
  }
  return cachedRead(
    `query:${name}:${field}:${JSON.stringify(value)}`,
    name,
    async () => {
      try {
        const snapshot = await withFirestoreReadTimeout(
          collectionRef(name).where(field, "==", value).get(),
        );
        return snapshot.docs
          .filter((doc) => doc.data().deleted !== true)
          .map((doc) => toRecord(doc));
      } catch (error) {
        if (!canUseFallback(name, error)) {
          throw error;
        }
        return fallbackList(name).filter((row) => row[field] === value);
      }
    },
  );
}

export async function getDoc(
  name: DataCollection,
  id: string,
): Promise<StoredRecord | null> {
  if (skipFirestoreReads() && canUseFallback(name)) {
    return fallbackList(name).find((row) => row.id === id) ?? null;
  }
  return cachedRead(
    `get:${name}:${id}`,
    name,
    async () => {
      try {
        const snapshot = await withFirestoreReadTimeout(
          collectionRef(name).doc(id).get(),
        );
        if (!snapshot.exists || snapshot.data()?.deleted === true) {
          return null;
        }
        return toRecord(snapshot);
      } catch (error) {
        if (!canUseFallback(name, error)) {
          throw error;
        }
        return fallbackList(name).find((row) => row.id === id) ?? null;
      }
    },
  );
}

export interface ActivityWriteOptions {
  activity?: ActivityDescriptor | false;
}

type WriteUser = string | ActivityActor;

function writeActor(value: WriteUser): ActivityActor {
  return typeof value === "string" ? { uid: value } : value;
}

function activityFor(
  name: DataCollection,
  id: string,
  value: WriteUser,
  verb: "create" | "update" | "delete",
  options?: ActivityWriteOptions,
) {
  if (options?.activity === false || name === "auditLogs") {
    return null;
  }
  const descriptor = options?.activity ?? {};
  const action = descriptor.action ?? defaultActivityAction(name, verb);
  return {
    actor: writeActor(value),
    event: {
      ...descriptor,
      action,
      collection: name,
      documentId: id,
      number: descriptor.number,
      summary: descriptor.summary ?? defaultActivitySummary(action, descriptor.number),
    },
  };
}

export async function createDoc(
  name: DataCollection,
  data: Record<string, unknown>,
  uid: WriteUser,
  id?: string,
  options?: ActivityWriteOptions,
) {
  const ref = id ? collectionRef(name).doc(id) : collectionRef(name).doc();
  const companyField = (COMPANY_COLLECTIONS as readonly string[]).includes(name)
    ? { companyId: MAIN_COMPANY_ID }
    : {};
  const actor = writeActor(uid);
  const activity = activityFor(name, ref.id, uid, "create", options);
  const fallback = () => {
    if (!DEMO_FALLBACK) {
      return false;
    }
    rememberFallbackRecord(name, { id: ref.id, ...data, ...companyField });
    if (activity) {
      void logActivityAsync(activity.actor, activity.event);
    }
    invalidateDataCache(name);
    return true;
  };

  if (DEMO_FALLBACK && skipFirestoreReads()) {
    fallback();
    return ref.id;
  }
  const batch = getAdminDb().batch();
  batch.set(ref, {
    ...data,
    ...companyField,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actor.uid,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  });
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  try {
    await batch.commit();
  } catch (error) {
    if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
      throw error;
    }
    firestoreQuotaHit(error);
    fallback();
    return ref.id;
  }
  if (DEMO_FALLBACK) {
    rememberFallbackRecord(name, { id: ref.id, ...data, ...companyField });
  }
  invalidateDataCache(name);
  return ref.id;
}

export async function updateDoc(
  name: DataCollection,
  id: string,
  patch: Record<string, unknown>,
  uid: WriteUser,
  options?: ActivityWriteOptions,
) {
  const ref = collectionRef(name).doc(id);
  const actor = writeActor(uid);
  const activity = activityFor(name, id, uid, "update", options);
  const fallback = () => {
    if (!DEMO_FALLBACK) {
      return false;
    }
    requireFallbackRecord(name, id);
    patchFallbackRecord(name, id, patch);
    if (activity) {
      void logActivityAsync(activity.actor, activity.event);
    }
    invalidateDataCache(name);
    return true;
  };

  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return fallback();
  }
  const existing = await ref.get();
  if (!existing.exists || existing.data()?.deleted === true) {
    return false;
  }
  const batch = getAdminDb().batch();
  batch.set(
    ref,
    {
      ...patch,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: actor.uid,
    },
    { merge: true },
  );
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  try {
    await batch.commit();
  } catch (error) {
    if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
      throw error;
    }
    firestoreQuotaHit(error);
    return fallback();
  }
  if (DEMO_FALLBACK) {
    patchFallbackRecord(name, id, patch);
  }
  invalidateDataCache(name);
  return true;
}

export async function deleteDoc(
  name: DataCollection,
  id: string,
  uid: WriteUser,
  options?: ActivityWriteOptions,
) {
  const ref = collectionRef(name).doc(id);
  const actor = writeActor(uid);
  const activity = activityFor(name, id, uid, "delete", options);
  const fallback = () => {
    if (!DEMO_FALLBACK) {
      return false;
    }
    requireFallbackRecord(name, id);
    deleteFallbackRecord(name, id);
    if (activity) {
      void logActivityAsync(activity.actor, activity.event);
    }
    invalidateDataCache(name);
    return true;
  };

  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return fallback();
  }
  const existing = await ref.get();
  if (!existing.exists || existing.data()?.deleted === true) {
    return false;
  }
  const batch = getAdminDb().batch();
  batch.set(
    ref,
    {
      deleted: true,
      deletedAt: FieldValue.serverTimestamp(),
      deletedBy: actor.uid,
    },
    { merge: true },
  );
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  try {
    await batch.commit();
  } catch (error) {
    if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
      throw error;
    }
    firestoreQuotaHit(error);
    return fallback();
  }
  if (DEMO_FALLBACK) {
    deleteFallbackRecord(name, id);
  }
  invalidateDataCache(name);
  return true;
}

export async function getAllDataForExport(_uid: string, includeAudit = false) {
  const names: DataCollection[] = [
    ...COMPANY_COLLECTIONS,
    ...GLOBAL_COLLECTIONS,
    "vouchers",
    "invoices",
  ];
  const unique = Array.from(new Set(names)).filter(
    (name) => includeAudit || name !== "auditLogs",
  ) as DataCollection[];
  const result: Record<string, unknown[]> = {};
  for (const name of unique) {
    result[name] = await listDocs(
      name,
      name === "auditLogs" ? { orderBy: "at" } : { orderBy: "createdAt" },
    );
  }
  return result;
}
