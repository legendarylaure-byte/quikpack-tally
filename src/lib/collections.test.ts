import assert from "node:assert/strict";
import test from "node:test";
import { canWriteGenericCollection, COLLECTION_ACCESS } from "./collections";

test("ledger-like collections cannot be written through the generic API", () => {
  for (const collection of ["stock", "stockMovements", "payments"] as const) {
    assert.deepEqual(COLLECTION_ACCESS[collection].writeRoles, [], collection);
    assert.equal(
      canWriteGenericCollection(collection, { admin: true, role: "admin" }),
      false,
      collection,
    );
  }
});

test("admins can still write ordinary editable collections", () => {
  assert.equal(
    canWriteGenericCollection("accounts", { admin: true, role: "admin" }),
    true,
  );
  assert.equal(
    canWriteGenericCollection("accounts", { admin: false, role: "cashier" }),
    false,
  );
});
