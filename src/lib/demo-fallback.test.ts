import assert from "node:assert/strict";
import test from "node:test";
import { fallbackRecords, rememberFallbackRecord } from "./demo-fallback";

test("demo fallback remembers records created while Firestore reads are blocked", () => {
  const name = `QA Fallback ${Date.now()}`;
  rememberFallbackRecord("parties", { id: "party-fallback-test", name });
  assert.ok(
    fallbackRecords("parties").some(
      (party) => party.id === "party-fallback-test" && party.name === name,
    ),
  );
});

test("demo fallback includes data dated today for the dashboard", () => {
  const today = new Date().toISOString().slice(0, 10);
  assert.ok(
    fallbackRecords("invoices").some((invoice) => invoice.date === today),
    "an invoice is dated today",
  );
  assert.ok(
    fallbackRecords("auditLogs").some((log) => String(log.at).slice(0, 10) === today),
    "an activity event is dated today",
  );
});
