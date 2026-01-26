/**
 * Wallet Service
 *
 * Core business logic for wallet operations
 *
 * Three main responsibilities:
 * 1. Money safety (prevent double-spending, ensure atomicity)
 * 2. Compliance (immutable audit trail)
 * 3. Correct math (DECIMAL precision, no floating point errors)
 */

import { Pool } from "pg";
import { v4 as uuidv4 } from "uuid";
import { ExchangeRateService } from "../utils/exchange-rate";

interface CreateWalletParams {
  userId: string;
  currency: string;
}

interface TransferParams {
  fromUserId: string;
  toUserId: string;
  amount: number;
  currency: string;
  description?: string;
  referenceId?: string;
}

interface GetWalletParams {
  userId: string;
  currency: string;
}

export class WalletService {
  constructor(private pool: Pool) {}

  /**
   * Create Wallet
   *
   * User can have ONE wallet per currency
   * Example: One NGN wallet, one USD wallet, one EUR wallet
   *
   * @param params userId, currency
   * @returns Created wallet
   */
  async createWallet(params: CreateWalletParams) {
    const { userId, currency } = params;

    try {
      // Validate currency
      const supportedCurrencies = ExchangeRateService.getSupportedCurrencies();
      if (!supportedCurrencies.includes(currency)) {
        throw new Error(`Unsupported currency: ${currency}`);
      }

      // Check if wallet already exists for this user + currency
      const existingWallet = await this.pool.query(
        `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
        [userId, currency],
      );

      if (existingWallet.rows.length > 0) {
        throw new Error(
          `Wallet already exists for user ${userId} in ${currency}`,
        );
      }

      // Create new wallet with 0 balance
      const result = await this.pool.query(
        `INSERT INTO wallets (user_id, currency, balance, locked_balance)
         VALUES ($1, $2, $3, $4)
         RETURNING id, user_id, currency, balance, locked_balance, created_at`,
        [userId, currency, 0.0, 0.0],
      );

      return {
        success: true,
        wallet: result.rows[0],
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get Wallet Balance
   *
   * Returns wallet with calculated available_balance
   * available_balance = balance - locked_balance
   *
   * @param params userId, currency
   */
  async getWallet(params: GetWalletParams) {
    const { userId, currency } = params;

    try {
      const result = await this.pool.query(
        `SELECT id, user_id, currency, balance, locked_balance,
                (balance - locked_balance) as available_balance,
                created_at, updated_at
         FROM wallets
         WHERE user_id = $1 AND currency = $2`,
        [userId, currency],
      );

      if (result.rows.length === 0) {
        throw new Error(`No wallet found for user ${userId} in ${currency}`);
      }

      return {
        success: true,
        wallet: result.rows[0],
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get All Wallets for User
   *
   * Returns summary of all wallets (NGN, USD, EUR, GBP)
   *
   * @param userId
   */
  async getAllWallets(userId: string) {
    try {
      const result = await this.pool.query(
        `SELECT id, user_id, currency, balance, locked_balance,
                (balance - locked_balance) as available_balance,
                created_at, updated_at
         FROM wallets
         WHERE user_id = $1
         ORDER BY currency ASC`,
        [userId],
      );

      return {
        success: true,
        wallets: result.rows,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Transfer Money Between Users
   *
   * THIS IS THE MOST CRITICAL FUNCTION
   *
   * Must handle:
   * 1. Double-spending prevention (locked_balance)
   * 2. Atomicity (both wallets update together or neither does)
   * 3. Idempotency (same request twice = one transaction)
   * 4. Concurrency (two transfers at same time = safe)
   *
   * Flow:
   * 1. Validate request
   * 2. Check sender has enough balance
   * 3. Lock sender's money (locked_balance += amount)
   * 4. Create pending transaction record
   * 5. Deduct from sender, add to receiver
   * 6. Mark transaction complete
   * 7. Release locked balance
   *
   * If anything fails in middle? ROLLBACK entire transaction
   * Database guarantees all-or-nothing
   *
   * @param params fromUserId, toUserId, amount, currency, etc
   */
  async transferMoney(params: TransferParams) {
    const { fromUserId, toUserId, amount, currency, description, referenceId } =
      params;

    const client = await this.pool.connect();

    try {
      // ==========================================
      // STEP 1: Validation
      // ==========================================

      // Check sender ≠ receiver
      if (fromUserId === toUserId) {
        throw new Error("Cannot transfer to yourself");
      }

      // Check amount is positive
      if (amount <= 0) {
        throw new Error("Amount must be greater than 0");
      }

      // Validate amount is within transaction limits
      const amountValidation = ExchangeRateService.validateTransactionAmount(
        amount,
        currency,
      );
      if (!amountValidation.valid) {
        throw new Error(amountValidation.error || "Invalid amount");
      }

      // Check idempotency (if referenceId provided, it must be unique)
      if (referenceId) {
        const existingTransaction = await client.query(
          `SELECT id FROM transactions WHERE reference_id = $1`,
          [referenceId],
        );
        if (existingTransaction.rows.length > 0) {
          // This exact transaction already happened
          const txn = await client.query(
            `SELECT * FROM transactions WHERE reference_id = $1`,
            [referenceId],
          );
          return {
            success: true,
            message: "Transaction already processed (idempotent)",
            transaction: txn.rows[0],
          };
        }
      }

      // ==========================================
      // STEP 2: Start Database Transaction
      // ==========================================
      // From now on: Either ALL changes happen or NONE happen
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");

      // ==========================================
      // STEP 3: Get Sender's Wallet (with row lock)
      // ==========================================
      // FOR UPDATE = database locks this row while we work on it
      // Prevents another transfer from using same money at same time
      const senderWalletResult = await client.query(
        `SELECT id, balance, locked_balance
         FROM wallets
         WHERE user_id = $1 AND currency = $2
         FOR UPDATE`,
        [fromUserId, currency],
      );

      if (senderWalletResult.rows.length === 0) {
        throw new Error(`Sender wallet not found`);
      }

      const senderWallet = senderWalletResult.rows[0];
      const senderAvailableBalance =
        senderWallet.balance - senderWallet.locked_balance;

      // Check sender has enough available balance
      if (senderAvailableBalance < amount) {
        throw new Error(
          `Insufficient balance. Available: ${senderAvailableBalance}, Requested: ${amount}`,
        );
      }

      // ==========================================
      // STEP 4: Get Receiver's Wallet (with row lock)
      // ==========================================
      const receiverWalletResult = await client.query(
        `SELECT id, balance, locked_balance
         FROM wallets
         WHERE user_id = $1 AND currency = $2
         FOR UPDATE`,
        [toUserId, currency],
      );

      if (receiverWalletResult.rows.length === 0) {
        throw new Error(`Receiver wallet not found`);
      }

      const receiverWallet = receiverWalletResult.rows[0];

      // ==========================================
      // STEP 5: Lock Sender's Money
      // ==========================================
      // Mark this money as "reserved for this transfer"
      // Prevents sender from spending it again
      const txnId = uuidv4();
      const finalReferenceId = referenceId || `txn_${txnId}`;

      await client.query(
        `UPDATE wallets
         SET locked_balance = locked_balance + $1
         WHERE id = $2`,
        [amount, senderWallet.id],
      );

      // ==========================================
      // STEP 6: Create Transaction Record (Pending)
      // ==========================================
      // Record that transfer has STARTED
      await client.query(
        `INSERT INTO transactions
         (id, wallet_id, transaction_type, amount, balance_after, status,
          from_user_id, to_user_id, reference_id, description, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id`,
        [
          txnId,
          senderWallet.id,
          "transfer",
          amount,
          senderWallet.balance, // Balance BEFORE transfer
          "pending",
          fromUserId,
          toUserId,
          finalReferenceId,
          description || "",
          JSON.stringify({ currency }),
        ],
      );

      // ==========================================
      // STEP 7: Execute Transfer
      // ==========================================
      // Deduct from sender
      const senderAfter = await client.query(
        `UPDATE wallets
         SET balance = balance - $1, locked_balance = locked_balance - $1
         WHERE id = $2
         RETURNING balance, locked_balance`,
        [amount, senderWallet.id],
      );

      // Add to receiver
      const receiverAfter = await client.query(
        `UPDATE wallets
         SET balance = balance + $1
         WHERE id = $2
         RETURNING balance, locked_balance`,
        [amount, receiverWallet.id],
      );

      // ==========================================
      // STEP 8: Mark Transaction Complete
      // ==========================================
      await client.query(
        `UPDATE transactions
         SET status = $1, balance_after = $2
         WHERE id = $3`,
        ["completed", senderAfter.rows[0].balance, txnId],
      );

      // ==========================================
      // STEP 9: Commit All Changes
      // ==========================================
      // Everything worked! Save all changes permanently
      await client.query("COMMIT");

      return {
        success: true,
        transaction: {
          id: txnId,
          status: "completed",
          amount,
          currency,
          from_user_id: fromUserId,
          to_user_id: toUserId,
          sender_balance_after: senderAfter.rows[0].balance,
          receiver_balance_after: receiverAfter.rows[0].balance,
          timestamp: new Date(),
        },
      };
    } catch (error: any) {
      // Something went wrong - ROLLBACK everything
      await client.query("ROLLBACK");

      console.error("Transfer failed:", error.message);
      return {
        success: false,
        error: error.message,
      };
    } finally {
      // Always release the database connection
      client.release();
    }
  }

  /**
   * Convert Between Currencies
   *
   * Creates a conversion transaction that updates both wallets
   * Example: 100 USD → 123,050 NGN
   *
   * @param userId
   * @param fromCurrency source currency
   * @param toCurrency target currency
   * @param amount amount in source currency
   */
  async convertCurrency(
    userId: string,
    fromCurrency: string,
    toCurrency: string,
    amount: number,
  ) {
    const client = await this.pool.connect();

    try {
      if (fromCurrency === toCurrency) {
        throw new Error("Source and target currencies must be different");
      }

      if (amount <= 0) {
        throw new Error("Amount must be greater than 0");
      }

      // Calculate conversion amount
      const convertedAmount = ExchangeRateService.convert(
        amount,
        fromCurrency,
        toCurrency,
      );

      const exchangeRate = convertedAmount / amount;

      // ==========================================
      // Transaction: Deduct source, add target
      // ==========================================
      await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");

      // Get source wallet with lock
      const sourceWalletResult = await client.query(
        `SELECT id, balance, locked_balance
         FROM wallets
         WHERE user_id = $1 AND currency = $2
         FOR UPDATE`,
        [userId, fromCurrency],
      );

      if (sourceWalletResult.rows.length === 0) {
        throw new Error(`Source wallet not found`);
      }

      const sourceWallet = sourceWalletResult.rows[0];
      const sourceAvailableBalance =
        sourceWallet.balance - sourceWallet.locked_balance;

      if (sourceAvailableBalance < amount) {
        throw new Error(
          `Insufficient balance. Available: ${sourceAvailableBalance}, Requested: ${amount}`,
        );
      }

      // Get target wallet with lock
      const targetWalletResult = await client.query(
        `SELECT id, balance
         FROM wallets
         WHERE user_id = $1 AND currency = $2
         FOR UPDATE`,
        [userId, toCurrency],
      );

      if (targetWalletResult.rows.length === 0) {
        throw new Error(`Target wallet not found`);
      }

      const targetWallet = targetWalletResult.rows[0];

      // Deduct from source
      await client.query(
        `UPDATE wallets
         SET balance = balance - $1
         WHERE id = $2`,
        [amount, sourceWallet.id],
      );

      // Add to target
      await client.query(
        `UPDATE wallets
         SET balance = balance + $1
         WHERE id = $2`,
        [convertedAmount, targetWallet.id],
      );

      // Create transaction record
      const txnId = uuidv4();
      await client.query(
        `INSERT INTO transactions
         (id, wallet_id, transaction_type, amount, balance_after, status,
          description, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          txnId,
          sourceWallet.id,
          "conversion",
          amount,
          sourceAvailableBalance - amount,
          "completed",
          `Converted ${amount} ${fromCurrency} to ${convertedAmount} ${toCurrency}`,
          JSON.stringify({
            from_currency: fromCurrency,
            to_currency: toCurrency,
            exchange_rate: exchangeRate,
            converted_amount: convertedAmount,
          }),
        ],
      );

      await client.query("COMMIT");

      return {
        success: true,
        conversion: {
          id: txnId,
          from_currency: fromCurrency,
          to_currency: toCurrency,
          amount_from: amount,
          amount_to: convertedAmount,
          exchange_rate: exchangeRate,
          timestamp: new Date(),
        },
      };
    } catch (error: any) {
      await client.query("ROLLBACK");
      return {
        success: false,
        error: error.message,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Get Transaction History
   *
   * Returns paginated list of transactions with filtering
   *
   * @param userId
   * @param limit results per page (default 20)
   * @param offset pagination offset (default 0)
   * @param currency filter by currency
   * @param status filter by status (completed, pending, failed)
   */
  async getTransactionHistory(
    userId: string,
    limit: number = 20,
    offset: number = 0,
    currency?: string,
    status?: string,
  ) {
    try {
      let query = `
        SELECT t.* FROM transactions t
        JOIN wallets w ON t.wallet_id = w.id
        WHERE w.user_id = $1
      `;

      const params: any[] = [userId];

      if (currency) {
        query += ` AND w.currency = $${params.length + 1}`;
        params.push(currency);
      }

      if (status) {
        query += ` AND t.status = $${params.length + 1}`;
        params.push(status);
      }

      query += ` ORDER BY t.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(limit, offset);

      const result = await this.pool.query(query, params);

      return {
        success: true,
        transactions: result.rows,
        count: result.rows.length,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }
}
