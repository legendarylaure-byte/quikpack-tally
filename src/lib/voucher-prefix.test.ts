import assert from "node:assert/strict";
import test from "node:test";
import { voucherPrefix } from "./voucher-prefix";

test("voucher numbers use type-specific prefixes", () => {
  assert.equal(voucherPrefix("purchase"), "PV");
  assert.equal(voucherPrefix("payment"), "PMT");
  assert.equal(voucherPrefix("receipt"), "RV");
  assert.equal(voucherPrefix("sales"), "SV");
  assert.equal(voucherPrefix("journal"), "JV");
});
