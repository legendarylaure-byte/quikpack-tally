import assert from "node:assert/strict";
import test from "node:test";
import {
  recordDateInRange,
  resolveDatePreset,
  resolveReportDateRange,
  toIsoDate,
} from "./date-range";

const now = new Date(2026, 11, 1);

test("date presets use local calendar dates", () => {
  assert.deepEqual(resolveDatePreset("today", now), { from: "2026-12-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("yesterday", now), { from: "2026-11-30", to: "2026-11-30" });
  assert.deepEqual(resolveDatePreset("last7", now), { from: "2026-11-25", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("thisMonth", now), { from: "2026-12-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("lastMonth", now), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(resolveDatePreset("last3Months", now), { from: "2026-09-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("last6Months", now), { from: "2026-06-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("last12Months", now), { from: "2025-12-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("thisYear", now), { from: "2026-01-01", to: "2026-12-01" });
  assert.deepEqual(resolveDatePreset("lastYear", now), { from: "2025-01-01", to: "2025-12-31" });
  assert.deepEqual(resolveDatePreset("all", now), {});
  assert.equal(toIsoDate(now), "2026-12-01");
});

test("custom date range preserves entered values", () => {
  assert.deepEqual(resolveReportDateRange("custom", "2026-01-01", "2026-03-31", now), {
    from: "2026-01-01",
    to: "2026-03-31",
  });
});

test("recordDateInRange includes boundaries and rejects missing dates", () => {
  const range = { from: "2026-01-01", to: "2026-01-31" };
  assert.equal(recordDateInRange("2026-01-01", range), true);
  assert.equal(recordDateInRange("2026-01-31", range), true);
  assert.equal(recordDateInRange("2025-12-31", range), false);
  assert.equal(recordDateInRange("2026-02-01", range), false);
  assert.equal(recordDateInRange(undefined, range), false);
});
