import {
  FieldValue,
  type Transaction,
  type WriteBatch,
} from "firebase-admin/firestore";
import {
  ACTION_LABELS,
  activityCategory,
  activityLabel,
} from "./activity-labels";
import type { DataCollection } from "./collections";
import {
  DEMO_FALLBACK,
  firestoreQuotaHit,
  rememberFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import { getAdminDb } from "./firebase-admin";
import { MAIN_COMPANY_ID } from "./permissions";

export {
  ACTIVITY_CATEGORIES,
  activityCategory,
  activityLabel,
  type ActivityCategory,
} from "./activity-labels";

export const AUTH_ACTIONS = [
  "auth.sign_in",
  "auth.sign_out",
  "auth.sign_in_failed",
  "auth.mfa_failed",
] as const;

export const AUTH_REASONS = [
  "invalid_credentials",
  "invalid_email",
  "user_disabled",
  "too_many_requests",
  "mfa_required",
  "mfa_invalid",
  "mfa_missing",
  "network",
  "unknown",
] as const;

const COLLECTION_NOUNS: Partial<Record<DataCollection, string>> = {
  accounts: "account",
  parties: "party",
  items: "item",
  catalogue: "catalogue",
  exchangeRates: "exchangeRate",
  taxRates: "taxRate",
  stock: "stock",
  stockMovements: "stockMovement",
  payments: "payment",
  settings: "settings",
  subscriptions: "subscription",
  paymentRequests: "paymentRequest",
  dataDeletionRequests: "privacy",
};

export interface ActivityActor {
  uid: string;
  email?: string;
  fullName?: string;
  role?: string;
}

export interface ActivityEvent {
  action: string;
  collection?: DataCollection | string;
  documentId?: string;
  number?: string;
  summary?: string;
  meta?: Record<string, unknown>;
  source?: "web" | "auth";
  outcome?: "success" | "failed";
  reason?: string;
}

export interface ActivityDescriptor {
  action?: string;
  number?: string;
  summary?: string;
  meta?: Record<string, unknown>;
  source?: "web" | "auth";
  outcome?: "success" | "failed";
  reason?: string;
}

export function actorFromUser(value: {
  uid: string;
  email?: string | null;
  fullName?: string | null;
  role?: string;
}): ActivityActor {
  return {
    uid: value.uid,
    email: value.email ?? undefined,
    fullName: value.fullName ?? undefined,
    role: value.role,
  };
}

export function isAuthAction(value: unknown): value is (typeof AUTH_ACTIONS)[number] {
  return typeof value === "string" && (AUTH_ACTIONS as readonly string[]).includes(value);
}

export function isAuthReason(value: unknown): value is (typeof AUTH_REASONS)[number] {
  return typeof value === "string" && (AUTH_REASONS as readonly string[]).includes(value);
}

export function isActivityAction(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }
  if (ACTION_LABELS[value]) {
    return true;
  }
  if (/^voucher\.[A-Za-z]+\.post$/.test(value)) {
    return true;
  }
  return /^[A-Za-z][A-Za-z0-9]*\.(create|update|delete)$/.test(value);
}

export function defaultActivityAction(
  collection: DataCollection | string,
  verb: "create" | "update" | "delete",
): string {
  if (collection === "dataDeletionRequests") {
    return verb === "create" ? "privacy.request" : `privacy.${verb}`;
  }
  const noun = COLLECTION_NOUNS[collection as DataCollection] ?? collection;
  return `${noun}.${verb}`;
}

export function defaultActivitySummary(action: string, number?: string): string {
  const suffix = number ? ` ${number}` : "";
  return `${activityLabel(action)}${suffix}`;
}

function clip(value: unknown, max: number): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const text = String(value).replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : undefined;
}

const BLOCKED_META_KEYS = new Set([
  "password",
  "ip",
  "ipaddress",
  "useragent",
  "token",
  "note",
  "notes",
]);

function compactMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) {
    return undefined;
  }
  const result: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(meta)) {
    if (
      Object.keys(result).length >= 8 ||
      BLOCKED_META_KEYS.has(key.toLowerCase()) ||
      !/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(key)
    ) {
      continue;
    }
    if (typeof raw === "string") {
      result[key] = clip(raw, 120);
    } else if (typeof raw === "number" || typeof raw === "boolean") {
      result[key] = raw;
    } else {
      continue;
    }
    if (result[key] === undefined) {
      delete result[key];
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export function buildActivity(actor: ActivityActor, event: ActivityEvent) {
  const action = isActivityAction(event.action) ? event.action : "activity.unknown";
  const actorName = clip(actor.email || actor.fullName || actor.uid, 120) ?? actor.uid;
  const number = clip(event.number, 60);
  const record: Record<string, unknown> = {
    companyId: MAIN_COMPANY_ID,
    at: FieldValue.serverTimestamp(),
    uid: clip(actor.uid, 120) ?? actor.uid,
    actor: actorName,
    actorLower: actorName.toLowerCase(),
    role: clip(actor.role, 40),
    action,
    category: activityCategory(action),
    collection: clip(event.collection, 60),
    documentId: clip(event.documentId, 120),
    number,
    numberLower: number?.toLowerCase(),
    summary: clip(event.summary, 160) ?? defaultActivitySummary(action, number),
    source: event.source ?? "web",
    outcome: event.outcome ?? "success",
    reason: clip(event.reason, 40),
    meta: compactMeta(event.meta),
  };
  if (action === "activity.unknown") {
    record.action = "activity.unknown";
  }
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined));
}

export function activityRef() {
  return getAdminDb()
    .collection("auditLogs")
    .doc(MAIN_COMPANY_ID)
    .collection("auditLogs");
}

export function writeActivity(
  target: Transaction | WriteBatch,
  actor: ActivityActor,
  event: ActivityEvent,
) {
  const ref = activityRef().doc();
  (target as WriteBatch).set(ref, buildActivity(actor, event));
  return ref;
}

export async function logActivityAsync(actor: ActivityActor, event: ActivityEvent) {
  const remember = (id: string) =>
    rememberFallbackRecord("auditLogs", {
      ...buildActivity(actor, event),
      at: new Date().toISOString(),
      id,
    });

  if (DEMO_FALLBACK && skipFirestoreReads()) {
    const id = activityRef().doc().id;
    remember(id);
    return id;
  }

  const batch = getAdminDb().batch();
  const ref = writeActivity(batch, actor, event);
  try {
    await batch.commit();
  } catch (error) {
    if (!DEMO_FALLBACK) {
      throw error;
    }
    firestoreQuotaHit(error);
    remember(ref.id);
  }
  return ref.id;
}
