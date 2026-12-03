import assert from "node:assert/strict";
import test from "node:test";
import { filterSmartSearch, highlightSegments, matchesSmartSearch } from "./smart-search";

const rows = [
  { name: "Ama Serwaa", phone: "024 412 3456", tin: "C-0068105959" },
  { name: "Everpack 40CC", phone: "0201112233", tin: "T-999" },
];

test("smart search matches words, numbers and punctuation-insensitive values", () => {
  assert.equal(matchesSmartSearch(rows[0], "ama"), true);
  assert.equal(matchesSmartSearch(rows[0], "0244 123 456"), true);
  assert.equal(matchesSmartSearch(rows[0], "024-412-3456"), true);
  assert.equal(matchesSmartSearch(rows[0], "C0068105959"), true);
  assert.equal(matchesSmartSearch(rows[0], "Ama Serwaa"), true);
  assert.equal(matchesSmartSearch(rows[1], "ama"), false);
});

test("smart search requires every term and supports arbitrary keyboard characters", () => {
  assert.equal(matchesSmartSearch(rows[0], "ama 024"), true);
  assert.equal(matchesSmartSearch(rows[0], "ama kumasi"), false);
  assert.equal(matchesSmartSearch("Invoice #INV/2026-1", "inv/2026"), true);
  assert.equal(matchesSmartSearch("Invoice #INV/2026-1", "#inv"), true);
});

test("filterSmartSearch returns all rows for an empty query", () => {
  assert.deepEqual(filterSmartSearch(rows, "  "), rows);
  assert.deepEqual(
    filterSmartSearch(rows, "40cc", (row) => row.name).map((row) => row.name),
    ["Everpack 40CC"],
  );
});

test("item-code search ignores spacing and case in long names", () => {
  const name = "RA 90 225X128MM 1X500PCS";
  assert.equal(matchesSmartSearch(name, "RA 90 225X128MM 1X500PCS"), true);
  assert.equal(matchesSmartSearch(name, "ra90 225x128 mm 1x500 pcs"), true);
  assert.equal(matchesSmartSearch(name, "225X128"), true);
  assert.equal(matchesSmartSearch(name, "ZZ 999"), false);
});

test("highlightSegments marks direct and compact matches", () => {
  const direct = highlightSegments("024 412 3456", "412");
  assert.equal(direct.filter((segment) => segment.match).map((segment) => segment.text).join(""), "412");
  const compact = highlightSegments("024 412 3456", "0244123456");
  assert.equal(compact.filter((segment) => segment.match).map((segment) => segment.text).join(""), "024 412 3456");
});
