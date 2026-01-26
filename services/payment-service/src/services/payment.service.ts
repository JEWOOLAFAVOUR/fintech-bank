/**
 * Payment Service
 *
 * Core business logic for payment operations
 *
 * Responsibilities:
 * 1. Manage payment methods (add, verify, delete)
 * 2. Process payments with external providers
 * 3. Handle webhooks and reconciliation
 * 4. Track payment history
 */

import { Pool } from "pg";
import { v4 as uuidv4 } from "uuid";
import { ProviderFactory } from "../providers/provider-factory";

export class PaymentService {
  constructor(private pool: Pool) {}

  /**
   * Add Payment Method
   *
   * User adds a new way to pay (card, bank account, etc.)
   * Payment details are ENCRYPTED before storage!
   *
   * @param userId User who owns the method
   * @param type card, bank_account, mobile_money, wallet
   * @param provider Which provider (Stripe, Paystack, etc.)
   * @param encryptedDetails Encrypted PII (never store plaintext!)
   * @param isDefault Make this the default method?
   */
  async addPaymentMethod(
    userId: string,
    type: string,
    provider: string,
    encryptedDetails: string,
    isDefault: boolean = false,
  ) {
    try {
      // If setting as default, unset previous default
      if (isDefault) {
        await this.pool.query(
          `UPDATE payment_methods SET is_default = FALSE 
           WHERE user_id = $1 AND provider = $2`,
          [userId, provider],
        );
      }

      // Insert new payment method
      const result = await this.pool.query(
        `INSERT INTO payment_methods
         (user_id, type, provider, encrypted_details, key_version, is_default)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, type, provider, is_default, is_verified, created_at`,
        [userId, type, provider, encryptedDetails, 1, isDefault],
      );

      return {
        success: true,
        payment_method: result.rows[0],
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get Payment Methods
   *
   * List all payment methods for user
   */
  async getPaymentMethods(userId: string) {
    try {
      const result = await this.pool.query(
        `SELECT id, user_id, type, provider, is_default, is_verified, created_at
         FROM payment_methods
         WHERE user_id = $1
         ORDER BY is_default DESC, created_at DESC`,
        [userId],
      );

      return {
        success: true,
        payment_methods: result.rows,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Initiate Payment
   *
   * Start a payment with external provider
   *
   * Flow:
   * 1. Validate input
   * 2. Get payment method details
   * 3. Call provider API
   * 4. Store payment record (PENDING status)
   * 5. Return authorization URL/intent
   *
   * @param userId User making payment
   * @param amount How much to pay
   * @param currency Payment currency
   * @param paymentMethodId Which method to use
   * @param description What's this payment for
   * @param referenceId Idempotency key
   */
  async initiatePayment(
    userId: string,
    amount: number,
    currency: string,
    paymentMethodId: string,
    description?: string,
    referenceId?: string,
  ) {
    const client = await this.pool.connect();

    try {
      // ==========================================
      // STEP 1: Validate Request
      // ==========================================

      if (amount <= 0) {
        throw new Error("Amount must be greater than 0");
      }

      if (!["NGN", "USD", "EUR", "GBP"].includes(currency)) {
        throw new Error(`Unsupported currency: ${currency}`);
      }

      // Check idempotency
      if (referenceId) {
        const existing = await client.query(
          `SELECT id FROM payments WHERE reference_id = $1`,
          [referenceId],
        );
        if (existing.rows.length > 0) {
          // Already processed
          const payment = await client.query(
            `SELECT * FROM payments WHERE reference_id = $1`,
            [referenceId],
          );
          return {
            success: true,
            message: "Payment already initiated (idempotent)",
            payment: payment.rows[0],
          };
        }
      }

      // ==========================================
      // STEP 2: Get Payment Method & Provider
      // ==========================================

      const methodResult = await client.query(
        `SELECT id, provider, is_verified FROM payment_methods
         WHERE id = $1 AND user_id = $2`,
        [paymentMethodId, userId],
      );

      if (methodResult.rows.length === 0) {
        throw new Error("Payment method not found");
      }

      const paymentMethod = methodResult.rows[0];

      if (!paymentMethod.is_verified) {
        throw new Error("Payment method must be verified first");
      }

      // ==========================================
      // STEP 3: Get User's Wallet
      // ==========================================

      const walletResult = await client.query(
        `SELECT id FROM wallets WHERE user_id = $1 AND currency = $2`,
        [userId, currency],
      );

      if (walletResult.rows.length === 0) {
        throw new Error(`No wallet found for user in ${currency}`);
      }

      const wallet = walletResult.rows[0];

      // ==========================================
      // STEP 4: Call Provider API
      // ==========================================

      const provider = ProviderFactory.create(
        paymentMethod.provider,
        process.env[`${paymentMethod.provider.toUpperCase()}_API_KEY`] || "",
      );

      const providerResponse = await provider.initiate(amount, currency, {
        user_id: userId,
        description,
      });

      // ==========================================
      // STEP 5: Create Payment Record (PENDING)
      // ==========================================

      const paymentId = uuidv4();
      const finalReferenceId = referenceId || `payment_${paymentId}`;

      await client.query(
        `INSERT INTO payments
         (id, user_id, wallet_id, currency, amount, payment_method_id,
          provider, external_transaction_id, status, reference_id, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          paymentId,
          userId,
          wallet.id,
          currency,
          amount,
          paymentMethodId,
          paymentMethod.provider,
          providerResponse.id || providerResponse.reference,
          "pending",
          finalReferenceId,
          description || "",
        ],
      );

      // ==========================================
      // Log Payment Initiation
      // ==========================================

      await client.query(
        `INSERT INTO payment_logs (payment_id, level, message, metadata)
         VALUES ($1, $2, $3, $4)`,
        [
          paymentId,
          "info",
          "Payment initiated with provider",
          JSON.stringify({
            provider: paymentMethod.provider,
            amount,
            currency,
          }),
        ],
      );

      return {
        success: true,
        payment: {
          id: paymentId,
          status: "pending",
          amount,
          currency,
          authorization_url: providerResponse.authorization_url,
          provider: paymentMethod.provider,
        },
      };
    } catch (error: any) {
      console.error("Payment initiation failed:", error.message);
      return {
        success: false,
        error: error.message,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Handle Webhook
   *
   * Process webhook from payment provider
   * Example: Stripe/Paystack notifying us of charge completion
   *
   * @param provider Which provider sent webhook
   * @param signature Webhook signature
   * @param payload Raw webhook payload
   * @param parsedData Parsed webhook data
   */
  async handleWebhook(
    provider: string,
    signature: string,
    payload: string,
    parsedData: any,
  ) {
    const client = await this.pool.connect();

    try {
      // ==========================================
      // STEP 1: Verify Signature
      // ==========================================

      const providerInstance = ProviderFactory.create(
        provider,
        process.env[`${provider.toUpperCase()}_API_KEY`] || "",
      );

      if (!providerInstance.webhookSignatureValid(signature, payload)) {
        throw new Error("Invalid webhook signature");
      }

      // ==========================================
      // STEP 2: Find Payment
      // ==========================================

      const paymentResult = await client.query(
        `SELECT id, status, user_id FROM payments
         WHERE external_transaction_id = $1 AND provider = $2`,
        [parsedData.id || parsedData.reference, provider],
      );

      if (paymentResult.rows.length === 0) {
        // Store webhook for later reconciliation
        await client.query(
          `INSERT INTO webhook_events
           (provider, event_type, external_id, data, signature_verified)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            provider,
            parsedData.event,
            parsedData.id || parsedData.reference,
            JSON.stringify(parsedData),
            true,
          ],
        );

        return {
          success: true,
          message: "Webhook queued for reconciliation",
        };
      }

      const payment = paymentResult.rows[0];

      // ==========================================
      // STEP 3: Update Payment Status
      // ==========================================

      let newStatus = "failed";
      if (
        parsedData.status === "success" ||
        parsedData.status === "completed"
      ) {
        newStatus = "completed";
      } else if (parsedData.status === "processing") {
        newStatus = "processing";
      }

      await client.query(
        `UPDATE payments
         SET status = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2`,
        [newStatus, payment.id],
      );

      // ==========================================
      // STEP 4: Log Webhook Event
      // ==========================================

      await client.query(
        `INSERT INTO webhook_events
         (payment_id, provider, event_type, external_id, data,
          processed, processed_at, signature_verified)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          payment.id,
          provider,
          parsedData.event,
          parsedData.id || parsedData.reference,
          JSON.stringify(parsedData),
          true,
          new Date(),
          true,
        ],
      );

      return {
        success: true,
        message: `Payment ${newStatus}`,
      };
    } catch (error: any) {
      console.error("Webhook processing failed:", error.message);
      return {
        success: false,
        error: error.message,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Get Payment History
   *
   * List payments with filtering
   *
   * @param userId User whose payments to fetch
   * @param limit Results per page
   * @param offset Pagination offset
   * @param status Filter by status
   */
  async getPaymentHistory(
    userId: string,
    limit: number = 20,
    offset: number = 0,
    status?: string,
  ) {
    try {
      let query = `
        SELECT id, currency, amount, status, provider,
               reference_id, description, created_at, completed_at
        FROM payments
        WHERE user_id = $1
      `;

      const params: any[] = [userId];

      if (status) {
        query += ` AND status = $${params.length + 1}`;
        params.push(status);
      }

      query += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(limit, offset);

      const result = await this.pool.query(query, params);

      return {
        success: true,
        payments: result.rows,
        count: result.rows.length,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Get Payment Details
   */
  async getPaymentDetails(paymentId: string, userId: string) {
    try {
      const result = await this.pool.query(
        `SELECT * FROM payments WHERE id = $1 AND user_id = $2`,
        [paymentId, userId],
      );

      if (result.rows.length === 0) {
        throw new Error("Payment not found");
      }

      // Get related logs
      const logs = await this.pool.query(
        `SELECT level, message, created_at FROM payment_logs
         WHERE payment_id = $1
         ORDER BY created_at DESC`,
        [paymentId],
      );

      return {
        success: true,
        payment: result.rows[0],
        logs: logs.rows,
      };
    } catch (error: any) {
      return {
        success: false,
        error: error.message,
      };
    }
  }
}
