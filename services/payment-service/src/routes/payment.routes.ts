/**
 * Payment Routes
 *
 * API endpoints for payment operations
 */

import { Router } from "express";
import { PaymentController } from "../controllers/payment.controller";
import { PaymentService } from "../services/payment.service";
import { authenticateToken } from "../middleware/auth.middleware";
import { Pool } from "pg";

export function createPaymentRoutes(pool: Pool): Router {
  const router = Router();
  const paymentService = new PaymentService(pool);
  const paymentController = new PaymentController(paymentService);

  // ==========================================
  // Payment Methods Endpoints
  // ==========================================

  /**
   * POST /payments/methods
   * Add new payment method
   *
   * Body:
   * {
   *   "type": "card",
   *   "provider": "Stripe",
   *   "encrypted_details": "...",
   *   "is_default": true
   * }
   */
  router.post("/methods", authenticateToken, (req, res) =>
    paymentController.addPaymentMethod(req, res),
  );

  /**
   * GET /payments/methods
   * List all payment methods
   */
  router.get("/methods", authenticateToken, (req, res) =>
    paymentController.getPaymentMethods(req, res),
  );

  // ==========================================
  // Payment Processing Endpoints
  // ==========================================

  /**
   * POST /payments/initiate
   * Initiate a new payment
   *
   * Body:
   * {
   *   "amount": 10000,
   *   "currency": "NGN",
   *   "payment_method_id": "uuid",
   *   "description": "Purchase",
   *   "reference_id": "order_123" (optional, for idempotency)
   * }
   */
  router.post("/initiate", authenticateToken, (req, res) =>
    paymentController.initiatePayment(req, res),
  );

  /**
   * GET /payments/:id
   * Get payment details and logs
   */
  router.get("/:id", authenticateToken, (req, res) =>
    paymentController.getPaymentDetails(req, res),
  );

  /**
   * GET /payments?status=completed&limit=10&offset=0
   * Get payment history
   *
   * Query Parameters:
   * - status: Filter by status (pending, processing, completed, failed, refunded)
   * - limit: Results per page (default: 20)
   * - offset: Pagination offset (default: 0)
   */
  router.get("/", authenticateToken, (req, res) =>
    paymentController.getPaymentHistory(req, res),
  );

  /**
   * POST /payments/:id/refund
   * Request refund for payment
   *
   * Body:
   * {
   *   "reason": "Changed mind"
   * }
   */
  router.post("/:id/refund", authenticateToken, (req, res) =>
    paymentController.refundPayment(req, res),
  );

  return router;
}

/**
 * Create Webhook Routes
 *
 * These are PUBLIC routes (no authentication)
 * Payment providers call these to notify us of payment status
 */
export function createWebhookRoutes(pool: Pool): Router {
  const router = Router();
  const paymentService = new PaymentService(pool);
  const paymentController = new PaymentController(paymentService);

  /**
   * POST /webhooks/:provider
   * Handle payment provider webhooks
   *
   * Supported Providers:
   * - /webhooks/stripe
   * - /webhooks/paystack
   * - /webhooks/flutterwave
   */
  router.post("/:provider", (req, res) =>
    paymentController.handleWebhook(req, res),
  );

  return router;
}
