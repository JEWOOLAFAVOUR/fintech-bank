/**
 * Wallet Controller
 *
 * HTTP request handlers for wallet operations
 *
 * Responsibilities:
 * 1. Parse incoming request (validate input)
 * 2. Call service (business logic)
 * 3. Format response (JSON with proper status codes)
 * 4. Handle errors (send error message to client)
 */

import { Request, Response, NextFunction } from "express";
import { Pool } from "pg";
import Joi from "joi";
import { WalletService } from "../services/wallet.service";

/**
 * Extend Express Request to include user context
 * This comes from auth middleware in API Gateway
 */
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
      };
      requestId?: string;
    }
  }
}

export class WalletController {
  private walletService: WalletService;

  constructor(pool: Pool) {
    this.walletService = new WalletService(pool);
  }

  /**
   * POST /wallets
   * Create a new wallet for the authenticated user
   *
   * Body: { currency: 'NGN' | 'USD' | 'EUR' | 'GBP' }
   */
  async createWallet(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      // Validate request body
      const schema = Joi.object({
        currency: Joi.string()
          .uppercase()
          .valid("NGN", "USD", "EUR", "GBP")
          .required(),
      });

      const { error, value } = schema.validate(req.body);
      if (error) {
        res.status(400).json({
          statusCode: 400,
          message: "Validation failed",
          code: "VALIDATION_ERROR",
          details: error.details.map((d) => d.message),
        });
        return;
      }

      // Create wallet
      const result = await this.walletService.createWallet({
        userId: req.user!.id,
        currency: value.currency,
      });

      if (!result.success) {
        res.status(409).json({
          statusCode: 409,
          message: result.error,
          code: "WALLET_CREATE_FAILED",
        });
        return;
      }

      res.status(201).json({
        statusCode: 201,
        message: "Wallet created successfully",
        code: "WALLET_CREATED",
        data: {
          id: result.wallet.id,
          user_id: result.wallet.user_id,
          currency: result.wallet.currency,
          balance: result.wallet.balance,
          locked_balance: result.wallet.locked_balance,
          available_balance:
            result.wallet.balance - result.wallet.locked_balance,
          created_at: result.wallet.created_at,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /wallets/:currency
   * Get wallet balance for a specific currency
   *
   * Params: currency (NGN, USD, EUR, GBP)
   */
  async getWallet(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { currency } = req.params;

      // Validate currency
      const validCurrencies = ["NGN", "USD", "EUR", "GBP"];
      if (!validCurrencies.includes(currency.toUpperCase())) {
        res.status(400).json({
          statusCode: 400,
          message: `Invalid currency. Must be one of: ${validCurrencies.join(", ")}`,
          code: "INVALID_CURRENCY",
        });
        return;
      }

      const result = await this.walletService.getWallet({
        userId: req.user!.id,
        currency: currency.toUpperCase(),
      });

      if (!result.success) {
        res.status(404).json({
          statusCode: 404,
          message: result.error,
          code: "WALLET_NOT_FOUND",
        });
        return;
      }

      res.status(200).json({
        statusCode: 200,
        message: "Wallet retrieved successfully",
        code: "WALLET_RETRIEVED",
        data: result.wallet,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /wallets
   * Get all wallets for authenticated user
   */
  async getAllWallets(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const result = await this.walletService.getAllWallets(req.user!.id);

      if (!result.success) {
        res.status(500).json({
          statusCode: 500,
          message: result.error,
          code: "WALLETS_FETCH_FAILED",
        });
        return;
      }

      res.status(200).json({
        statusCode: 200,
        message: "Wallets retrieved successfully",
        code: "WALLETS_RETRIEVED",
        data: {
          count: result.wallets?.length || 0,
          wallets: result.wallets || [],
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /wallets/transfer
   * Transfer money to another user
   *
   * Body: {
   *   to_user_id: string,
   *   amount: number,
   *   currency: 'NGN' | 'USD' | 'EUR' | 'GBP',
   *   description?: string,
   *   reference_id?: string (for idempotency)
   * }
   */
  async transferMoney(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      // Validate request body
      const schema = Joi.object({
        to_user_id: Joi.string().uuid().required(),
        amount: Joi.number().positive().precision(2).required(),
        currency: Joi.string()
          .uppercase()
          .valid("NGN", "USD", "EUR", "GBP")
          .required(),
        description: Joi.string().max(200),
        reference_id: Joi.string().max(100),
      });

      const { error, value } = schema.validate(req.body);
      if (error) {
        res.status(400).json({
          statusCode: 400,
          message: "Validation failed",
          code: "VALIDATION_ERROR",
          details: error.details.map((d) => d.message),
        });
        return;
      }

      // Perform transfer
      const result = await this.walletService.transferMoney({
        fromUserId: req.user!.id,
        toUserId: value.to_user_id,
        amount: value.amount,
        currency: value.currency,
        description: value.description,
        referenceId: value.reference_id,
      });

      if (!result.success) {
        // Determine appropriate status code based on error
        let statusCode = 500;
        if (
          result.error?.includes("Insufficient balance") ||
          result.error?.includes("not found")
        ) {
          statusCode = 422; // Unprocessable entity
        }

        res.status(statusCode).json({
          statusCode,
          message: result.error,
          code: "TRANSFER_FAILED",
        });
        return;
      }

      // Check if this was an idempotent duplicate
      if (result.message === "Transaction already processed (idempotent)") {
        res.status(200).json({
          statusCode: 200,
          message: "Transfer completed (from previous request)",
          code: "TRANSFER_IDEMPOTENT",
          data: result.transaction,
        });
        return;
      }

      res.status(201).json({
        statusCode: 201,
        message: "Transfer completed successfully",
        code: "TRANSFER_COMPLETED",
        data: result.transaction,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /wallets/convert
   * Convert money between currencies
   *
   * Body: {
   *   from_currency: 'NGN' | 'USD' | 'EUR' | 'GBP',
   *   to_currency: 'NGN' | 'USD' | 'EUR' | 'GBP',
   *   amount: number
   * }
   */
  async convertCurrency(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const schema = Joi.object({
        from_currency: Joi.string()
          .uppercase()
          .valid("NGN", "USD", "EUR", "GBP")
          .required(),
        to_currency: Joi.string()
          .uppercase()
          .valid("NGN", "USD", "EUR", "GBP")
          .required(),
        amount: Joi.number().positive().precision(2).required(),
      });

      const { error, value } = schema.validate(req.body);
      if (error) {
        res.status(400).json({
          statusCode: 400,
          message: "Validation failed",
          code: "VALIDATION_ERROR",
          details: error.details.map((d) => d.message),
        });
        return;
      }

      const result = await this.walletService.convertCurrency(
        req.user!.id,
        value.from_currency,
        value.to_currency,
        value.amount,
      );

      if (!result.success) {
        res.status(422).json({
          statusCode: 422,
          message: result.error,
          code: "CONVERSION_FAILED",
        });
        return;
      }

      res.status(201).json({
        statusCode: 201,
        message: "Currency conversion completed",
        code: "CONVERSION_COMPLETED",
        data: result.conversion,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /wallets/:currency/transactions
   * Get transaction history for a wallet
   *
   * Query params:
   * - limit: number of results (default 20, max 100)
   * - offset: pagination offset (default 0)
   * - status: filter by status (pending, completed, failed)
   */
  async getTransactionHistory(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const { currency } = req.params;
      const { limit = "20", offset = "0", status } = req.query;

      // Validate pagination params
      const parsedLimit = Math.min(parseInt(limit as string) || 20, 100);
      const parsedOffset = Math.max(parseInt(offset as string) || 0, 0);

      const result = await this.walletService.getTransactionHistory(
        req.user!.id,
        parsedLimit,
        parsedOffset,
        currency?.toUpperCase(),
        status as string | undefined,
      );

      if (!result.success) {
        res.status(500).json({
          statusCode: 500,
          message: result.error,
          code: "TRANSACTION_HISTORY_FAILED",
        });
        return;
      }

      res.status(200).json({
        statusCode: 200,
        message: "Transaction history retrieved successfully",
        code: "TRANSACTION_HISTORY_RETRIEVED",
        data: {
          count: result.count,
          limit: parsedLimit,
          offset: parsedOffset,
          transactions: result.transactions,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
