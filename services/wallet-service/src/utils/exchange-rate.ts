/**
 * Exchange Rate Service
 *
 * Handles currency conversions using external APIs
 *
 * In production: Integrate with real APIs like Open Exchange Rates, Fixer.io
 * For now: Hardcoded rates for development/testing
 */

/**
 * Exchange rates relative to USD (1 USD = X in local currency)
 * These are sample rates - in production, fetch from API every hour
 */
const EXCHANGE_RATES: Record<string, number> = {
  USD: 1.0,
  NGN: 1230.5, // 1 USD = 1,230.50 NGN (example)
  EUR: 0.92, // 1 USD = 0.92 EUR
  GBP: 0.79, // 1 USD = 0.79 GBP
};

/**
 * Minimum and maximum transaction limits per currency
 * Prevents mistakes (sending 1,000,000 instead of 100)
 */
const TRANSACTION_LIMITS: Record<string, { min: number; max: number }> = {
  NGN: { min: 1000, max: 50000000 }, // 1k - 50m NGN
  USD: { min: 1, max: 100000 }, // $1 - $100k
  EUR: { min: 1, max: 100000 }, // €1 - €100k
  GBP: { min: 1, max: 100000 }, // £1 - £100k
};

/**
 * ExchangeRateService
 * Utility class for currency operations
 */
export class ExchangeRateService {
  /**
   * Get exchange rate between two currencies
   *
   * Formula:
   * amount_in_target = amount_in_source * (rate_target_usd / rate_source_usd)
   *
   * Example:
   * Convert 100 USD to NGN:
   * 100 * (1230.50 / 1.0) = 123,050 NGN
   */
  static getRate(
    fromCurrency: string,
    toCurrency: string,
  ): { rate: number; fromRate: number; toRate: number } {
    const fromRate = EXCHANGE_RATES[fromCurrency];
    const toRate = EXCHANGE_RATES[toCurrency];

    if (!fromRate || !toRate) {
      throw new Error(`Unsupported currency: ${fromCurrency} or ${toCurrency}`);
    }

    // Calculate conversion rate
    const rate = toRate / fromRate;

    return { rate, fromRate, toRate };
  }

  /**
   * Convert amount from one currency to another
   * Returns the converted amount rounded to 2 decimal places
   */
  static convert(
    amount: number,
    fromCurrency: string,
    toCurrency: string,
  ): number {
    if (fromCurrency === toCurrency) {
      return amount;
    }

    const { rate } = this.getRate(fromCurrency, toCurrency);
    const converted = amount * rate;

    // Round to 2 decimal places (prevent floating point errors)
    return Math.round(converted * 100) / 100;
  }

  /**
   * Validate amount is within transaction limits
   */
  static validateTransactionAmount(
    amount: number,
    currency: string,
  ): { valid: boolean; error?: string } {
    const limits = TRANSACTION_LIMITS[currency];

    if (!limits) {
      return { valid: false, error: `Unsupported currency: ${currency}` };
    }

    if (amount < limits.min) {
      return {
        valid: false,
        error: `Minimum transaction is ${limits.min} ${currency}`,
      };
    }

    if (amount > limits.max) {
      return {
        valid: false,
        error: `Maximum transaction is ${limits.max} ${currency}`,
      };
    }

    return { valid: true };
  }

  /**
   * Get transaction limits for a currency
   */
  static getTransactionLimits(
    currency: string,
  ): { min: number; max: number } | null {
    return TRANSACTION_LIMITS[currency] || null;
  }

  /**
   * Get all supported currencies
   */
  static getSupportedCurrencies(): string[] {
    return Object.keys(EXCHANGE_RATES);
  }
}
