/**
 * Payment Model
 *
 * Defines TypeScript interfaces for payment operations.
 *
 * Key concepts:
 * - payment: Money sent from payer to receiver via external provider
 * - transaction: Internal record of payment with status tracking
 * - provider: External service (Stripe, Paystack, etc.)
 */

/**
 * Payment Interface
 * Represents a payment made through external provider
 */
export interface IPayment {
  id: string;
  user_id: string;
  wallet_id: string;
  currency: "NGN" | "USD" | "EUR" | "GBP";
  amount: number; // DECIMAL(15,2) in DB
  description?: string;
  created_at: Date;
  updated_at: Date;
}

/**
 * Payment Method Interface
 * How user wants to receive/send money
 */
export interface IPaymentMethod {
  id: string;
  user_id: string;
  type: "card" | "bank_account" | "mobile_money" | "wallet";
  provider: "stripe" | "paystack" | "flutterwave" | "wallet";
  is_default: boolean;
  is_verified: boolean;
  // Encrypted details (PII - never log!)
  metadata?: Record<string, any>;
  created_at: Date;
  verified_at?: Date;
}

/**
 * Payment Initiation Request
 */
export interface IInitiatePaymentRequest {
  from_wallet_id?: string; // Optional: use user's default wallet
  amount: number;
  currency: "NGN" | "USD" | "EUR" | "GBP";
  payment_method_id: string; // Which method to use
  description?: string;
  metadata?: Record<string, any>;
  reference_id?: string; // For idempotency
}

/**
 * Payment Response
 */
export interface IPaymentResponse {
  payment_id: string;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled";
  amount: number;
  currency: string;
  provider: string;
  wallet_id: string;
  payment_method_id: string;
  reference_id?: string;
  error_code?: string; // If failed
  error_message?: string; // If failed
  created_at: Date;
  updated_at: Date;
  metadata?: Record<string, any>;
}

/**
 * Payout Request (send money out)
 */
export interface IPayoutRequest {
  from_wallet_id: string;
  amount: number;
  currency: string;
  payment_method_id: string; // Bank account, mobile money, etc.
  description?: string;
  reference_id?: string;
}

/**
 * Webhook Event (from payment provider)
 * Example: Stripe/Paystack webhook
 */
export interface IPaymentWebhookEvent {
  id: string;
  event_type: string; // charge.completed, payment.failed, etc.
  payment_id: string;
  amount: number;
  currency: string;
  status: string;
  provider: string;
  external_id: string; // Stripe/Paystack transaction ID
  timestamp: Date;
  signature: string; // For verification
}

/**
 * Payment Query Parameters
 */
export interface IPaymentQuery {
  status?: "pending" | "processing" | "completed" | "failed" | "cancelled";
  provider?: string;
  currency?: string;
  limit?: number;
  offset?: number;
  start_date?: Date;
  end_date?: Date;
}

/**
 * Payment Summary (for dashboard)
 */
export interface IPaymentSummary {
  total_payments_received: number; // Count
  total_amount_received: number; // Sum
  total_payments_sent: number;
  total_amount_sent: number;
  pending_payments: number;
  failed_payments: number;
  success_rate: number; // percentage
}
