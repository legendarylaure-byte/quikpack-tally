import assert from "node:assert/strict";
import test from "node:test";
import {
  activityCategory,
  activityLabel,
  buildActivity,
  defaultActivityAction,
  isAuthAction,
  isAuthReason,
} from "./activity";

test("auth actions and failure reasons are allowlisted", () => {
  assert.equal(isAuthAction("auth.sign_in_failed"), true);
  assert.equal(isAuthAction("auth.drop_all"), false);
  assert.equal(isAuthReason("invalid_credentials"), true);
  assert.equal(isAuthReason("wrong password"), false);
});

test("activity actions map to compact categories and labels", () => {
  assert.equal(activityCategory("auth.sign_in_failed"), "access");
  assert.equal(activityCategory("invoice.pdf"), "documents");
  assert.equal(activityCategory("invoice.pay_full"), "payments");
  assert.equal(activityLabel("voucher.purchase.post"), "Posted purchase voucher");
  assert.equal(defaultActivityAction("dataDeletionRequests", "create"), "privacy.request");
});

test("activity records cap text and drop sensitive meta", () => {
  const record = buildActivity(
    { uid: "user-1", email: "a@example.com", role: "admin" },
    {
      action: "invoice.create",
      number: "INV-0001",
      summary: "x".repeat(300),
      meta: {
        password: "secret",
        ip: "1.2.3.4",
        userAgent: "Chrome",
        notes: "private",
        lines: ["line"],
        totalMinor: 1250,
        extra: "y".repeat(200),
      },
    },
  );
  const meta = record.meta as Record<string, unknown>;

  assert.equal(String(record.summary).length, 160);
  assert.equal(record.number, "INV-0001");
  assert.equal(record.category, "invoices");
  assert.equal(meta.password, undefined);
  assert.equal(meta.ip, undefined);
  assert.equal(meta.userAgent, undefined);
  assert.equal(meta.notes, undefined);
  assert.equal(meta.lines, undefined);
  assert.equal(meta.totalMinor, 1250);
  assert.equal(String(meta.extra).length, 120);
});
