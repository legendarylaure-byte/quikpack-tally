import assert from "node:assert/strict";
import test from "node:test";
import { hasAdminAccess } from "./permissions";

test("admin claim or admin role grants full access", () => {
  assert.equal(hasAdminAccess({ admin: true, role: "cashier" }), true);
  assert.equal(hasAdminAccess({ admin: false, role: "admin" }), true);
});

test("non-admin roles do not grant admin access", () => {
  assert.equal(hasAdminAccess({ admin: false, role: "accountant" }), false);
  assert.equal(hasAdminAccess({ admin: false, role: null }), false);
  assert.equal(hasAdminAccess({}), false);
});
