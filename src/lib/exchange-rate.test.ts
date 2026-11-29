import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeCurrency,
  parseExchangeRateResponse,
  resolveStoredExchangeRate,
} from "./exchange-rate";

test("currency input is normalized and validated", () => {
  assert.equal(normalizeCurrency(" usd "), "USD");
  assert.equal(normalizeCurrency("npr"), "NPR");
  assert.equal(normalizeCurrency("EUR"), null);
  assert.equal(normalizeCurrency(null), null);
});

test("live rate is inverted to stored GHS-base convention", () => {
  const result = parseExchangeRateResponse("USD", {
    result: "success",
    rates: { USD: 1, GHS: 11.90377 },
    time_last_update_utc: "Sun, 29 Nov 2026 00:02:31 +0000",
  });
  assert.deepEqual(result, {
    currency: "USD",
    rate: 1 / 11.90377,
    providerRate: 11.90377,
    source: "ExchangeRate-API (open access)",
    updatedAt: "Sun, 29 Nov 2026 00:02:31 +0000",
  });
});

test("base currency needs no provider call", () => {
  const result = parseExchangeRateResponse("GHS");
  assert.equal(result.currency, "GHS");
  assert.equal(result.rate, 1);
  assert.equal(result.providerRate, 1);
  assert.equal(result.source, "Base currency");
});

test("live rate response rejects unusable rates", () => {
  assert.throws(
    () => parseExchangeRateResponse("USD", { result: "error" }),
    /no usable GHS rate/i,
  );
  assert.throws(
    () => parseExchangeRateResponse("USD", { result: "success", rates: { GHS: 0 } }),
    /no usable GHS rate/i,
  );
  assert.throws(
    () => parseExchangeRateResponse("USD", { result: "success", rates: { GHS: "oops" } }),
    /no usable GHS rate/i,
  );
});

test("stored rate resolver forces GHS to 1 and validates foreign rates", () => {
  assert.equal(resolveStoredExchangeRate("GHS", 99), 1);
  assert.equal(resolveStoredExchangeRate("USD", "0.08400407"), 0.08400407);
  assert.throws(() => resolveStoredExchangeRate("USD", 0), /valid exchange rate/i);
  assert.throws(() => resolveStoredExchangeRate("USD", -1), /valid exchange rate/i);
  assert.throws(() => resolveStoredExchangeRate("USD", "oops"), /valid exchange rate/i);
});
