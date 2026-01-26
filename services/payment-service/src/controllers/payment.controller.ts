/**
 * Payment Controller
 *
 * HTTP request handlers for payment operations
 *
 * Endpoints:
 * - POST /payments/methods - Add payment method
 * - GET /payments/methods - List payment methods
 * - POST /payments/initiate - Start payment
 * - GET /payments/:id - Get payment details
 * - GET /payments - Payment history
 * - POST /payments/:id/refund - Refund payment
 * - POST /webhooks/:provider - Payment provider webhooks
 */

import { Request, Response } from "express";
import * as Joi from "joi";
import { PaymentService } from "../services/payment.service";
interface AuthRequest extends Request {
  user?: { id: string; email: string; role: string };
}
export class PaymentController {
  constructor(private paymentService: PaymentService) {}

  /**
   * Add Payment Method
   *
   * POST /payments/methods
   */
  async addPaymentMethod(req: AuthRequest, res: Response): Promise<void> {
    try {
      // ==========================================
      // Validation Schema
      // ==========================================

      const schema = Joi.object({
        type: Joi.string()
          .valid("card", "bank_account", "mobile_money", "wallet")
          .required(),
        provider: Joi.string()
          .valid("Stripe", "Paystack", "Flutterwave")
          .required(),
        encrypted_details: Joi.string().required(),
        is_default: Joi.boolean().default(false),
      });

      const { error, value } = schema.validate(req.body);

      if (error) {
        res.status(400).json({
          success: false,
          error: error.details[0].message,
        });
        return;
      }

      // ==========================================
      // Add Payment Method
      // ==========================================

      const result = await this.paymentService.addPaymentMethod(
        req.user?.id || "",
        value.type,
        value.provider,
        value.encrypted_details,
        value.is_default,
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(201).json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get Payment Methods
   *
   * GET /payments/methods
   */
  async getPaymentMethods(req: AuthRequest, res: Response): Promise<void> {
    try {
      const result = await this.paymentService.getPaymentMethods(
        req.user?.id || "",
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(200).json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Initiate Payment
   *
   * POST /payments/initiate
   */
  async initiatePayment(req: AuthRequest, res: Response): Promise<void> {
    try {
      // ==========================================
      // Validation Schema
      // ==========================================

      const schema = Joi.object({
        amount: Joi.number().positive().required(),
        currency: Joi.string().length(3).required(),
        payment_method_id: Joi.string().uuid().required(),
        description: Joi.string().optional(),
        reference_id: Joi.string().optional(),
      });

      const { error, value } = schema.validate(req.body);

      if (error) {
        res.status(400).json({
          success: false,
          error: error.details[0].message,
        });
        return;
      }

      // ==========================================
      // Initiate Payment
      // ==========================================

      const result = await this.paymentService.initiatePayment(
        req.user?.id || "",
        value.amount,
        value.currency,
        value.payment_method_id,
        value.description,
        value.reference_id,
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(200).json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get Payment Details
   *
   * GET /payments/:id
   */
  async getPaymentDetails(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      const result = await this.paymentService.getPaymentDetails(
        id,
        req.user?.id || "",
      );

      if (!result.success) {
        res.status(404).json(result);
        return;
      }

      res.status(200).json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Get Payment History
   *
   * GET /payments?status=completed&limit=10&offset=0
   */
  async getPaymentHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { status, limit = 20, offset = 0 } = req.query;

      const result = await this.paymentService.getPaymentHistory(
        req.user?.id || "",
        parseInt(String(limit)),
        parseInt(String(offset)),
        String(status) || undefined,
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.status(200).json(result);
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Refund Payment
   *
   * POST /payments/:id/refund
   */
  async refundPayment(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { id } = req.params;

      // Validation
      const schema = Joi.object({
        reason: Joi.string().required(),
      });

      const { error, value } = schema.validate(req.body);

      if (error) {
        res.status(400).json({
          success: false,
          error: error.details[0].message,
        });
        return;
      }

      // Get payment details
      const paymentResult = await this.paymentService.getPaymentDetails(
        id,
        req.user?.id || "",
      );

      if (!paymentResult.success) {
        res.status(404).json(paymentResult);
        return;
      }

      const payment = paymentResult.payment;

      // Check if payment can be refunded
      if (!["completed", "processing"].includes(payment.status)) {
        res.status(400).json({
          success: false,
          error: `Cannot refund ${payment.status} payment`,
        });
        return;
      }

      // TODO: Implement refund logic with provider
      res.status(200).json({
        success: true,
        message: "Refund initiated",
        refund_id: `refund_${id}`,
        reason: value.reason || "",
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  }

  /**
   * Handle Webhook from Payment Provider
   *
   * POST /webhooks/:provider
   */
  async handleWebhook(req: AuthRequest, res: Response): Promise<void> {
    try {
      const { provider } = req.params;
      const signature = req.headers["x-signature"] as string;
      const rawBody = (req as any).rawBody || JSON.stringify(req.body);

      if (!signature) {
        res.status(400).json({
          success: false,
          error: "Missing webhook signature",
        });
        return;
      }

      // ==========================================
      // Process Webhook
      // ==========================================

      const result = await this.paymentService.handleWebhook(
        provider,
        signature,
        rawBody,
        req.body,
      );

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      // ==========================================
      // Respond with 200 to acknowledge receipt
      // ==========================================

      res.status(200).json({
        success: true,
        message: "Webhook received",
      });
    } catch (error: any) {
      console.error("Webhook error:", error.message);

      // Always return 200 to prevent webhook retries
      res.status(200).json({
        success: false,
        error: error.message,
      });
    }
  }
}
