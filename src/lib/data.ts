import { FieldValue } from "firebase-admin/firestore";
import {
  defaultActivityAction,
  defaultActivitySummary,
  writeActivity,
  type ActivityActor,
  type ActivityDescriptor,
} from "./activity";
import { COMPANY_COLLECTIONS, GLOBAL_COLLECTIONS, type DataCollection } from "./collections";
import { getAdminDb } from "./firebase-admin";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  firestoreQuotaHit,
  skipFirestoreReads,
} from "./demo-fallback";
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
  if (skipFirestoreReads() && canUseFallback(name)) {
    return fallbackList(name, options);
  }
  let query = collectionRef(name) as ReturnType<typeof collectionRef>;
  if (options?.orderBy) {
    query = query.orderBy(options.orderBy, options.direction ?? "asc") as typeof query;
  }
  if (options?.limit) {
    query = query.limit(options.limit) as typeof query;
  }
  try {
    const snapshot = await query.get();
    return snapshot.docs
      .filter((doc) => doc.data().deleted !== true)
      .map((doc) => toRecord(doc));
  } catch (error) {
    if (!canUseFallback(name, error)) {
      throw error;
    }
    return fallbackList(name, options);
  }
}

export async function queryDocs(
  name: DataCollection,
  field: string,
  value: unknown,
): Promise<StoredRecord[]> {
  if (skipFirestoreReads() && canUseFallback(name)) {
    return fallbackList(name).filter((row) => row[field] === value);
  }
  try {
    const snapshot = await collectionRef(name).where(field, "==", value).get();
    return snapshot.docs
      .filter((doc) => doc.data().deleted !== true)
      .map((doc) => toRecord(doc));
  } catch (error) {
    if (!canUseFallback(name, error)) {
      throw error;
    }
    return fallbackList(name).filter((row) => row[field] === value);
  }
}

export async function getDoc(
  name: DataCollection,
  id: string,
): Promise<StoredRecord | null> {
  if (skipFirestoreReads() && canUseFallback(name)) {
    return fallbackList(name).find((row) => row.id === id) ?? null;
  }
  try {
    const snapshot = await collectionRef(name).doc(id).get();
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
  const batch = getAdminDb().batch();
  batch.set(ref, {
    ...data,
    ...companyField,
    createdAt: FieldValue.serverTimestamp(),
    createdBy: actor.uid,
    updatedAt: FieldValue.serverTimestamp(),
    updatedBy: actor.uid,
  });
  const activity = activityFor(name, ref.id, uid, "create", options);
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  await batch.commit();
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
  const existing = await ref.get();
  if (!existing.exists || existing.data()?.deleted === true) {
    return false;
  }
  const actor = writeActor(uid);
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
  const activity = activityFor(name, id, uid, "update", options);
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  await batch.commit();
  return true;
}

export async function deleteDoc(
  name: DataCollection,
  id: string,
  uid: WriteUser,
  options?: ActivityWriteOptions,
) {
  const ref = collectionRef(name).doc(id);
  const existing = await ref.get();
  if (!existing.exists || existing.data()?.deleted === true) {
    return false;
  }
  const actor = writeActor(uid);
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
  const activity = activityFor(name, id, uid, "delete", options);
  if (activity) {
    writeActivity(batch, activity.actor, activity.event);
  }
  await batch.commit();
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
