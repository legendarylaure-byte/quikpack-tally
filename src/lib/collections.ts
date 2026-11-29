import type { FeatureKey, Role } from "./permissions";

export const COMPANY_COLLECTIONS = [
  "accounts",
  "parties",
  "items",
  "vouchers",
  "invoices",
  "stock",
  "stockMovements",
  "payments",
  "settings",
  "auditLogs",
  "subscriptions",
  "paymentRequests",
  "dataDeletionRequests",
] as const;

export const GLOBAL_COLLECTIONS = ["catalogue", "exchangeRates", "taxRates"] as const;

export type DataCollection =
  | (typeof COMPANY_COLLECTIONS)[number]
  | (typeof GLOBAL_COLLECTIONS)[number];

export const GENERIC_COLLECTIONS = [
  "accounts",
  "parties",
  "items",
  "catalogue",
  "exchangeRates",
  "taxRates",
  "stock",
  "stockMovements",
  "payments",
  "settings",
  "auditLogs",
  "subscriptions",
  "paymentRequests",
  "dataDeletionRequests",
] as const;
export type GenericCollection = (typeof GENERIC_COLLECTIONS)[number];

export interface CollectionAccess {
  feature: FeatureKey;
  label: string;
  writeRoles: readonly Role[];
}

// Ledger-like collections are written only by their validated posting routes.
export const COLLECTION_ACCESS: Record<GenericCollection, CollectionAccess> = {
  accounts: { feature: "masters", label: "Chart of accounts", writeRoles: ["admin", "accountant"] },
  parties: { feature: "masters", label: "Parties", writeRoles: ["admin", "accountant"] },
  items: { feature: "masters", label: "Items & services", writeRoles: ["admin", "accountant"] },
  catalogue: { feature: "masters", label: "Catalogue", writeRoles: ["admin", "accountant"] },
  exchangeRates: { feature: "settings", label: "Exchange rates", writeRoles: ["admin", "accountant"] },
  taxRates: { feature: "settings", label: "Tax rates", writeRoles: ["admin", "accountant"] },
  stock: { feature: "inventory", label: "Stock", writeRoles: [] },
  stockMovements: { feature: "inventory", label: "Stock movements", writeRoles: [] },
  payments: { feature: "invoicing", label: "Invoice payments", writeRoles: [] },
  settings: { feature: "settings", label: "Company settings", writeRoles: ["admin"] },
  auditLogs: { feature: "audit", label: "Activity log", writeRoles: [] },
  subscriptions: { feature: "settings", label: "Subscription", writeRoles: ["admin"] },
  paymentRequests: {
    feature: "settings",
    label: "Payment proofs",
    writeRoles: ["admin", "accountant"],
  },
  dataDeletionRequests: {
    feature: "settings",
    label: "Data deletion requests",
    writeRoles: ["admin"],
  },
};

export function isGenericCollection(value: string): value is GenericCollection {
  return (GENERIC_COLLECTIONS as readonly string[]).includes(value);
}

export function canWriteGenericCollection(
  collection: GenericCollection,
  member: { admin?: boolean; role: Role },
): boolean {
  const roles = COLLECTION_ACCESS[collection].writeRoles;
  return roles.length > 0 && (member.admin === true || roles.includes(member.role));
}
