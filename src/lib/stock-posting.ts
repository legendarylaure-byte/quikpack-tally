import { FieldValue } from "firebase-admin/firestore";
import { logActivityAsync, writeActivity, type ActivityActor } from "./activity";
import { createDoc, queryDocs, updateDoc, collectionRef } from "./data";
import { isIsoDate } from "./api-body";
import {
  DEMO_FALLBACK,
  skipFirestoreReads,
} from "./demo-fallback";
import type { VoucherItemLine } from "./domain";
import { getAdminDb } from "./firebase-admin";
import { MAIN_COMPANY_ID } from "./permissions";

export class StockPostingError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
  }
}

export interface StockMovementInput {
  itemId: string;
  location: string;
  direction: "in" | "out";
  quantity: number;
  unitCostMinor: number;
  date: string;
  reference?: string;
  reason?: string;
  branch?: string;
  batch?: string;
  expiryDate?: string;
}

export function validateStockMovement(value: unknown): StockMovementInput {
  if (!value || typeof value !== "object") {
    throw new StockPostingError("Invalid stock movement.");
  }
  const raw = value as Record<string, unknown>;
  const itemId = String(raw.itemId ?? "").trim();
  const location = String(raw.location ?? "Main").trim() || "Main";
  const direction = String(raw.direction ?? "");
  const quantity = Number(raw.quantity ?? 0);
  const unitCostMinor = Number(raw.unitCostMinor ?? 0);

  if (!itemId) {
    throw new StockPostingError("Choose an item and location.");
  }
  if (direction !== "in" && direction !== "out") {
    throw new StockPostingError("Choose a stock direction.");
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new StockPostingError("Quantity must be a whole number above zero.");
  }
  if (!Number.isInteger(unitCostMinor) || unitCostMinor < 0) {
    throw new StockPostingError("Enter a valid unit cost.");
  }
  if (!isIsoDate(raw.date)) {
    throw new StockPostingError("Enter a valid date.");
  }

  return {
    itemId,
    location,
    direction,
    quantity,
    unitCostMinor,
    date: String(raw.date),
    reference: String(raw.reference ?? "Manual adjustment"),
    reason: String(raw.reason ?? ""),
    branch: String(raw.branch ?? "Main").slice(0, 100),
    batch: String(raw.batch ?? "").slice(0, 100),
    ...(isIsoDate(raw.expiryDate) ? { expiryDate: String(raw.expiryDate) } : {}),
  };
}

export function applyStockMovement(
  currentQuantity: number,
  currentCostMinor: number,
  input: Pick<StockMovementInput, "direction" | "quantity" | "unitCostMinor" | "location">,
): { quantity: number; unitCostMinor: number } {
  if (input.direction === "out" && input.quantity > currentQuantity) {
    throw new StockPostingError(
      `Only ${currentQuantity} units are available at ${input.location}.`,
    );
  }
  const quantity =
    input.direction === "in"
      ? currentQuantity + input.quantity
      : currentQuantity - input.quantity;
  const unitCostMinor =
    input.direction === "in" && quantity > 0
      ? Math.round(
          (currentQuantity * currentCostMinor + input.quantity * input.unitCostMinor) /
            quantity,
        )
      : currentCostMinor;
  return { quantity, unitCostMinor };
}

export async function postStockMovement(input: StockMovementInput, actor: ActivityActor) {
  // shortcut: dev fallback is non-atomic; production always uses the transaction below.
  if (DEMO_FALLBACK && skipFirestoreReads()) {
    return postStockMovementFallback(input, actor);
  }

  const uid = actor.uid;
  const movementRef = collectionRef("stockMovements").doc();
  return getAdminDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(
      collectionRef("stock").where("itemId", "==", input.itemId).limit(50),
    );
    const existing = snapshot.docs.find(
      (doc) => String(doc.data().location ?? "Main") === input.location,
    );
    const current = (existing?.data() ?? {}) as Record<string, unknown>;
    const { quantity: newQuantity, unitCostMinor: newCost } = applyStockMovement(
      Number(current.quantity ?? 0),
      Number(current.unitCostMinor ?? 0),
      input,
    );

    transaction.set(movementRef, {
      ...input,
      companyId: MAIN_COMPANY_ID,
      createdAt: FieldValue.serverTimestamp(),
      createdBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: uid,
    });
    writeActivity(transaction, actor, {
      action: "stock.adjust",
      collection: "stockMovements",
      documentId: movementRef.id,
      number: input.reference,
      summary: `${input.direction === "in" ? "Stock in" : "Stock out"} · ${input.reference ?? "Manual adjustment"}`,
      meta: {
        itemId: input.itemId,
        location: input.location,
        quantity: input.quantity,
        direction: input.direction,
      },
    });

    const stockRef = existing?.ref ?? collectionRef("stock").doc();
    transaction.set(
      stockRef,
      {
        ...current,
        itemId: input.itemId,
        location: input.location,
        quantity: newQuantity,
        unitCostMinor: newCost,
        reorderLevel: Number(current.reorderLevel ?? 0),
        companyId: MAIN_COMPANY_ID,
        ...(existing
          ? {}
          : {
              createdAt: FieldValue.serverTimestamp(),
              createdBy: uid,
            }),
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: uid,
      },
      { merge: true },
    );
    return { id: movementRef.id, quantity: newQuantity };
  });
}

async function postStockMovementFallback(input: StockMovementInput, actor: ActivityActor) {
  const existingStock = (await queryDocs("stock", "itemId", input.itemId)).filter(
    (doc) => String(doc.location ?? "Main") === input.location,
  );
  const current = existingStock[0];
  const { quantity: newQuantity, unitCostMinor: newCost } = applyStockMovement(
    Number(current?.quantity ?? 0),
    Number(current?.unitCostMinor ?? 0),
    input,
  );

  const movementId = await createDoc("stockMovements", { ...input }, actor, undefined, {
    activity: false,
  });
  if (current) {
    await updateDoc(
      "stock",
      current.id,
      {
        quantity: newQuantity,
        unitCostMinor: newCost,
        reorderLevel: Number(current.reorderLevel ?? 0),
      },
      actor,
      { activity: false },
    );
  } else {
    await createDoc(
      "stock",
      {
        itemId: input.itemId,
        location: input.location,
        quantity: newQuantity,
        unitCostMinor: input.direction === "in" ? input.unitCostMinor : 0,
        reorderLevel: 0,
        branch: input.branch ?? "Main",
        batch: input.batch ?? "",
        ...(input.expiryDate ? { expiryDate: input.expiryDate } : {}),
      },
      actor,
      undefined,
      { activity: false },
    );
  }
  await logActivityAsync(actor, {
    action: "stock.adjust",
    collection: "stockMovements",
    documentId: movementId,
    number: input.reference,
    summary: `${input.direction === "in" ? "Stock in" : "Stock out"} · ${input.reference ?? "Manual adjustment"}`,
    meta: {
      itemId: input.itemId,
      location: input.location,
      quantity: input.quantity,
      direction: input.direction,
    },
  });

  return { id: movementId, quantity: newQuantity };
}

export function voucherStockMovement(
  line: VoucherItemLine,
  reference: string,
  date: string,
): StockMovementInput {
  return {
    itemId: line.itemId,
    location: line.location,
    direction: line.direction,
    quantity: line.quantity,
    unitCostMinor: line.unitCostMinor,
    date,
    reference,
    reason: line.description ?? "",
  };
}
