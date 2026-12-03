import assert from "node:assert/strict";
import test from "node:test";
import { filterAgingReport, filterAgingRows, filterBalanceSheet } from "./report-view";

const balanceSheet = {
  assets: [
    {
      name: "Current assets",
      rows: [
        { account: { name: "Cash", type: "asset" }, balanceMinor: 500 },
        { account: { name: "Old stock", type: "asset" }, balanceMinor: 0 },
      ],
      totalMinor: 500,
    },
  ],
  liabilities: [
    {
      name: "Current liabilities",
      rows: [{ account: { name: "Payables", type: "liability" }, balanceMinor: 200 }],
      totalMinor: 200,
    },
  ],
  equity: [],
  retainedEarningsMinor: 300,
  totalAssetsMinor: 500,
  totalLiabilitiesAndEquityMinor: 500,
};

test("balance sheet filters can hide zero rows and selected account types", () => {
  const result = filterBalanceSheet(balanceSheet, {
    accountType: "asset",
    includeZero: false,
  }) as typeof balanceSheet;
  assert.equal(result.assets[0].rows.length, 1);
  assert.equal(result.liabilities.length, 0);
  assert.equal(result.totalAssetsMinor, 500);
});

test("balance sheet account search filters rows and recomputes totals", () => {
  const result = filterBalanceSheet(balanceSheet, { query: "cash" }) as typeof balanceSheet;
  assert.equal(result.assets[0].rows[0].account.name, "Cash");
  assert.equal(result.totalAssetsMinor, 500);
  const missing = filterBalanceSheet(balanceSheet, { query: "nothing" }) as typeof balanceSheet;
  assert.equal(missing.totalAssetsMinor, 0);
});

test("aging filters apply party type, bucket and overdue together", () => {
  const rows = [
    {
      type: "customer",
      buckets: { currentMinor: 100, days31To60Minor: 50, totalMinor: 150 },
    },
    { type: "customer", buckets: { currentMinor: 80, days31To60Minor: 0, totalMinor: 80 } },
    { type: "supplier", buckets: { currentMinor: 200, days31To60Minor: 20, totalMinor: 220 } },
  ];
  assert.deepEqual(
    filterAgingRows(rows, { partyType: "customer", bucket: "days31To60" }),
    [rows[0]],
  );
  assert.deepEqual(filterAgingRows(rows, { onlyOverdue: true }), [rows[0], rows[2]]);
});

test("aging report search and type filters reach nested customer and supplier rows", () => {
  const report = {
    customers: [
      { type: "customer", partyName: "Alpha Ltd", buckets: { currentMinor: 100, totalMinor: 100 } },
      { type: "customer", partyName: "Beta Ltd", buckets: { currentMinor: 50, totalMinor: 50 } },
    ],
    suppliers: [
      { type: "supplier", partyName: "Gamma Supplies", buckets: { currentMinor: 200, totalMinor: 200 } },
    ],
  };
  const searched = filterAgingReport(report, { query: "alpha" }) as typeof report;
  assert.deepEqual(searched.customers.map((row) => row.partyName), ["Alpha Ltd"]);
  assert.deepEqual(searched.suppliers, []);
  const typed = filterAgingReport(report, { partyType: "supplier" }) as typeof report;
  assert.deepEqual(typed.customers, []);
  assert.deepEqual(typed.suppliers.map((row) => row.partyName), ["Gamma Supplies"]);
});
