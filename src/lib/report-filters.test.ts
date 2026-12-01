import assert from "node:assert/strict";
import test from "node:test";
import { filterReportRecords, parseReportFilters, reportDateRange } from "./report-filters";

test("report filters accept valid ISO dates and ignore invalid values", () => {
  const params = new URLSearchParams(
    "from=2026-01-01&to=2026-01-31&asOf=2026-01-31&partyId=p1&type=purchase&minAmount=10.50",
  );
  const filters = parseReportFilters(params);
  assert.equal(filters.from, "2026-01-01");
  assert.equal(filters.asOf, "2026-01-31");
  assert.equal(filters.partyId, "p1");
  assert.equal(filters.type, "purchase");
  assert.equal(filters.minMinor, 1050);

  const invalid = parseReportFilters(new URLSearchParams("from=nope&minAmount=abc"));
  assert.equal(invalid.from, undefined);
  assert.equal(invalid.minMinor, undefined);
});

test("as-of date overrides the range end", () => {
  assert.deepEqual(
    reportDateRange({ from: "2026-01-01", to: "2026-03-31", asOf: "2026-02-01" }),
    { from: "2026-01-01", to: "2026-02-01" },
  );
});

test("record filters apply date, party, item and type together", () => {
  const rows = [
    { date: "2026-01-15", partyId: "p1", type: "purchase", itemId: "i1" },
    { date: "2026-02-15", partyId: "p1", type: "purchase", itemId: "i1" },
    { date: "2026-01-20", partyId: "p2", type: "purchase", itemId: "i1" },
  ];
  assert.deepEqual(
    filterReportRecords(rows, {
      from: "2026-01-01",
      to: "2026-01-31",
      partyId: "p1",
      type: "purchase",
      itemId: "i1",
    }),
    [rows[0]],
  );
});
