import {
  FieldValue,
  type DocumentReference,
  type Transaction,
} from "firebase-admin/firestore";
import { writeActivity, type ActivityActor } from "./activity";
import { collectionRef, invalidateDataCache } from "./data";
import {
  DEMO_FALLBACK,
  fallbackRecords,
  firestoreQuotaHit,
  isFirestoreQuotaError,
  rememberFallbackRecord,
  skipFirestoreReads,
} from "./demo-fallback";
import type { Voucher, VoucherItemLine } from "./domain";
import { getAdminDb } from "./firebase-admin";
import { MAIN_COMPANY_ID } from "./permissions";
import {
  applyStockMovement,
  StockPostingError,
  voucherStockMovement,
} from "./stock-posting";

type NewVoucher = Omit<Voucher, "id">;

export interface StockState {
  ref: DocumentReference;
  data: Record<string, unknown>;
  quantity: number;
  unitCostMinor: number;
  reorderLevel: number;
  exists: boolean;
}

function stockKey(line: VoucherItemLine): string {
  return `${line.itemId}::${line.location}`;
}

async function loadStock(
  transaction: Transaction,
  line: VoucherItemLine,
): Promise<StockState> {
  const snapshot = await transaction.get(
    collectionRef("stock").where("itemId", "==", line.itemId).limit(50),
  );
  const existing = snapshot.docs.find(
    (doc) => String(doc.data().location ?? "Main") === line.location,
  );
  const data = (existing?.data() ?? {}) as Record<string, unknown>;
  return {
    ref: existing?.ref ?? collectionRef("stock").doc(),
    data,
    quantity: Number(data.quantity ?? 0),
    unitCostMinor: Number(data.unitCostMinor ?? 0),
    reorderLevel: Number(data.reorderLevel ?? 0),
    exists: Boolean(existing),
  };
}

export function applyStockLine(state: StockState, line: VoucherItemLine) {
  if (line.direction === "out" && line.quantity > state.quantity) {
    throw new StockPostingError(
      `Only ${state.quantity} units are available at ${line.location}.`,
    );
  }
  const quantity =
    line.direction === "in"
      ? state.quantity + line.quantity
      : state.quantity - line.quantity;
  const unitCostMinor =
    line.direction === "in" && quantity > 0
      ? Math.round(
          (state.quantity * state.unitCostMinor + line.quantity * line.unitCostMinor) /
            quantity,
        )
      : state.unitCostMinor;
  state.quantity = quantity;
  state.unitCostMinor = unitCostMinor;
}

export async function writeVoucherWithStock(
  voucher: NewVoucher,
  itemLines: VoucherItemLine[],
  actor: ActivityActor,
  sourceVoucherId?: string,
  guard?: (transaction: Transaction) => Promise<void>,
) {
  const db = getAdminDb();
  const voucherRef = collectionRef("vouchers").doc();
  const uid = actor.uid;
  const action = sourceVoucherId ? "voucher.reverse" : `voucher.${voucher.type}.post`;

  if (!DEMO_FALLBACK || !skipFirestoreReads()) {
    try {
      await db.runTransaction(async (transaction) => {
        if (guard) {
          await guard(transaction);
        }
        const states = new Map<string, StockState>();
        for (const line of itemLines) {
          const key = stockKey(line);
          let state = states.get(key);
          if (!state) {
            state = await loadStock(transaction, line);
            states.set(key, state);
          }
          applyStockLine(state, line);
        }

        transaction.set(voucherRef, {
          ...voucher,
          companyId: MAIN_COMPANY_ID,
          createdAt: FieldValue.serverTimestamp(),
          createdBy: uid,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: uid,
        });
        writeActivity(transaction, actor, {
          action,
          collection: "vouchers",
          documentId: voucherRef.id,
          number: voucher.number,
          summary: sourceVoucherId
            ? `Reversed voucher ${sourceVoucherId} with ${voucher.number}`
            : `Posted ${voucher.type} voucher ${voucher.number}`,
          meta: {
            type: voucher.type,
            totalMinor: voucher.totalDebitMinor,
            lines: (voucher.lines ?? []).length,
            stockMovements: itemLines.length,
          },
        });

        for (const line of itemLines) {
          const movementRef = collectionRef("stockMovements").doc();
          const movement = voucherStockMovement(
            line,
            `Voucher ${voucher.number}`,
            voucher.date,
          );
          transaction.set(movementRef, {
            ...movement,
            companyId: MAIN_COMPANY_ID,
            createdAt: FieldValue.serverTimestamp(),
            createdBy: uid,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: uid,
          });
          const state = states.get(stockKey(line));
          if (!state) {
            continue;
          }
          transaction.set(
            state.ref,
            {
              ...state.data,
              itemId: line.itemId,
              location: line.location,
              quantity: state.quantity,
              unitCostMinor: state.unitCostMinor,
              reorderLevel: state.reorderLevel,
              companyId: MAIN_COMPANY_ID,
              ...(state.exists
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
        }

        if (sourceVoucherId) {
          const sourceRef = collectionRef("vouchers").doc(sourceVoucherId);
          transaction.update(sourceRef, {
            status: "reversed",
            reversedBy: voucherRef.id,
            updatedAt: FieldValue.serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    } catch (error) {
      if (!DEMO_FALLBACK || !isFirestoreQuotaError(error)) {
        throw error;
      }
      // shortcut: quota-blocked demo vouchers live only in memory, upgrade when Firestore is on Blaze.
      firestoreQuotaHit(error);
    }
  }

  if (DEMO_FALLBACK) {
    rememberFallbackRecord("vouchers", {
      id: voucherRef.id,
      ...voucher,
      createdAt: voucher.date,
      createdBy: uid,
    });
    for (const [index, line] of itemLines.entries()) {
      const stock = fallbackRecords("stock").find(
        (row) =>
          String(row.itemId) === line.itemId &&
          String(row.location ?? "Main") === line.location,
      );
      if (!stock) {
        continue;
      }
      // shortcut: quota-blocked demo stock lives in memory, upgrade when Firestore is on Blaze.
      Object.assign(
        stock,
        applyStockMovement(
          Number(stock.quantity ?? 0),
          Number(stock.unitCostMinor ?? 0),
          line,
        ),
      );
      rememberFallbackRecord("stockMovements", {
        id: `demo-movement-${voucherRef.id}-${index}`,
        ...voucherStockMovement(line, `Voucher ${voucher.number}`, voucher.date),
        companyId: MAIN_COMPANY_ID,
        createdAt: voucher.date,
        createdBy: uid,
        updatedAt: voucher.date,
        updatedBy: uid,
      });
    }
  }
  invalidateDataCache("vouchers");
  invalidateDataCache("stock");
  invalidateDataCache("stockMovements");
  return { id: voucherRef.id };
}
