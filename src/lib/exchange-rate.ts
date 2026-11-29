import { CURRENCIES } from "./constants";
import type { Currency } from "./domain";

export interface LiveExchangeRate {
  currency: Currency;
  // Stored convention: units of `currency` per 1 GHS. convertToGhs() divides by this.
  rate: number;
  // Provider convention: GHS per 1 unit of `currency`. Used only for display.
  providerRate: number;
  source: string;
  updatedAt: string;
}

export function normalizeCurrency(value: unknown): Currency | null {
  if (typeof value !== "string") {
    return null;
  }
  const currency = value.trim().toUpperCase();
  return CURRENCIES.includes(currency as Currency) ? (currency as Currency) : null;
}

export function resolveStoredExchangeRate(
  currency: Currency,
  value: unknown,
): number {
  if (currency === "GHS") {
    return 1;
  }
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error("Enter a valid exchange rate.");
  }
  return rate;
}

export function parseExchangeRateResponse(
  currency: Currency,
  payload: unknown = {},
): LiveExchangeRate {
  if (currency === "GHS") {
    return {
      currency,
      rate: 1,
      providerRate: 1,
      source: "Base currency",
      updatedAt: new Date().toISOString(),
    };
  }

  if (!payload || typeof payload !== "object") {
    throw new Error("Rate provider returned an invalid response.");
  }
  const data = payload as {
    result?: unknown;
    rates?: unknown;
    time_last_update_utc?: unknown;
  };
  const rates =
    data.rates && typeof data.rates === "object"
      ? (data.rates as Record<string, unknown>)
      : {};
  const providerRate = Number(rates.GHS);
  const rate = 1 / providerRate;

  if (
    data.result !== "success" ||
    !Number.isFinite(providerRate) ||
    providerRate <= 0 ||
    !Number.isFinite(rate) ||
    rate <= 0
  ) {
    throw new Error("Rate provider returned no usable GHS rate.");
  }

  return {
    currency,
    rate,
    providerRate,
    source: "ExchangeRate-API (open access)",
    updatedAt:
      typeof data.time_last_update_utc === "string"
        ? data.time_last_update_utc
        : new Date().toISOString(),
  };
}
