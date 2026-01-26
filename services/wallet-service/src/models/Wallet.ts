/**
 * Wallet Model
 *
 * Defines TypeScript interfaces for wallet operations.
 * This provides type safety throughout the service.
 *
 * Key concepts:
 * - balance: Total money in wallet
 * - locked_balance: Money reserved for pending transactions (prevents double-spending)
 * - available_balance: balance - locked_balance (what user can actually spend)
 */

/**
 * Wallet Interface
 * Represents a wallet in the database
 */
export interface IWallet {
  id: string;
  user_id: string;
  currency: "NGN" | "USD" | "EUR" | "GBP";
  balance: number; // DECIMAL(15,2) in DB = prevents rounding errors
  locked_balance: number; // Money reserved for pending transactions
  created_at: Date;
  updated_at: Date;
}

/**
 * Calculated property for frontend
 * Available = what user can actually spend
 */
export interface IWalletResponse extends IWallet {
  available_balance: number; // balance - locked_balance
}

/**
 * Request to create a wallet
 */
export interface ICreateWalletRequest {
  currency: "NGN" | "USD" | "EUR" | "GBP";
}

/**
 * Response when transferring money
 * Contains both source and destination wallet states
 */
export interface ITransferRequest {
  to_user_id: string; // Who receives the money
  amount: number; // How much to send
  currency: "NGN" | "USD" | "EUR" | "GBP"; // Which currency
  description?: string; // What is this payment for
  reference_id?: string; // Unique ID for idempotency
}

/**
 * Transaction interface
 * Every money movement creates a transaction record
 *
 * Why immutable?
 * - Regulatory compliance (must prove every transaction)
 * - Fraud detection (analyze patterns)
 * - Dispute resolution (customer says "I didn't send this!")
 */
export interface ITransaction {
  id: string;
  wallet_id: string;
  transaction_type: "transfer" | "deposit" | "withdrawal" | "conversion";
  amount: number;
  balance_after: number; // Balance after this transaction (for history)
  status: "pending" | "completed" | "failed" | "reversed";
  from_user_id?: string; // Who sent money
  to_user_id?: string; // Who received money
  reference_id?: string; // Unique identifier (idempotency key)
  description?: string;
  metadata?: Record<string, any>; // Extra data (JSON)
  created_at: Date;
}

/**
 * Response after successful transfer
 */
export interface ITransferResponse {
  transaction_id: string;
  status: "completed" | "pending";
  from_user_id: string;
  to_user_id: string;
  amount: number;
  currency: string;
  from_wallet_state: {
    balance: number;
    locked_balance: number;
    available_balance: number;
  };
  to_wallet_state: {
    balance: number;
    available_balance: number;
  };
  timestamp: Date;
}

/**
 * Currency conversion request
 */
export interface IConversionRequest {
  from_currency: "NGN" | "USD" | "EUR" | "GBP";
  to_currency: "NGN" | "USD" | "EUR" | "GBP";
  amount: number;
}

/**
 * Currency conversion response
 */
export interface IConversionResponse {
  transaction_id: string;
  from_currency: string;
  to_currency: string;
  amount_from: number;
  amount_to: number;
  exchange_rate: number; // 1 FROM_CURRENCY = exchange_rate TO_CURRENCY
  timestamp: Date;
}

/**
 * Wallet summary (for dashboard)
 */
export interface IWalletSummary {
  total_balance_usd: number; // All wallets converted to USD
  wallets: IWalletResponse[];
  last_transaction_date: Date;
  transaction_count_last_30_days: number;
}

/**
 * Query parameters for transaction history
 */
export interface ITransactionQuery {
  currency?: string;
  limit?: number; // default: 20
  offset?: number; // default: 0
  status?: "pending" | "completed" | "failed";
  type?: "transfer" | "deposit" | "withdrawal" | "conversion";
  start_date?: Date;
  end_date?: Date;
}
