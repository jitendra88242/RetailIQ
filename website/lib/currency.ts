/**
 * RetailIQ Global Currency System & Conversion Engine
 *
 * Supported Currencies:
 * - INR (₹) — Indian Rupee (Default & Canonical Storage Currency)
 * - USD ($) — US Dollar
 *
 * Exchange Rate Benchmark:
 * Reference: Reserve Bank of India (RBI) Reference Rate (Nov 2026 Benchmark)
 * 1 USD = ₹83.25 INR
 * 1 INR = $0.012012 USD (1 / 83.25)
 *
 * Legacy Reference (for migrating historical Rossmann EUR dataset & legacy custom products):
 * 1 EUR = ₹90.25 INR
 * (Note: 90.25 / 83.25 = 1.0841 USD/EUR, aligning with the historical 1.085 USD/EUR rate)
 */

export type ActiveCurrency = "INR" | "USD";

export const CURRENCY_SYMBOLS: Record<ActiveCurrency, string> = {
  INR: "₹",
  USD: "$",
};

export const CURRENCY_NAMES: Record<ActiveCurrency, string> = {
  INR: "Indian Rupee",
  USD: "US Dollar",
};

export const EXCHANGE_RATES = {
  CANONICAL_BASE: "INR" as const,
  USD_TO_INR: 83.25,
  INR_TO_USD: 1 / 83.25,
  EUR_TO_INR: 90.25, // Used strictly for legacy dataset migration
  REFERENCE_DATE: "Nov 2026",
  REFERENCE_SOURCE: "Reserve Bank of India (RBI) Benchmark Rate (1 USD = ₹83.25)",
};

/**
 * Converts a canonical INR amount into the target display currency (INR or USD).
 */
export function convertFromCanonicalINR(amountINR: number, targetCurrency: ActiveCurrency): number {
  if (isNaN(amountINR) || amountINR === null || amountINR === undefined) return 0;
  if (targetCurrency === "INR") return amountINR;
  return amountINR / EXCHANGE_RATES.USD_TO_INR;
}

/**
 * Converts a user-entered amount in the active currency into canonical INR for storage.
 * Preserves two decimal places for currency precision.
 */
export function convertToCanonicalINR(amountInActiveCurrency: number, activeCurrency: ActiveCurrency): number {
  if (isNaN(amountInActiveCurrency) || amountInActiveCurrency === null || amountInActiveCurrency === undefined) return 0;
  if (activeCurrency === "INR") {
    return Math.round(amountInActiveCurrency * 100) / 100;
  }
  // USD -> INR
  return Math.round(amountInActiveCurrency * EXCHANGE_RATES.USD_TO_INR * 100) / 100;
}

/**
 * Formats a canonical INR amount into a localized string with the active currency symbol.
 */
export function formatMoneyFromINR(
  amountINR: number,
  currency: ActiveCurrency,
  decimals: number = 0
): string {
  const converted = convertFromCanonicalINR(amountINR, currency);
  const sym = CURRENCY_SYMBOLS[currency];

  if (currency === "INR") {
    return `${sym}${converted.toLocaleString("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  } else {
    return `${sym}${converted.toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }
}

/**
 * Converts an in-flight value between the two active currencies (e.g. while editing a form).
 */
export function convertBetweenCurrencies(
  amount: number,
  from: ActiveCurrency,
  to: ActiveCurrency
): number {
  if (isNaN(amount) || amount === null || amount === undefined) return 0;
  if (from === to) return amount;
  if (from === "INR" && to === "USD") {
    return Math.round((amount / EXCHANGE_RATES.USD_TO_INR) * 100) / 100;
  }
  // USD -> INR
  return Math.round(amount * EXCHANGE_RATES.USD_TO_INR * 100) / 100;
}

/**
 * Migrates a legacy EUR amount to canonical INR.
 */
export function legacyEURToCanonicalINR(amountEUR: number): number {
  if (isNaN(amountEUR) || amountEUR === null || amountEUR === undefined) return 0;
  return Math.round(amountEUR * EXCHANGE_RATES.EUR_TO_INR * 100) / 100;
}

