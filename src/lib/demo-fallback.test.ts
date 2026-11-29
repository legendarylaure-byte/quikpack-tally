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
